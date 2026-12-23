<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { birdOf, INK, WHITE } from '../bird/bird';
  import Head from '../bird/Head.svelte';
  import type { Seat } from '../first/seat';
  import { firstThatFits, shrunk } from './fitting';
  import { narrowHall, wideHall, HOST, type Guest, type Hall, type Spot } from './hall';
  import type { Scene } from './scene';
  import Silhouette from './Silhouette.svelte';

  type Props = {
    scene: Scene;
    narrow: boolean;
    level: number;
    /** Something stands here in front of the room, in the pixels in which the hall is drawn. */
    covered?: { x: number; y: number; width: number; height: number } | null;
  };
  let { scene, narrow, level, covered = null }: Props = $props();

  let width = $state(0);
  let height = $state(0);
  const kept = $derived(scene.guest.is === 'kept');
  /** With nothing to fill in below it. */
  const isHigh = $derived(scene.guest.is === 'twice');
  const hall = $derived.by(() => {
    if (width === 0 || height === 0) return null;
    return narrow ? narrowHall(width, height, kept, isHigh) : wideHall(width, height, level, kept);
  });
  const ground = $derived(birdOf(scene.bird).colours.ground);
  const empty = $derived(scene.light === 'everybody has flown');

  // Whoever is signed in stands in front, the one who wants in waits behind.
  const door = $derived.by(() => {
    if (!hall || scene.guest.is !== 'behind') return hall?.door;
    const size = narrow ? 84 : 132;
    return { x: narrow ? 102 : 98, y: hall.door.y + (hall.door.size - size) / 2, size };
  });
  const behind = $derived.by(() => {
    if (!hall || scene.guest.is !== 'behind') return null;
    const size = narrow ? 72 : 110;
    return { x: narrow ? 46 : 20, y: hall.door.y + (hall.door.size - size) / 2, size };
  });
  const called = $derived.by(() => {
    if (hall && scene.isAlone) {
      const { letters } = hall.called;
      return narrow ? { x: 50, width: hall.width - 100, letters } : { x: 24, width: 318, letters };
    }
    if (!hall || !door || scene.guest.is !== 'behind') return hall?.called;
    const x = door.x + door.size + (narrow ? 14 : 18);
    return narrow
      ? { x, width: hall.width - 58 - door.x - door.size, letters: 24 }
      : { x, width: 104, letters: 30 };
  });

  // By themselves, or every letter would set the clocks back.
  const isOpen = $derived(scene.open);
  const isOut = $derived(scene.light === 'out');

  let left = $state<Record<string, boolean>>({});
  let drawn: Hall | null = null;
  // The news runs outwards from the door. In each frame only those turn whom it has reached: all
  // heads at once stop WebKit for a quarter of a second. When nobody is there any more, those far
  // off lose interest first.
  $effect(() => {
    const open = isOpen;
    const looksLeft = (guest: Guest) => (open ? guest.greets : guest.talks);
    if (!hall) return;
    if (drawn !== hall) {
      drawn = hall;
      left = Object.fromEntries(hall.guests.map((guest) => [guest.name, looksLeft(guest)]));
      return;
    }
    const slowly = open && !untrack(() => prefersReducedMotion.current);
    const waiting = hall.guests
      .map((guest, index) => ({
        guest,
        at: slowly
          ? 60 + guest.distance * 600 + ((index * 37) % 50)
          : (open ? guest.distance : 1 - guest.distance) * 200,
      }))
      .sort((one, other) => one.at - other.at);
    const start = performance.now();
    let frame = requestAnimationFrame(function turn(now) {
      while (waiting[0] && waiting[0].at <= now - start) {
        const { guest } = waiting[0];
        left[guest.name] = looksLeft(guest);
        waiting.shift();
      }
      if (waiting.length > 0) frame = requestAnimationFrame(turn);
    });
    return () => cancelAnimationFrame(frame);
  });

  // In the dark one of those in front blinks now and then, never two at once.
  let blinking = $state<string | null>(null);
  $effect(() => {
    if (!isOut || !hall || prefersReducedMotion.current) return;
    const near = hall.guests.filter((guest) => guest.near > 0.8);
    let timer = setTimeout(function blink() {
      blinking = near[Math.floor(Math.random() * near.length)]?.name ?? null;
      timer = setTimeout(() => {
        blinking = null;
        timer = setTimeout(blink, 2050 + Math.random() * 2800);
      }, 150);
    }, 1400);
    return () => {
      clearTimeout(timer);
      blinking = null;
    };
  });

  // A few feathers where the front row stood.
  const feathers = $derived.by(() => {
    if (!hall || !empty) return [];
    const front = hall.guests
      .filter((guest) => guest.near > (narrow ? 0.8 : 0.98))
      .sort((one, other) => (narrow ? one.x - other.x : one.y - other.y));
    const length = narrow ? 55 : 70;
    return [
      { along: 0.06, turned: -38, colour: '#c4582f' },
      { along: 0.3, turned: 24, colour: '#5d9268' },
      { along: 0.62, turned: 68, colour: '#3a5fa0' },
      { along: 0.88, turned: -22, colour: '#e3ad45' },
    ].map(({ along, turned, colour }) => {
      const { x, y } = front[Math.round(along * (front.length - 1))] as Guest;
      const top = y * (narrow ? height / 396 : 1) - length / 2;
      return { colour, turned, length, left: x - length * 0.2, top };
    });
  });
  /** One that looked out from under what is in front would only seem lost there. */
  const seen = $derived(
    feathers.filter(({ left, top, length }) => {
      if (!covered) return true;
      const dx = left + length * 0.2 - covered.x - covered.width / 2;
      const dy = top + length / 2 - covered.y - covered.height / 2;
      const reach = length / 2;
      return Math.abs(dx) > reach + covered.width / 2 || Math.abs(dy) > reach + covered.height / 2;
    }),
  );

  /** How far down Qualm's sentence begins. */
  export const topOfSpeech = () => (hall ? hall.speech.y - 1 : 0);

  let seatBox = $state<HTMLElement>();
  export function seatInView(): Seat | null {
    if (!seatBox) return null;
    const { left: x, top: y, right, bottom, width: size } = seatBox.getBoundingClientRect();
    if (x < 0 || y < 0 || right > innerWidth || bottom > innerHeight) return null;
    return { x: x + size / 2, y: y + size / 2, size };
  }

  // Each flies away from her, the farthest first.
  const farthest = $derived(
    hall ? Math.max(...hall.guests.map((guest) => distanceFrom(hall.seat, guest))) : 0,
  );
  const distanceFrom = (seat: Spot, at: Spot) => Math.hypot(at.x - seat.x, at.y - seat.y);
  function flight(seat: Spot, at: Spot): string {
    const distance = distanceFrom(seat, at);
    const way = (farthest - distance + 300) / distance;
    return `${((at.x - seat.x) * way).toFixed(1)}px ${((at.y - seat.y) * way).toFixed(1)}px`;
  }
  const flightStart = (seat: Spot, at: Spot) =>
    `${Math.round(150 + (1 - distanceFrom(seat, at) / farthest) * 350)}ms`;

  const corner = (middle: number, size: number) => `${(middle - size / 2).toFixed(1)}px`;
