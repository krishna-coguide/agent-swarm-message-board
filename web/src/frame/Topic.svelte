<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { Topic } from '../wire';

  /** Between the line and the birds beside it, in px. */
  const GAP = 7;
  /** So many letters between two hyphens can be too wide for the strip. */
  const LONG = 10;

  /** Where a name may break in the strip: at its hyphens, and a long part in its middle, or its last
   * letter would stand alone. Boxes of their own would hide it from the search of the browser. */
  const piecesOf = (name: string) =>
    name.split(/(?<=-)(?=[^\d-])/).flatMap((part) => {
      const letters = part.replace(/-$/, '').length;
      const half = Math.ceil(letters / 2);
      return letters < LONG ? [part] : [part.slice(0, half), part.slice(half)];
    });

  type Props = {
    topic: Topic;
    /** Its swarm, if another one has a topic of this name here. */
    swarm: string | null;
    href: string;
    isLit: boolean;
    /** Those who spoke last, as many as are shown. */
    birds: string[];
    /** Those among them who came while she looked on. */
    joined: string[];
    /** How many spoke in the last hour. */
    voices: number;
    /** How many more than the birds spoke. */
    rest: number;
    /** The birds stand in rows below the name. */
    isWide: boolean;
    /** In the strip, where the birds stand above the name. */
    isSmall: boolean;
    /** Nobody hears of its swarm now. */
    isQuiet: boolean;
    onclick: () => void;
  };
  let {
    topic,
    swarm,
    href,
    isLit,
    birds,
    joined,
    voices,
    rest,
    isWide,
    isSmall,
    isQuiet,
    onclick,
  }: Props = $props();

  const names = $derived(`${voices} ${voices === 1 ? 'name' : 'names'} in the last hour`);
  const last = $derived(topic.recent_authors.slice(0, Math.min(voices, 3)).join(', '));

  /** The swarm stands on a line of its own, whole. In the strip it always does. */
  let isBelow = $derived.by(() => {
    void [topic.name, swarm, birds, voices, isWide];
    return isSmall;
  });
  /** Beside the name it would take the room of the birds, as a long name does. */
  function fit(beside: HTMLElement): void {
    void [voices, isWide];
    const isPushed = crowd && seats().length < birds.length;
    if (isPushed || beside.scrollWidth > beside.clientWidth) isBelow = true;
  }

  let line = $state<HTMLElement>();
  let crowd = $state<HTMLElement>();
  /** The bird that says its name. `room` is what the birds beside it leave of the line, in px. */
  let asked = $state.raw<{ name: string; isByKey: boolean; room: number | null } | null>(null);
  const said = $derived(asked && birds.includes(asked.name) ? asked : null);

  /** Birds that found no room on the line are there, but nobody sees them. */
  function seats(): HTMLElement[] {
    const all = [...(crowd?.querySelectorAll<HTMLElement>('.seat') ?? [])];
    return isWide || isSmall ? all : all.filter((seat) => seat.offsetTop === all[0]?.offsetTop);
  }

  function ask(name: string | undefined, isByKey: boolean): void {
    const first = seats()[0];
    if (!name || !first || !line) return;
    const left = first.getBoundingClientRect().left - line.getBoundingClientRect().left;
    asked = { name, isByKey, room: isWide || isSmall ? null : Math.floor(left) - GAP };
  }

  function step(event: KeyboardEvent): void {
    const isRight = event.key === 'ArrowRight';
    if (!isRight && event.key !== 'ArrowLeft') return;
    // With one of these it is the browser's own, such as Back.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const seen = birds.slice(0, seats().length);
    const at = said ? seen.indexOf(said.name) : isRight ? -1 : seen.length;
    ask(seen[at + (isRight ? 1 : -1)], true);
  }
</script>

