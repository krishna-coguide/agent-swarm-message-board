<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { LIMITS } from '../board/contract';
  import { getNow } from '../parts/clock.svelte';
  import { isSecondPress } from '../parts/double';
  import { isForInput } from '../parts/keys';
  import { namesOnly } from '../parts/name';
  import type { Follows } from '../wire';
  import type { Shaping } from './shaping.svelte';
  import { atRest, longestOf, type Moment, type Small, smallLineOf } from './smallLine';
  import SmallLine from './SmallLine.svelte';
  import Spot from './Spot.svelte';

  type Props = {
    shaping: Shaping;
    moment: Moment;
    small: Small;
    before: string;
    onback: (part: Follows, isByKey: boolean) => void;
  };
  let { shaping, moment, small, before, onback }: Props = $props();

  const now = getNow();
  const WORDS = { keeps: 'Keep', ends: 'End this feed', bringsBack: 'Bring it back' };

  const { name, button, isResting, isEnded, called, hand } = $derived(shaping);
  /** Where the name begins. */
  let start = $state(0);
  let spot = $state<HTMLElement>();
  /** Her pointer, or the focus of her keyboard. */
  let isHere = $state(false);
  const isSaid = $derived(button === 'ends' && hand?.type === 'ends');
  /** By a press and not by pointing, as a finger does. */
  const isAsked = $derived(isSaid && !isHere);

  /** At a word, in the sentence or among those she could add, and the line says what comes of it. Between two
   * words that is still asked for, but without a connection nobody answers. */
  const isPointing = $derived(
    hand !== null && hand.type !== 'ends' && (moment.hand !== null || !moment.isOffline),
  );

  const nameOnly = namesOnly((typed, isOdd) => shaping.type(typed, isOdd));

  /** Firefox and Safari report no `blur` of a field that goes, and it goes when there is no room any more. */
  const takesCaretAlong = () => () => {
    if (shaping.isNaming) shaping.call(false);
  };

  function point(isOn: boolean): void {
    if (button === 'ends' && name !== null) shaping.point(isOn ? { type: 'ends', name } : null);
  }

  function press(wasSaid: boolean): void {
    if (button === 'keeps') void shaping.keep();
    if (name === null || isResting) return;
    if (button === 'bringsBack') void shaping.bringBack(name);
    if (button !== 'ends') return;
    // Whatever she presses with: it never ends before the line has said so.
    if (wasSaid) void shaping.end(name);
    else point(true);
  }

  /** Elsewhere it takes the question back. The word that asks is shorter, so the second press of a double
   * one can fall beside it, and is no such press. */
  function onpointerdown({ target, pointerType }: PointerEvent): void {
    if (target instanceof Node && spot?.contains(target)) {
      // What her keyboard has had said, the finger that comes to it needs not ask again.
      if (pointerType === 'touch' && !isSaid) isHere = false;
    } else if (isAsked && !isSecondPress()) point(false);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || isForInput(event)) return;
    event.preventDefault();
    if (!event.repeat) void shaping.keep();
  }
</script>

<svelte:window {onpointerdown} />

