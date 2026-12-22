<script lang="ts">
  import { LIMITS } from '../board/contract';
  import { namesOnly } from '../parts/name';
  import type { Follows } from '../wire';
  import type { Shaping } from './shaping.svelte';
  import type { Moment, Small } from './smallLine';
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

  /** The line had not said so yet when the pointer went down. A hand that trembles makes it say so in the
   * middle of the press. */
  let isTooEarly = false;

  const nameOnly = namesOnly((typed, isOdd) => shaping.type(typed, isOdd));

  function point(isOn: boolean): void {
    if (button === 'ends' && name !== null) shaping.point(isOn ? { type: 'ends', name } : null);
  }

  function press(): void {
    const isAnswer = isSaid && !isTooEarly;
    isTooEarly = false;
    if (button === 'keeps') void shaping.keep();
    if (name === null || isResting) return;
    if (button === 'bringsBack') void shaping.bringBack(name);
    if (button !== 'ends') return;
    // Whatever she presses with: it never ends before the line has said so.
    if (isAnswer) void shaping.end(name);
    else point(true);
  }

  function onpointerdown({ target, pointerType }: PointerEvent): void {
    if (target instanceof Node && spot?.contains(target)) {
      isTooEarly = !isSaid;
      if (pointerType === 'touch') isHere = false;
    } else if (isAsked) point(false);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    if (!event.repeat) void shaping.keep();
  }
</script>

<svelte:window {onpointerdown} />

<div
  class={['naming', name === null && (moment.full !== null || shaping.ended.size > 0) && 'full']}
>
  {#if button}
    <div class={['line', name === null && 'new']}>
      {#if name !== null}
        <p class={['called', isEnded && 'ended']}>
          {isEnded ? 'You called it' : 'You call it'} <b>{name}</b>.
        </p>
      {:else}
        <div class="called" style:--start="{start}px">
          <label for="feed-name" bind:offsetWidth={start}>Call it&nbsp;</label>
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
            {@attach nameOnly}></textarea>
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
          onpress={press}
          onpoint={(isOn) => {
            isHere = isOn;
            point(isOn);
          }}
        />
      </div>
    </div>
  {/if}
  <SmallLine {small} {before} {onback} />
</div>

<style>
  /* Or the margin of its first line would lie outside of it. */
  .naming {
    display: flow-root;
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

  .naming > :global(.small:first-child) {
    padding-top: 10px;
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

  /* Where her feeds stand below it: `Call it` comes as soon as one has ended, and none of them moves. */
  .full {
    min-height: 68px;

    > :global(.small) {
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
