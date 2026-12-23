<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { ComponentProps, Snippet } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { innerHeight } from 'svelte/reactivity/window';
  import type { Together } from '../board/board';
  import { LIMITS } from '../board/contract';
  import { LATE_MS } from '../board/presence.svelte';
  import Icon from '../parts/Icon.svelte';
  import { intoWords, keepFocus } from '../parts/intoWords';
  import { isForInput } from '../parts/keys';
  import { namesOnly } from '../parts/name';
  import AddFile from './AddFile.svelte';
  import type { Where } from './foot';
  import { knownIn } from './known';
  import {
    type Group,
    isAwaited,
    isUnmoved,
    type Known,
    type Place,
    type Places,
    placesFor,
    rowOf,
    withLate,
  } from './places';
  import type WhereRow from './WhereRow.svelte';

  type Props = {
    together: Together;
    /** There is no room for the list. */
    isOfferOutside: boolean;
    onchoose: (place: Place) => void;
    /** Missing if the server takes no files. */
    onfiles?: ((chosen: File[]) => void) | undefined;
    /** From here on into the text. */
    onenter: () => void;
    onsend: () => void;
    /** Said behind it, or below it. */
    after?: Snippet | null;
  };
  let {
    together,
    isOfferOutside,
    onchoose,
    onfiles,
    onenter,
    onsend,
    after = null,
  }: Props = $props();

  let line = $state<HTMLInputElement>();
  const id = $props.id();

  let isOpen = $state(false);
  /** The caret is in it. */
  let isHere = $state(false);
  let typed = $state('');
  /** Post was pressed while a word stands here that is no topic yet. */
  let isAskedFor = $state(false);
  /** The letter she typed last cannot stand in a name. */
  let isOdd = $state(false);
  /** She has taken the offers away: it is this word and no longer one. */
  let isExact = $state(false);
  /** Where an arrow has led her. */
  let at = $state.raw<Place | null>(null);
  /** So many topics of each swarm have no room. */
  let less = $state(0);
  /** So many have room in the row on a phone, of the swarms as they stood there when it was counted. */
  let room = $state.raw<{ of: unknown; most: number }>({ of: null, most: Infinity });

  const NOTHING_YET: Places = { groups: [], lit: null, isNew: false, isHers: true };

  const now = $derived(knownIn(together));
  const isLoaded = $derived(now.every((one) => one.isLoaded));
  let isLate = $state(false);
  // Asked as soon as the line stands there, and shown all at once: what comes later would push away what
  // she is about to press.
  $effect(() => void now);
  $effect(() => {
    const late = setTimeout(() => (isLate = true), LATE_MS);
    return () => clearTimeout(late);
  });
  const isShown = $derived(isLoaded || isLate);

  /** `most`: one has come in while others stood there. So many of those stand in the row since, and nothing is
   * measured anew, or fewer of them would stand there and move. */
  type Stood = { typed: string; known: typeof now; late: typeof now; most: number | null };
  let stood: Stood | null = null;
  /** Once it is shown it stays as it is until her next letter: a press must not meet another topic. Only
   * where she is let in no more, that is seen at once. One that was slow comes in behind the others, and
   * one where she is let in again at its place, if nothing she can press moves by it and Enter takes the
   * same. */
  const held = $derived.by((): Pick<Stood, 'known' | 'late'> => {
    if (isHere && isShown && stood?.typed !== typed)
      stood = { typed, known: now, late: [], most: null };
    if (!stood) return { known: now, late: [] };
    const asItStood = (one: (typeof now)[number]) => {
      const next = now.find(({ swarm }) => swarm === one.swarm);
      return !next || (next.word && !isAwaited(one)) ? (next ?? []) : one;
    };
    stood.known = stood.known.flatMap(asItStood);
    stood.late = stood.late.flatMap(asItStood);
    const awaited = stood.known.filter(isAwaited).map(({ swarm }) => swarm);
    const came = now.filter((one) => awaited.includes(one.swarm) && !isAwaited(one));
    if (came.length > 0) {
      const isOther = ({ swarm }: { swarm: string }) => came.every((one) => one.swarm !== swarm);
      stood.most = lengthOf(standingOf(stood.known).groups.filter(isOther));
      stood.known = stood.known.filter(isOther);
      stood.late = [...stood.late, ...came];
    }
    for (const next of now) {
      const { known, late } = stood;
      const isOut = [...known, ...late].some(({ swarm, word }) => swarm === next.swarm && word);
      if (!isOut || next.word || !next.isLoaded) continue;
      const asItIs = (one: Known) => (one.swarm === next.swarm ? next : one);
      const back = { known: known.map(asItIs), late: late.map(asItIs) };
      const { groups } = standingOf(known);
      const most = lengthOf(groups);
      if (!isUnmoved(shownOf(stood), shownOf(back, most), isOfferOutside)) continue;
      Object.assign(stood, back);
      if (groups.some(({ topics }) => topics.length > 0)) stood.most = most;
    }
    return { known: stood.known, late: stood.late };
  });
  /** In the row only as many as have room, before she types. What she has typed stands there whole, and the
   * row scrolls: each of them can be the one she means. */
  function standingOf(known: readonly Known[], most?: number): Places {
    const places = placesFor(known, typed, isExact, less);
    if (!isOfferOutside || typed) return places;
    return { ...places, groups: rowOf(places.groups, most ?? stood?.most ?? counted()) };
  }
  const shownOf = ({ known, late }: Pick<Stood, 'known' | 'late'>, most?: number): Places =>
    withLate(standingOf(known, most), known, late, typed, isExact, less);
  const counted = () => (room.of === (stood ?? now) ? room.most : Infinity);
  const lengthOf = (groups: readonly Group[]) =>
    groups.reduce((sum, { topics }) => sum + Math.max(1, topics.length), 0);
  /** Nothing has come in yet, so what has no room can still go. */
  const isMeasured = () => stood === null || stood.most === null;
  const places = $derived(isShown ? shownOf(held) : NOTHING_YET);
  const all = $derived(
    places.groups.flatMap(({ swarm, topics }) => topics.map((topic): Place => ({ swarm, topic }))),
  );
  const isSame = (one: Place | null, other: Place) =>
    one?.swarm === other.swarm && one.topic === other.topic;
  /** What Enter takes. */
  const taken = $derived(all.find((place) => isSame(at, place)) ?? places.lit);
  const isNew = $derived(isHere && places.isNew);
  /** Where no list opens, her word itself says what Enter takes. */
  const whole = $derived(isOfferOutside && taken?.topic.startsWith(typed) && typed ? taken : null);

  function mean(word: string, exactly = false): void {
    [typed, isExact, at] = [word, exactly, null];
    measure();
  }

  function measure(): void {
    if (stood) stood.most = null;
    less = 0;
    room = { of: null, most: Infinity };
  }

  function shorten(): void {
    const { groups } = places;
    const most = lengthOf(groups) - 1;
    if (most >= groups.length && isMeasured()) room = { of: stood ?? now, most };
  }

  const nameOnly = namesOnly((name, odd) => {
    mean(name);
    isOdd = odd;
    if (!name) isAskedFor = false;
  });

  /** What stands above the keyboard of a phone. Null while she chooses nothing. */
  export function offers(): ComponentProps<typeof WhereRow> | null {
    const asked = `${typed} ${isExact}`;
    return isHere ? { groups: places.groups, asked, taken, take, focus, shorten } : null;
  }

  /** Said at once, also while the list still stands as it was. */
  export function missing(): Where {
    if (now.some(({ word }) => !word)) return typed ? 'swarm' : 'topic';
    return now.every(({ word }) => word === 'no connection') ? 'offline' : 'unreached';
  }

  /** True if a word stands here that is no topic yet. It is not left out in silence. */
  export function leadsBack(): boolean {
    if (!isOpen || typed === '') return false;
    isAskedFor = true;
    line?.focus();
    return true;
  }

  /** The word that keeps the post back, once she has pressed Post. */
  export function unfinished(): string | null {
    return isAskedFor ? typed : null;
  }

  /** True from a letter that fell out until the next one, or until she leaves the line. */
  export function hasOdd(): boolean {
    return isHere && isOdd;
  }

  /** Nothing is offered over the text while she reads it. */
  export function rest(): void {
    line?.blur();
  }

  export function focus(): void {
    isOpen = true;
    line?.focus();
  }

  function take(place: Place): void {
    leave();
    onchoose(place);
  }

  function leave(): void {
    mean('');
    [isOpen, isAskedFor, isOdd] = [false, false, false];
    onenter();
  }

  /** The first one after a letter takes the offers away and no letter. On the event of the field, because
   * the keyboard of a phone tells no key. */
  function onbeforeinput(event: InputEvent): void {
    if (event.inputType !== 'deleteContentBackward' || places.isHers || !typed) return;
    const { selectionStart, selectionEnd } = event.currentTarget as HTMLInputElement;
    if (selectionStart !== selectionEnd) return;
    event.preventDefault();
    mean(typed, true);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (isForInput(event)) return;
    const does = actionOf(event);
    if (!does) return;
    event.preventDefault();
    does();
  }

  function actionOf({ key, ctrlKey, metaKey, shiftKey }: KeyboardEvent): (() => void) | undefined {
    const step = { ArrowDown: 1, ArrowUp: -1 }[key];
    if (step && all.length > 0) {
      const from = all.findIndex((place) => isSame(taken, place));
      const next = from < 0 && step < 0 ? all.length - 1 : (from + step + all.length) % all.length;
      return () => (at = all[next] ?? null);
    }
    if (key === 'Escape') return leave;
    if (key === 'Enter' && (ctrlKey || metaKey)) return onsend;
    const place = taken;
    if (place && (key === 'Enter' || (key === 'Tab' && !shiftKey))) return () => take(place);
    // It does not guess.
    if (key === 'Enter') return typed ? () => {} : leave;
    return undefined;
  }

  /** It ends above the edge of the window. All swarms get shorter by the same, and if one topic each is
   * still too much it scrolls. */
  const fit: Attachment<HTMLElement> = (list) => {
    const most = Math.max(...places.groups.map(({ topics }) => topics.length));
    const height = (innerHeight.current ?? 0) - list.getBoundingClientRect().top - EDGE_PX;
    list.style.maxHeight = `${height}px`;
    if (list.scrollHeight > height && most > 1 && isMeasured()) less += 1;
  };
  const EDGE_PX = 16;
  const keepInSight: Attachment<HTMLElement> = (row) => row.scrollIntoView({ block: 'nearest' });