</script>

{#snippet tile(name: string)}
  <svg viewBox="0 0 40 40">
    <rect width="40" height="40" fill={birdOf(name).colours.ground} />
    <g class="head"><Head {name} /></g>
  </svg>
{/snippet}

<!-- The shape of a bird, cut through to what is behind: a place only this one fills. -->
{#snippet place(name: string)}
  <rect width="40" height="40" fill={birdOf(name).colours.ground} />
  <g class="hole"><Silhouette {name} /></g>
{/snippet}

{#snippet seat(at: Spot)}
  <div
    bind:this={seatBox}
    class={['seat', { seen: scene.awake || scene.guest.is === 'seated' }]}
    style:left={corner(at.x, at.size)}
    style:top={corner(at.y, at.size)}
    style:width="{at.size}px"
    style:height="{at.size}px"
    style:--ground-of-guest={ground}
  >
    {#if scene.guest.is === 'kept'}
      <svg viewBox="0 0 40 40" class="turned">{@render place(scene.bird)}</svg>
    {:else if scene.guest.is === 'new' || (scene.guest.is === 'seated' && scene.guest.wasNew)}
      <svg viewBox="0 0 40 40" class="turned">
        <rect width="40" height="40" fill={ground} />
        <g class="shadow"><Silhouette name={scene.bird} /></g>
      </svg>
    {/if}
    {#if scene.guest.is === 'seated' || scene.guest.is === 'twice'}
      <div class={['sitting', { arrives: scene.guest.is === 'seated' && scene.guest.wasNew }]}>
        {@render tile(scene.bird)}
      </div>
    {/if}
  </div>
{/snippet}

<section
  class={{
    room: true,
    narrow,
    open: scene.open,
    awake: scene.awake,
    speaks: scene.speaks,
    seated: scene.guest.is === 'seated',
    out: isOut,
    empty,
    empties: scene.empties,
    high: isHigh,
    short: scene.isShort,
  }}
  bind:clientWidth={width}
  bind:clientHeight={height}
>
  <!-- Not with every letter of a name. -->
  <p class="heard" role="status">
    {scene.speaks && (scene.isAlone || scene.bird === scene.name) ? scene.says[0] : ''}
  </p>
  {#if hall && door && called}
    <div
      class="scene"
      style:width="{hall.width}px"
      style:height="{hall.height}px"
      style:transform="scale({hall.zoom})"
      style:--drop="{hall.drop}px"
    >
      <div aria-hidden="true">
        <svg class="edge" width={hall.width} height={hall.height}>
          <path d={hall.wall} class="rim" />
          {#if !empty}
            <g class="way">
              <path d={hall.way + hall.closing} class="inside" />
              <path d={hall.way} class="rim" />
            </g>
          {/if}
        </svg>
        {#if !empty}
          <div class="hall">
            {#each hall.guests as guest, index (guest.name)}
              <div
                class={['tile', { left: left[guest.name] }]}
                style:left={corner(guest.x, guest.size)}
                style:top={corner(guest.y, guest.size)}
                style:width="{guest.size}px"
                style:height="{guest.size}px"
                style:--away={flight(hall.seat, guest)}
                style:--leaves-after={flightStart(hall.seat, guest)}
                style:--near={guest.near}
                style:--lit-after="{Math.round(guest.distance * 520)}ms"
                style:--eyes={0.05 + 0.95 * Math.max(0, (guest.near - 0.3) / 0.7) ** 1.5}
              >
                <div class="lit">{@render tile(guest.name)}</div>
                <!-- In the dark there are only two eyes, and they look to the door. -->
                <svg class="eyes" viewBox="0 0 40 40">
                  <g class={['lid', { shut: blinking === guest.name }]}>
                    {#each [11.5, 27.5] as x (x)}
                      <circle cx={x} cy="20" r="6.6" fill={WHITE} />
                      <circle cx={x - 2.5} cy={19 + (index % 3)} r="3.3" fill={INK} />
                    {/each}
                  </g>
                </svg>
              </div>
            {/each}
            {#if !kept && scene.guest.is !== 'outside'}{@render seat(hall.seat)}{/if}
          </div>
        {/if}
        {#if kept && scene.bird}{@render seat(hall.kept)}{/if}
        <!-- Until somebody comes Qualm sits on the seat it then offers. -->
        <div
          class="tile house left"
          style:left={corner(hall.host.x, hall.host.size)}
          style:top={corner(hall.host.y, hall.host.size)}
          style:width="{hall.host.size}px"
          style:height="{hall.host.size}px"
          style:--away={flight(hall.seat, hall.host)}
          style:--leaves-after={flightStart(hall.seat, hall.host)}
          style:--sits="translate({hall.seat.x - hall.host.x}px, {hall.seat.y +
            hall.drop -
            hall.host.y}px) scale({hall.seat.size / hall.host.size})"
        >
          {@render tile(HOST)}
        </div>
        {#if behind}
          <div
            class="behind"
            style:left="{behind.x}px"
            style:top="{behind.y}px"
            style:width="{behind.size}px"
            style:height="{behind.size}px"
          >
            {@render tile(scene.bird)}
          </div>
        {/if}
        <div
          class={['guest', { front: behind }]}
          style:left="{door.x}px"
          style:top="{door.y}px"
          style:width="{door.size}px"
          style:height="{door.size}px"
        >
          {#if scene.guest.is === 'behind'}
            {@render tile(scene.guest.front)}
          {:else if scene.bird}
            <svg viewBox="0 0 40 40">
              {#if scene.guest.is === 'seated'}
                {@render place(scene.bird)}
              {:else}
                <rect width="40" height="40" fill={ground} />
              {/if}
              <g class="head"><Head name={scene.bird} /></g>
              {#if scene.guest.is === 'unproved' || scene.guest.is === 'proved'}
                <g class={['cover', { gone: scene.guest.is === 'proved' }]}>
                  {@render place(scene.bird)}
                </g>
              {/if}
            </svg>
          {/if}
        </div>
        {#if !empty}
          <p
            class={['called', { alone: scene.isAlone }]}
            style:left="{called.x}px"
            style:top="{hall.door.y + hall.door.size / 2 - 46}px"
          >
            <b
              {@attach shrunk(
                scene.guest.is === 'behind' ? scene.guest.signedIn : scene.name,
                called.width,
                called.letters,
              )}
            ></b>
            {scene.beside}
          </p>
        {/if}
        {#each seen as feather (feather.colour)}
          <svg
            class="feather"
            viewBox="0 0 24 60"
            width={feather.length * 0.4}
            height={feather.length}
            style:left="{feather.left}px"
            style:top="{feather.top}px"
            style:transform="rotate({feather.turned}deg)"
          >
            <path
              d="M12 1C19 9 22 21 20 33C19 41 16 46 12.5 49C8 46 4 40 3.5 32L8 30L3.3 27C3 17 6 8 12 1Z"
              fill={feather.colour}
            />
            <path d="M12 9C12.6 24 12.6 42 11 59" class="quill" />
          </svg>
        {/each}
      </div>
      <p
        class="speech"
        style:left={hall.speech.side === 'left' ? `${hall.speech.x}px` : null}
        style:right={hall.speech.side === 'right' ? `${hall.speech.x}px` : null}
        style:top="{hall.speech.y}px"
        style:height="{hall.speech.height}px"
        aria-hidden="true"
      >
        <b>Qualm</b>
        <span {@attach firstThatFits(scene.says, hall.speech.width)}></span>
      </p>
    </div>
  {/if}
</section>

<style>
  .room {
    --rim: light-dark(#dedee2, #ffffff13);
    --quiet: light-dark(#55555d, #b8b8c0);
    --soon: cubic-bezier(0.2, 0.8, 0.2, 1);
    position: relative;
    overflow: hidden;
    border-radius: 12px;
  }

  /* By night the lamp at the door decides whom one sees. By day one sees everybody, and far away
     is only smaller. */
  .scene {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
    will-change: transform;
    background: radial-gradient(
      circle at 98px 377px,
      light-dark(#fff, #212125) 0,
      light-dark(#fff, #1d1d20) 380px,
      light-dark(#fff, #131315) 720px,
      light-dark(#fff, #0d0d0e) 960px
    );
    transition: background 0.3s;
  }

  svg {
    display: block;
  }

  .tile svg,
  .seat svg,
  .behind svg,
  .guest svg {
    width: 100%;
    height: 100%;
  }

  .edge {
    position: absolute;
    left: 0;
    top: 0;
    overflow: visible;
  }

  .inside {
    fill: var(--ground);
  }

  .rim {
    fill: none;
    stroke: var(--rim);
    vector-effect: non-scaling-stroke;
  }

  .way,
  .house {
    transition: transform 0.42s var(--soon);
  }

  .way {
    transform: translateX(-372px);
  }

  .open .way {
    transform: none;
  }

  .tile,
  .seat,
  .guest,
  .behind {
    position: absolute;
    border-radius: 25%;
  }

  /* Each bird is a layer of its own, or WebKit paints the whole hall for every head that turns. */
  .tile {
    will-change: transform;
  }

  .tile svg {
    border-radius: 25%;
  }

  .hall .tile::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 25%;
    background: light-dark(transparent, #000);
    opacity: calc(1 - var(--near));
  }

  @media (prefers-color-scheme: light) {
    :global(:root:not([data-look='dark'])) .hall .tile {
      scale: calc(1 - (1 - var(--near)) * 0.36);
    }
  }

  :global(:root[data-look='light']) .hall .tile {
    scale: calc(1 - (1 - var(--near)) * 0.36);
  }

  /* The head turns in one jerk, as birds do. Its ground stays. */
  .head {
    transform-origin: 20px 20px;
  }

  .left .head,
  .turned {
    transform: scaleX(-1);
  }

  .house {
    transform: var(--sits);
  }

  .open .house,
  .seated .house,
  .out .house,
  .empty .house {
    transform: none;
  }

  .empties .hall .tile,
  .empties .house {
    visibility: hidden;
    translate: var(--away);
    transition:
      translate 0.5s cubic-bezier(0.2, 0, 0.57, 0) var(--leaves-after),
      visibility 0s calc(var(--leaves-after) + 0.5s);
  }

  /* When the wall is shut there is no wall any more. */
  .empties .edge {
    visibility: hidden;
    transition: visibility 0s 0.42s;
  }

  .seat,
  .guest,
  .behind {
    overflow: hidden;
  }

  .seat {
    opacity: 0;
    transition: opacity 0.2s;
  }

  .seat.seen {
    opacity: 1;
    transition-delay: 0.12s;
  }

  .seat svg {
    position: absolute;
    inset: 0;
  }

  .shadow {
    fill: light-dark(
      color-mix(in oklab, var(--ground-of-guest) 68%, #1a0a08),
      color-mix(in oklab, var(--ground-of-guest) 54%, #1a0a08)
    );
  }

  .hole {
    fill: var(--ground);
  }

  .seat .hole {
    fill: light-dark(var(--sheet), var(--ground));
  }

  .arrives {
    animation: arrive 0s 0.5s backwards;
  }

  @keyframes arrive {
    from {
      opacity: 0;
    }
  }

  .guest {
    opacity: 0;
    transform: scale(0.94);
    transition:
      opacity 0.18s,
      transform 0.26s var(--soon);
  }

  .awake .guest {
    opacity: 1;
    transform: none;
  }

  .front {
    box-shadow: 0 0 0 5px var(--ground);
  }

  .guest .head {
    transition: transform 0.5s cubic-bezier(0.5, 0, 0.8, 0.6);
  }

  .seated .guest .head {
    transform: translateX(42px);
  }

  .cover {
    transition: opacity 0.28s;
  }

  .gone {
    opacity: 0;
  }

  .called,
  .speech {
    position: absolute;
    display: flex;
    flex-direction: column;
    justify-content: center;
    white-space: nowrap;
    opacity: 0;
    transition: opacity 0.2s;
  }

  .called {
    height: 92px;
    color: var(--quiet);
    font-size: 15px;
    line-height: 20px;
  }

  .alone {
    text-align: center;
  }

  .called b {
    color: var(--text-1);
    font-weight: 650;
    letter-spacing: -0.02em;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .open .called {
    opacity: 1;
    transition-delay: 0.16s;
  }

  .speech {
    color: var(--text-1);
    font-size: 26px;
    font-weight: 630;
    letter-spacing: -0.018em;
    line-height: 33px;
  }

  .speech span {
    align-self: flex-start;
    white-space: pre;
  }

  .speech b {
    color: var(--quiet);
    font-size: 14px;
    font-weight: 500;
    letter-spacing: 0;
    line-height: 19px;
  }

  .speaks .speech {
    opacity: 1;
    transition-delay: 0.12s;
  }

  /* For screen readers. */
  .heard {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  /* No connection: the lamp goes out, and one sees only the eyes. When it is back, the light goes
     on from the door outwards. */
  .eyes {
    position: absolute;
    inset: 0;
    z-index: 1;
    opacity: 0;
    transition: opacity 0.15s var(--lit-after);
  }

  .lit,
  .hall .tile::after {
    transition: opacity 0.25s var(--lit-after);
  }

  .out .lit,
  .out .hall .tile::after,
  .out .eyes {
    transition-delay: 0s;
  }

  .out .lit,
  .out .hall .tile::after,
  .out .seat {
    opacity: 0;
  }

  .out .eyes {
    opacity: var(--eyes);
  }

  .lid {
    transform-origin: 20px 20px;
    transition: transform 0.07s;
  }

  .shut {
    transform: scaleY(0.06);
  }

  .out .scene {
    background: light-dark(#26262b, #0f0f11);
  }

  .out .speech {
    --quiet: #b8b8c0;
    color: #f3f3f4;
  }

  .out .called {
    --quiet: light-dark(var(--text-2), #b8b8c0);
  }

  .feather {
    position: absolute;
    overflow: visible;
  }

  .quill {
    fill: none;
    stroke: light-dark(#00000052, #ffffff73);
    stroke-width: 1.5;
    stroke-linecap: round;
  }

  /* The two heights are those of `narrowHall`. */
  .narrow {
    height: clamp(334px, 100svh - 406px, 396px);
    border-radius: 0;
  }

  .narrow.short {
    height: clamp(334px, 100svh - 486px, 396px);
  }

  .narrow .scene {
    background: radial-gradient(
      circle at 50% 330px,
      light-dark(#fff, #212125) 0,
      light-dark(#fff, #1d1d20) 150px,
      light-dark(#fff, #131315) 330px,
      light-dark(#fff, #0d0d0e) 460px
    );
  }

  .narrow.out .scene {
    background: light-dark(#26262b, #0f0f11);
  }

  .narrow .way {
    transform: translateY(118px);
  }

  .narrow.open .way {
    transform: none;
  }

  .narrow .hall {
    position: absolute;
    inset: 0;
    transform: translateY(var(--drop));
    transition: transform 0.42s var(--soon);
    will-change: transform;
  }

  .narrow.open .hall,
  .narrow.seated .hall,
  .narrow.out .hall {
    transform: none;
  }

  .narrow .called {
    font-size: 14px;
    line-height: 18px;
  }

  .narrow .speech {
    font-size: 19px;
    line-height: 24px;
    text-align: right;
  }

  .narrow .speech span {
    align-self: flex-end;
  }

  .narrow .speech b {
    font-size: 13px;
    line-height: 17px;
  }

  @media (max-width: 559px) {
    .narrow.empty {
      height: max(396px, 100svh - 300px);
    }

    .narrow.high {
      height: max(334px, 100svh - 300px);
    }
  }

  @media (min-width: 560px) {
    .narrow {
      border-radius: 16px 16px 0 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      transition: none !important;
      animation: none !important;
    }
  }
</style>