{#snippet broken(name: string)}
  {#each piecesOf(name) as piece, at (at)}{#if at}<wbr />{/if}{piece}{/each}
{/snippet}

<a
  class={{
    topic: true,
    wide: isWide && !isSmall,
    small: isSmall,
    ringed: said?.isByKey,
    quiet: isQuiet,
  }}
  {href}
  aria-current={isLit ? 'page' : undefined}
  aria-label="{topic.name}{swarm ? ` in ${swarm}` : ''}, {names}, last {last}"
  {onclick}
  onkeydown={step}
  onblur={() => (asked = null)}
>
  <span
    class={{ line: true, asked: said }}
    bind:this={line}
    style:width={said?.room ? `${said.room}px` : undefined}
  >
    <Icon name="hash" size={18} />
    <span class="words">
      {#if said}<span class="who">{said.name}</span>{/if}
      <span class="what">
        <span class="name">
          {#if isSmall}{@render broken(topic.name)}{:else}{topic.name}{/if}
        </span>
        {#if swarm && !isBelow}<span class="swarm" {@attach fit}>{swarm}</span>{/if}
        <span class="number"><span class="voices" title={names}>{voices}</span></span>
      </span>
    </span>
  </span>
  {#if swarm && isBelow}
    <span class="swarm below">
      {#if isSmall}{@render broken(swarm)}{:else}{swarm}{/if}
    </span>
  {/if}
  <span class={{ crowd: true, single: birds.length === 1 }} bind:this={crowd}>
    {#each birds as name (name)}
      <span
        role="none"
        class={{
          seat: true,
          new: joined.includes(name),
          ring: said?.isByKey && said.name === name,
        }}
        onpointerenter={({ pointerType }) => pointerType !== 'touch' && ask(name, false)}
        onpointerleave={() => (asked = null)}
      >
        <Bird {name} size={isSmall ? 20 : 22} isMuted />
      </span>
    {/each}
    {#if rest}<span class="rest">+{rest}</span>{/if}
  </span>
</a>
<!-- The link has said the first three. -->
<span class="spoken" aria-live="polite">{said?.isByKey ? said.name : ''}</span>

<style>
  .topic {
    --face: 22px;
    --height: 30px;

    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 1px;
    padding: 0 20px 0 10px;
    border-radius: 8px;
    color: var(--text-2);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      background: var(--hover);
      color: var(--text-1);
    }

    &:active {
      background: var(--press);
    }

    &[aria-current] {
      background: var(--on);
      color: var(--text-1);
    }

    &:focus-visible {
      outline-offset: -2px;
    }

    /* One ring at a time. */
    &.ringed {
      outline: 0;
      background: var(--hover);
      color: var(--text-1);
    }
  }

  /* As the other rows in Side.svelte. */
  .quiet:not(:hover, .ringed, [aria-current]) {
    --clear: 55%;
    --haze: var(--ground);

    color: var(--text-3);
  }

  .line {
    display: flex;
    align-items: center;
    gap: 11px;
    min-width: 0;
    white-space: nowrap;

    > :global(svg) {
      color: var(--text-3);
    }
  }

  .words,
  .what {
    display: flex;
    min-width: 0;
    height: var(--height);
    line-height: var(--height);
  }

  .name,
  .who {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Its own line, or it would stand on that of the larger name, 1 px lower. */
  .number {
    font-size: 12.5px;
  }

  .voices {
    padding-left: 6px;
    color: var(--text-3);
    font-variant-numeric: tabular-nums;
  }

  .swarm {
    flex-shrink: 9999;
    overflow: hidden;
    padding-left: 8px;
    color: var(--text-3);
  }

  .topic:not(.small, .wide):has(> .below) {
    flex-wrap: wrap;
    row-gap: 0;

    /* However long the name is, the birds stay beside it. */
    > .line {
      max-width: calc(100% - var(--face) - 6px);
    }
  }

  .below {
    flex-basis: 100%;
    order: 1;
    margin-top: -5px;
    padding: 0 0 5px 29px;
    line-height: 20px;
    overflow-wrap: anywhere;
  }

  .topic:is(:hover, .ringed, [aria-current]) .voices {
    color: var(--text-2);
  }

  /* The name of a bird stands at the right end of the line. What finds no room beside it wraps into
    a second line, which is not shown: first the number, then the name of the topic, each whole. */
  .asked {
    flex: none;

    .words {
      flex: 1;
      flex-flow: row-reverse wrap;
      gap: 0 8px;
      overflow: hidden;
    }

    .who {
      max-width: 100%;
      color: var(--text-1);
      font-size: 13px;
    }

    .what {
      flex: 1 0 auto;
    }

    .number {
      display: flex;
      flex: 1;
      flex-wrap: wrap;
      overflow: hidden;
      width: 0;
      height: var(--height);

      &::before {
        height: var(--height);
        content: '';
      }
    }
  }

  /* A long name takes the room of the faces first, down to one: those that find none wrap into a
    second line, which is not shown. Only then does the name end in dots. The padding is for the
    ring. */
  .crowd {
    --ring-room: 4px;

    display: flex;
    flex: 1 1 calc(var(--face) + 2 * var(--ring-room));
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 4px;
    overflow: hidden;
    min-width: calc(var(--face) + 2 * var(--ring-room));
    height: calc(var(--face) + 2 * var(--ring-room));
    margin: calc(-1 * var(--ring-room));
    padding: var(--ring-room);
  }

  .seat {
    --full: 80%;

    position: relative;
    border-radius: 6px;
    transition: --full 0.15s;

    /* From one bird to the next the pointer is never between them. */
    &::after {
      position: absolute;
      inset: -2px;
      content: '';
    }
  }

  .new {
    animation: sit 0.44s cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  @keyframes sit {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .new {
      animation: none;
    }
  }

  .ring {
    outline: 2px solid var(--ring);
    outline-offset: 1px;
  }

  .topic:is(:hover, .ringed, [aria-current]) .seat {
    --full: 100%;
  }

  .rest {
    align-self: center;
    padding-left: 3px;
    color: var(--text-2);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;
    white-space: nowrap;
  }

  .wide {
    display: block;

    .below {
      display: block;
    }

    /* The number stops where the crowd below it stops. */
    .line:not(.asked) {
      padding-right: 17px;
    }

    .crowd {
      display: grid;
      grid-template-columns: repeat(6, 22px);
      justify-content: start;
      overflow: visible;
      height: auto;
      margin: 0;
      padding: 2px 0 11px 29px;
    }
  }

  .small {
    --height: 14px;

    display: flex;
    flex-direction: column;
    gap: 5px;
    width: 72px;
    margin: 0;
    padding: 7px 2px 6px;

    .line {
      order: 2;
      max-width: 100%;
      padding: 0;

      > :global(svg) {
        display: none;
      }
    }

    .name,
    .who {
      font-size: 11.5px;
      text-align: center;
    }

    .below {
      order: 3;
      width: 100%;
      padding: 0;
      font-size: 11.5px;
      line-height: 14px;
      text-align: center;
    }

    .words,
    .what {
      height: auto;
    }

    .name {
      white-space: normal;
      overflow-wrap: anywhere;
    }

    /* The name of a bird stands over that of the topic, or what is below would move up. */
    .asked {
      width: 100%;

      .words {
        display: grid;
      }

      .words > * {
        grid-area: 1 / 1;
        min-width: 0;
      }

      .what {
        visibility: hidden;
      }
    }

    .number {
      display: none;
    }

    .crowd {
      display: grid;
      flex: none;
      grid-template-columns: repeat(2, 20px);
      gap: 3px;
      overflow: visible;
      min-width: 0;
      height: auto;
      margin: 0;
      padding: 0;
    }

    .crowd.single {
      grid-template-columns: 20px;
    }
  }
</style>