</script>

<svelte:window onresize={measure} />

<div class="line">
  {#if isOpen}
    <span class="word">
      <span class="typed">
        <span aria-hidden="true">{typed || 'Where?'}</span><input
          bind:this={line}
          value={typed}
          maxlength={LIMITS.name_max_chars}
          placeholder="Where?"
          role="combobox"
          aria-label="Topic"
          aria-autocomplete="list"
          aria-expanded={isHere && !isOfferOutside}
          aria-controls="{id}-places"
          autocapitalize="none"
          autocomplete="off"
          spellcheck="false"
          {onkeydown}
          {onbeforeinput}
          onfocus={() => {
            stood = null;
            measure();
            isHere = true;
          }}
          onblur={() => {
            [isHere, isOdd] = [false, false];
            at = null;
            if (!typed) isOpen = false;
          }}
          {@attach (input) => input.focus({ preventScroll: true })}
          {@attach nameOnly}
        />
      </span>{#if whole}<span class="rest" aria-hidden="true">
          {whole.topic.slice(typed.length)}
        </span>
        <span class="swarm" aria-hidden="true">
          <Icon name="swarm" size={12} />{whole.swarm}
        </span>{/if}
      {#if isNew}<span class="note">Nobody has spoken here yet</span>{/if}
    </span>
    {#if isHere && !isOfferOutside && places.groups.length > 0}
      <div
        class="places"
        id="{id}-places"
        role="group"
        aria-label="Where?"
        {@attach keepFocus}
        {@attach intoWords(() => line?.focus())}
      >
        <div {@attach fit}>
          {#each places.groups as { swarm, word, topics } (swarm)}
            <p class={{ shut: word }}>
              <Icon name="swarm" size={14} />{swarm}
              {#if word}<i class="spoken">,&nbsp;</i><span>{word}</span>{/if}
            </p>
            {#each topics as topic (topic)}
              {const place = $derived({ swarm, topic })}
              {const isLit = $derived(isSame(taken, place))}
              <button
                type="button"
                tabindex="-1"
                class={{ lit: isLit }}
                aria-label="{topic} in {swarm}"
                onclick={() => take(place)}
                {@attach isLit && keepInSight}
              >
                <Icon name="hash" />{topic}
              </button>
            {/each}
          {/each}
        </div>
      </div>
    {/if}
    <span class="spoken" role="status">
      {taken ? `${taken.topic} in ${taken.swarm}, Enter takes it` : ''}
    </span>
  {:else}
    <!-- Tab leads straight into the line: on a button her word would go nowhere. -->
    <button
      type="button"
      class="add"
      data-part="leaves"
      onfocus={({ currentTarget }) => {
        if (currentTarget.matches(':focus-visible')) isOpen = true;
      }}
      onclick={() => (isOpen = true)}
    >
      <Icon name="plus" size={15} />Topic
    </button>
  {/if}
  {#if onfiles && !isHere}<AddFile {onfiles} />{/if}
  {@render after?.()}
</div>

<style>
  .line {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    gap: 7px 14px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  .add {
    display: flex;
    align-items: center;
    gap: 5px;

    &:hover {
      color: var(--text-1);
    }
  }

  .word {
    display: flex;
  }

  .note,
  .swarm {
    margin-left: 14px;
  }

  .rest {
    color: var(--text-2);
  }

  .swarm {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  /* As wide as what is typed, and the caret behind it. */
  .typed {
    position: relative;
    color: var(--text-1);
    white-space: pre;

    > span {
      visibility: hidden;
    }
  }

  input {
    position: absolute;
    top: 0;
    left: 0;
    width: calc(100% + 8px);
    caret-color: var(--text-1);

    &:focus-visible {
      outline: 0;
    }

    &::placeholder {
      color: var(--text-3);
      text-indent: 5px;
    }
  }

  /* It lies over the text and the foot, and moves neither. */
  .places {
    position: absolute;
    z-index: 2;
    top: 28px;
    left: -14px;
    width: 264px;
    border-radius: 12px;
    background: var(--field);
    box-shadow:
      0 0 0 1px var(--edge-strong),
      0 12px 34px light-dark(#0000001f, #0006);
    color: var(--text-1);

    > div {
      --fade: 0px;

      padding: 8px 6px;
      overflow: hidden auto;
      scrollbar-width: thin;
      mask-image: linear-gradient(#000 calc(100% - var(--fade)), transparent);
      /* As long as something follows below. Without anything to scroll it does not run. The time counts
         for nothing, but the build may write 0s for none, and then the last row stays faded. */
      animation: end 1s linear both;
      animation-timeline: scroll(self);
      animation-range: calc(100% - 40px) 100%;
    }

    button {
      display: flex;
      align-items: center;
      gap: 9px;
      width: 100%;
      height: 30px;
      /* The name of its swarm above it, and below it nothing of the soft edge. */
      scroll-margin: 32px 0 40px;
      padding: 0 10px;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 500;
      line-height: 20px;

      &:is(:hover, .lit) {
        background: var(--on);
      }

      > :global(svg) {
        color: var(--text-3);
      }
    }
  }

  @property --fade {
    syntax: '<length>';
    inherits: false;
    initial-value: 0px;
  }

  @keyframes end {
    from {
      --fade: 40px;
    }
  }

  p {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 9px 10px 4px;
    color: var(--text-3);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 16px;

    &:first-child {
      padding-top: 3px;
    }

    > span {
      margin-left: auto;
      font-weight: 400;
    }
  }

  .shut {
    padding-bottom: 8px;
  }
</style>