<!-- Also where the field does not stand yet: its name begins behind these words. -->
<span class="called ruler" aria-hidden="true" bind:offsetWidth={start}>Call it&nbsp;</span>
<div class={['naming', shaping.needsRoom && 'full']}>
  <div class="stands">
    {#if button}
      <div class={['line', name === null && 'new']}>
        {#if name !== null}
          <p class={['called', isEnded && 'ended']}>
            {isEnded ? 'You called it' : 'You call it'} <b>{name}</b>.
          </p>
        {:else}
          <div class="called" style:--start="{start}px">
            <label for="feed-name">Call it&nbsp;</label>
            <span class={['name', !called && 'none']} aria-hidden="true">{called || '…'}</span>
            <textarea
              id="feed-name"
              rows="1"
              value={called}
              maxlength={LIMITS.name_max_chars}
              autocapitalize="none"
              autocomplete="off"
              spellcheck="false"
              aria-invalid={moment.naming?.problem ? true : undefined}
              onfocus={() => shaping.call(true)}
              onblur={() => shaping.call(false)}
              {onkeydown}
              {@attach nameOnly}
              {@attach takesCaretAlong}></textarea>
          </div>
        {/if}
        <div
          bind:this={spot}
          class={[
            'spot',
            button === 'keeps' && 'main',
            isResting && 'resting',
            (isHere || isAsked) && 'lit',
          ]}
        >
          <Spot
            word={isAsked ? 'End it' : WORDS[button]}
            {isResting}
            {isSaid}
            onpress={press}
            onpoint={(isOn) => {
              isHere = isOn;
              point(isOn);
            }}
          />
        </div>
      </div>
    {/if}
    <div class={['lines', { pointing: isPointing }]}>
      <SmallLine {small} {before} {onback} />
      <!-- It needs as much room as without her hand, or the posts below would come up. -->
      {#if isPointing}
        <div class="unseen">
          <SmallLine small={smallLineOf(atRest(moment), now())} before="" onback={() => {}} />
        </div>
      {/if}
    </div>
  </div>
  {#if shaping.needsRoom}
    {#each longestOf(moment, shaping.names) as most, at (at)}
      <div class="stands unseen">
        <!-- `Call it` comes as soon as one has ended. -->
        {#if most.last}
          <div class="line new">
            <div class="called" style:--start="{start}px">
              <span class="name">{called || '…'}</span>
            </div>
            <div class="spot main"><button type="button">{WORDS.keeps}</button></div>
          </div>
        {/if}
        <div class="lines">
          <SmallLine small={smallLineOf(most, now())} before="" onback={() => {}} />
        </div>
      </div>
    {/each}
  {/if}
</div>

<style>
  /* Or the margin of its first line would lie outside of it. */
  .stands {
    display: flow-root;
    grid-area: 1 / 1;
    min-width: 0;
  }

  .unseen {
    visibility: hidden;
  }

  .line {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin: 4px 0 10px;
  }

  .new {
    margin-top: 6px;
  }

  .lines {
    display: grid;

    > :global(*) {
      grid-area: 1 / 1;
      min-width: 0;
    }

    &:first-child :global(.small) {
      padding-top: 10px;
    }

    /* What she points at takes these rows. It can still be read there, and on her way to the next word it does
     * not come back. */
    > :global(.small .gives) {
      transition: opacity 0s 0.2s;
    }

    &.pointing > :global(.small .gives) {
      position: absolute;
      opacity: 0;
      transition: none;
    }
  }

  .called {
    position: relative;
    flex: 1;
    min-width: 0;
    color: var(--text-3);
    font-size: 22px;
    font-weight: 500;
    letter-spacing: -0.01em;
    line-height: 34px;
  }

  .ruler {
    position: absolute;
    visibility: hidden;
  }

  label {
    position: absolute;
    cursor: text;
  }

  b,
  .name,
  textarea {
    color: var(--text-1);
    font-weight: 650;
    overflow-wrap: anywhere;
  }

  b {
    transition: color 0.2s;
  }

  .ended b {
    color: var(--text-3);
  }

  /* It makes the room, and the field over it breaks its lines at the same places. */
  .name {
    display: block;
    visibility: hidden;
    padding-right: 3px;
    text-indent: var(--start);
  }

  .none {
    visibility: visible;
    color: var(--text-3);
    font-weight: 500;
  }

  textarea {
    position: absolute;
    inset: 0;
    display: block;
    overflow: hidden;
    width: 100%;
    height: 100%;
    padding-right: 3px;
    letter-spacing: inherit;
    text-indent: var(--start);
    resize: none;
    caret-color: var(--text-1);

    &:focus-visible {
      outline: 0;
    }
  }

  .called:focus-within .none {
    visibility: hidden;
  }

  .spot {
    flex: none;
    margin: 1px -10px 1px 0;
    border-radius: 8px;
    color: var(--text-2);

    :global(button) {
      height: 32px;
      padding: 2px 10px 0;
      border-radius: inherit;
      font-size: 13px;
      font-weight: 500;
    }

    &:active {
      background: var(--press);
    }
  }

  .lit {
    background: var(--hover);
    color: var(--text-1);
  }

  .main {
    margin: 0;
    border-radius: 9px;
    background: var(--new);
    color: var(--on-new);

    :global(button) {
      height: 34px;
      padding: 0 16px;
      font-size: 14px;
      font-weight: 600;
    }

    &:active {
      background: var(--new);
    }
  }

  .resting {
    color: var(--text-3);

    :global(button) {
      cursor: default;
    }
  }

  .main.resting {
    background: var(--on);
  }

  /* Her feeds stand below it, and none of them moves. */
  .full {
    display: grid;

    > .stands > .lines > :global(.small) {
      min-height: 18px;
    }
  }

  :global([data-width='phone']) .spot :global(button) {
    position: relative;
    font-size: 14.5px;

    /* As large as a thumb. */
    &::after {
      position: absolute;
      inset: -6px 0;
      content: '';
    }
  }

  :global([data-width='phone']) .main :global(button) {
    font-size: 15px;
  }

  @media (prefers-reduced-motion: reduce) {
    b {
      transition: none;
    }
  }
</style>
