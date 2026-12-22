<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import { LIMITS } from '../board/contract';
  import { unturned } from '../markdown/hidden';
  import { plainOf } from '../markdown/plain';
  import Icon from '../parts/Icon.svelte';
  import { namesOnly } from '../parts/name';
  import type { Topic } from '../wire';
  import AddFile from './AddFile.svelte';
  import type { Shut } from './foot';

  type Props = {
    /** Null in a swarm that has not let her in yet. */
    board: Board | null;
    chosen: string[];
    /** Where they are, if she has said it with the first of them. `word`: why nothing can go there now.
     * `as`: her name there, if it is another one. */
    place: { swarm: string; word: Shut | null; as: string | null } | null;
    /** Those of the post that was open. */
    offeredFirst: string[];
    /** Nobody has said anything in those chosen. */
    isFirst: boolean;
    isLocked: boolean;
    /** Whoever is around it shows the other names: see `offers`. */
    isOfferOutside: boolean;
    onadd: (name: string) => void;
    onremove: (name: string) => void;
    /** Missing if the server takes no files. */
    onfiles?: ((chosen: File[]) => void) | undefined;
    /** From here on into the text. */
    onenter: () => void;
    onsend: () => void;
    /** Said behind it, or below it. */
    after?: Snippet | null;
  };
  let {
    board,
    chosen,
    place,
    offeredFirst,
    isFirst,
    isLocked,
    isOfferOutside,
    onadd,
    onremove,
    onfiles,
    onenter,
    onsend,
    after = null,
  }: Props = $props();

  const MOST_MOVING = 6;
  const MOST_TYPED = 5;

  let line = $state<HTMLInputElement>();
  const id = $props.id();

  let isOpen = $state(false);
  /** The caret is in it. */
  let isHere = $state(false);
  let typed = $state('');
  /** Post was pressed while a word stands here that is no topic yet. */
  let isAskedFor = $state(false);
  /** She has taken the grey rest away: it is this word and no longer one. */
  let isExact = $state(false);
  /** Which of the names an arrow has put into her word. */
  let lit = $state<number | null>(null);

  const isFull = $derived(chosen.length >= LIMITS.post_max_topics);
  const topics = $derived(board?.topics?.topics ?? []);
  const voicesIn = ({ recent_authors }: Topic) => recent_authors.length;

  /** What she comes from, what she follows, and where people are talking now. */
  const near = $derived([
    ...offeredFirst,
    ...(board?.following?.topics ?? []),
    ...topics
      .filter((topic) => voicesIn(topic) > 0)
      .toSorted((a, b) => voicesIn(b) - voicesIn(a) || b.last - a.last)
      .slice(0, MOST_MOVING)
      .map(({ name }) => name),
  ]);
  const names = $derived.by(() => {
    const others = topics.toSorted((a, b) => b.last - a.last).map(({ name }) => name);
    return [...new Set(typed ? [...near, ...others] : near)]
      .filter((name) => name.startsWith(typed) && !chosen.includes(name))
      .toSorted((a, b) => Number(b === typed) - Number(a === typed));
  });
  /** The name that her word becomes. */
  const taken = $derived.by(() => {
    if (!isHere || isExact) return names.find((name) => name === typed) ?? null;
    return names[lit ?? (typed ? 0 : -1)] ?? null;
  });
  const others = $derived(
    isHere && !isExact
      ? names.filter((name) => name !== taken).slice(0, typed ? MOST_TYPED - 1 : undefined)
      : [],
  );
  /** Certain only if the server has sent them all. */
  const isNew = $derived(
    isHere &&
      typed !== '' &&
      !taken &&
      !chosen.includes(typed) &&
      board?.topics?.total === topics.length,
  );
  const only = $derived(
    typed && taken && others.length === 0 ? topics.find(({ name }) => name === taken) : undefined,
  );

  const canAdd = $derived(!isFull && !isLocked && board !== null && !place?.word);

  let width = $state(0);
  /** Her name has no room beside the topics. */
  let isApart = $derived.by(() => {
    void [width, chosen, place, canAdd];
    return false;
  });
  /** How high it was at this width while she was let in. */
  let stood = { width: 0, height: 0 };
  /** A swarm shuts by itself, and her text below may not move by it: what goes leaves its room, and the
   * side's word stands here only if it makes no new line. The foot says it too. */
  const fit: Attachment<HTMLElement> = (line) => {
    void [chosen, canAdd, isFirst, isHere, after];
    if (!place && !after) return;
    if (stood.width !== width) stood = { width, height: 0 };
    line.style.minHeight = '';
    // Where it has no room at rest it stays below while she chooses, when there would be some.
    const next = line.querySelector<HTMLElement>(':scope > .next');
    if (next && !isHere) {
      next.style.flexBasis = '';
      if (next.offsetTop > (line.firstElementChild as HTMLElement).offsetTop)
        next.style.flexBasis = '100%';
    }
    const word = line.querySelector<HTMLElement>(':scope > .why');
    if (word) word.hidden = true;
    const room = Math.max(stood.height, line.clientHeight);
    if (word) {
      word.hidden = false;
      word.hidden = line.clientHeight > room;
    }
    // Let in again, nobody knows at once whether she is the first.
    if (word || !board?.topics) line.style.minHeight = `${room}px`;
    else stood.height = line.clientHeight;
    const all = [
      ...line.querySelectorAll<HTMLElement>(':scope > :not(.first, .next, .spoken, [hidden])'),
    ];
    if (!isApart && place?.as && new Set(all.map(({ offsetTop }) => offsetTop)).size > 1)
      isApart = true;
  };

  /** What was said there last tells whether it is the right one. */
  let last = $state.raw<{ item: number; author: string; words: string } | null>(null);
  const lastItem = $derived(only?.last_item);
  $effect(() => {
    const there = board;
    if (!there || lastItem === undefined || !isHere) return;
    const left = new AbortController();
    const read = async (item: number) => {
      const call = { type: 'read', item, room: LIMITS.room_min_chars } as const;
      const answer = await there.ask(call, left.signal);
      if (answer.type !== 'read') return;
      const { author, kind } = answer.item;
      const words = kind.type === 'post' ? kind.title : await plainOf(answer.item, left.signal);
      if (!left.signal.aborted) last = { item, author, words: unturned(words) };
    };
    // Nothing stands there then.
    read(lastItem).catch(() => {});
    return () => left.abort();
  });

  const nameOnly = namesOnly((name) => {
    typed = name;
    if (!name) isAskedFor = false;
    isExact = false;
    lit = null;
  });

  /** The other names, on a phone above the keyboard. Null while she chooses nothing. */
  export function offers(): { taken: string | null; others: string[]; take: typeof take } | null {
    return isHere ? { taken: taken ?? (isNew ? typed : null), others, take } : null;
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

  /** Nothing is offered over the text while she reads it. */
  export function rest(): void {
    line?.blur();
  }

  export function focus(): void {
    isOpen = true;
    line?.focus();
  }

  function take(name: string): void {
    onadd(name);
    leave();
  }

  function leave(): void {
    typed = '';
    [isOpen, isAskedFor, isExact, lit] = [false, false, false, null];
    onenter();
  }

  /** On the event of the field, because the keyboard of a phone tells no key. */
  function onbeforeinput(event: InputEvent): void {
    if (event.inputType !== 'deleteContentBackward' || isExact) return;
    const { selectionStart, selectionEnd } = event.currentTarget as HTMLInputElement;
    if (selectionStart !== selectionEnd || !taken || taken === typed) return;
    event.preventDefault();
    [isExact, lit] = [true, null];
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const does = actionOf(event);
    if (!does) return;
    event.preventDefault();
    does();
  }

  function actionOf(event: KeyboardEvent): (() => void) | undefined {
    const { key, ctrlKey, metaKey, shiftKey } = event;
    const step = { ArrowDown: 1, ArrowUp: -1 }[key];
    if (step && names.length > 0) {
      const from = taken ? names.indexOf(taken) : step > 0 ? -1 : 0;
      return () => {
        lit = (from + step + names.length) % names.length;
        isExact = false;
      };
    }
    if (key === 'Escape') return leave;
    if (key === 'Backspace' && typed === '') {
      if (lit !== null) return () => (lit = null);
      const name = chosen.at(-1);
      return name === undefined ? undefined : () => onremove(name);
    }
    if (key === 'Enter' && (ctrlKey || metaKey)) return onsend;
    const name = taken ?? (chosen.includes(typed) ? '' : typed);
    if (key === 'Enter') return name ? () => take(name) : leave;
    return key === 'Tab' && !shiftKey && name ? () => take(name) : undefined;
  }
</script>

<div class={{ choosing: isHere, placed: place || after }} bind:clientWidth={width} {@attach fit}>
  {#each chosen as name (name)}
    <button
      type="button"
      class="chosen"
      disabled={isLocked}
      aria-label="Take #{name} away"
      onmousedown={(event) => event.preventDefault()}
      onclick={({ detail }) => {
        onremove(name);
        // The keyboard's focus went with the button.
        if (detail === 0) onenter();
      }}
    >
      #{name}
    </button>
  {/each}
  {#if place}
    <span class="place"><Icon name="swarm" size={12} />{place.swarm}</span>
    {#if place.word}<span class="why">{place.word}</span>{/if}
    {#if place.as}<span class={{ apart: isApart }}>as {place.as}</span>{/if}
  {/if}
  {#if isOpen && canAdd}
    <span class="word">
      #<span class="typed">
        <span aria-hidden="true">{typed}</span><input
          bind:this={line}
          value={typed}
          maxlength={LIMITS.name_max_chars}
          role="combobox"
          aria-label="Topic"
          aria-autocomplete="inline"
          aria-expanded={others.length > 0 && !isOfferOutside}
          aria-controls="{id}-others"
          autocapitalize="none"
          autocomplete="off"
          spellcheck="false"
          {onkeydown}
          {onbeforeinput}
          onfocus={() => (isHere = true)}
          onblur={() => {
            isHere = false;
            lit = null;
            if (!typed) isOpen = false;
          }}
          {@attach (input) => input.focus({ preventScroll: true })}
          {@attach nameOnly}
        />
      </span>{#if isHere && taken}<span class="rest" aria-hidden="true">
          {taken.slice(typed.length)}
        </span>{/if}
      {#if only && voicesIn(only)}<span class="voices">{voicesIn(only)}</span>{/if}
    </span>
    {#if isHere}
      <!-- As many as fit whole: the next line is out of sight. -->
      <span class="behind" id="{id}-others">
        {#if isNew}
          <span class="note">Nobody has spoken here yet</span>
        {:else if last && last.item === lastItem}
          <span class="said"><Bird name={last.author} size={18} /><span>{last.words}</span></span>
        {:else if !isOfferOutside}
          {#each others as name (name)}
            <button
              type="button"
              tabindex="-1"
              onmousedown={(event) => event.preventDefault()}
              onclick={() => take(name)}
            >
              {name}
            </button>
          {/each}
        {/if}
      </span>
    {/if}
    <span class="spoken" role="status">
      {taken ? `${taken}, Enter takes it` : isNew ? 'Nobody has spoken here yet' : ''}
    </span>
  {:else if canAdd}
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
  {#if onfiles && !isLocked && !isHere}<AddFile {onfiles} />{/if}
  {#if isFirst && !isHere}
    <span class="first">Nobody has spoken here yet. You are the first.</span>
  {/if}
  {@render after?.()}
</div>

<style>
  div {
    display: flex;
    flex-wrap: wrap;
    gap: 0 14px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  /* So that what goes onto a line of its own stands where the other draft's sentence does. */
  .placed {
    align-content: start;
    row-gap: 7px;
  }

  .place {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .apart {
    flex-basis: 100%;
    order: 1;
  }

  .placed > .first {
    order: 1;
    margin: 0;
  }

  .chosen {
    font-weight: 500;

    &:hover:enabled {
      color: var(--text-1);
    }

    &:disabled {
      cursor: default;
    }
  }

  /* So that nobody takes them for offers. */
  .choosing .chosen {
    color: var(--text-1);
  }

  .add {
    display: flex;
    align-items: center;
    gap: 5px;

    &:hover {
      color: var(--text-1);
    }
  }

  .first {
    margin-left: 4px;
  }

  :global([data-size='phone']) .first {
    flex-basis: 100%;
    margin: 4px 0 0;
  }

  .word {
    display: flex;
    color: var(--text-1);
    white-space: pre;
  }

  /* As wide as what is typed, and the caret behind it. */
  .typed {
    position: relative;

    > span {
      visibility: hidden;
    }
  }

  input {
    position: absolute;
    top: 0;
    left: 0;
    width: calc(100% + 3px);
    color: var(--text-1);
    caret-color: var(--text-1);

    &:focus-visible {
      outline: 0;
    }
  }

  .typed:has(> span:empty) {
    width: 2px;
  }

  .rest {
    color: var(--text-2);
  }

  .voices {
    margin-left: 5px;
    color: var(--text-3);
  }

  .behind {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 0 14px;
    min-width: 0;
    height: 18px;
    overflow: hidden;

    button {
      color: var(--text-2);

      &:hover {
        color: var(--text-1);
      }
    }
  }

  .word:has(.rest) + .behind button:not(:hover) {
    color: var(--text-3);
  }

  .said {
    display: flex;
    gap: 6px;
    min-width: 0;

    > span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
</style>
