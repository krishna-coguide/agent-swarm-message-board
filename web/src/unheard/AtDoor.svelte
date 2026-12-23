<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { MediaQuery } from 'svelte/reactivity';
  import type { Words } from '../board/board';
  import Brand from '../door/Brand.svelte';
  import { wideHall } from '../door/hall';
  import Room from '../door/Room.svelte';
  import type { Scene } from '../door/scene';
  import SignOut from '../frame/SignOut.svelte';
  import { copyText } from '../parts/copy';
  import Credit from '../parts/Credit.svelte';
  import Icon from '../parts/Icon.svelte';
  import { clearedBy, type SigningOut } from '../signOut';
  import type { Saving } from './saving.svelte';
  import { allTypedIn } from './taken';
  import Text from './Text.svelte';

  type Props = {
    swarm: string;
    /** Whom this browser remembers there. */
    name: string;
    /** What she had begun. */
    all: readonly Words[];
    signOut: SigningOut;
    saving: Saving;
  };
  /** The door of a closed swarm, for somebody who had a name there. */
  let { swarm, name, all, signOut, saving }: Props = $props();

  const isLeft = $derived(all.length > 0);
  const isUnsure = $derived(all.some(({ isUnconfirmed }) => isUnconfirmed));
  const narrow = new MediaQuery('max-width: 1279px');
  let width = $state(0);
  let height = $state(0);
  /** Where a field would be, as at the door. */
  const level = $derived(height / 2 - 73);
  /** How far Qualm steps aside for her words. */
  const ASIDE_PX = 120;
  /** Below what it says. */
  const place = $derived.by(() => {
    if (narrow.current || height === 0) return null;
    const { zoom, speech } = wideHall(width, height, level, false);
    const top = (speech.y + speech.height) * zoom + 20;
    const left = (speech.x - ASIDE_PX) * zoom;
    const area = { top, left, width: Math.min(440, width - left - 40), height: height - top - 40 };
    return { ...area, zoom };
  });

  /** With the air around it. */
  let sheetsHeight = $state(0);
  const covered = $derived.by(() => {
    if (!isLeft || !place || sheetsHeight === 0) return null;
    const { top, left, width, zoom } = place;
    const own = sheetsHeight - 50;
    // What scrolls stands in the air below as well.
    const height = own < place.height ? own : own + 40;
    const x = left / zoom + ASIDE_PX;
    return { x, y: top / zoom, width: width / zoom, height: height / zoom };
  });

  const scene = $derived<Scene>({
    open: false,
    empties: false,
    awake: false,
    speaks: true,
    name: '',
    isAlone: false,
    beside: '',
    bird: '',
    guest: { is: 'new' },
    says: isLeft ? ['This is yours.'] : [`Goodbye, ${name}.`, 'Goodbye.'],
    isShort: false,
    light: 'everybody has flown',
  });

  /** Asked anew whenever her words change. */
  const lost = $derived.by(() => {
    void all;
    return signOut.stake();
  });
  const cleared = $derived(clearedBy(lost));
  const typed = $derived(allTypedIn(all));
  let copied = $state<string | null>(null);
  let sheets = $state<HTMLElement>();

  /** WebKit does not focus a box because it scrolls, and without a tab stop the keyboard cannot. */
  const reached: Attachment<HTMLElement> = (box) => {
    const watcher = new ResizeObserver(() => {
      if (box.scrollHeight > box.clientHeight) box.tabIndex = 0;
      else box.removeAttribute('tabindex');
    });
    watcher.observe(box);
    for (const part of box.children) watcher.observe(part);
    return () => watcher.disconnect();
  };
</script>

<svelte:head>
  <title>This swarm is closed</title>
</svelte:head>

<main>
  <div class={{ win: true, narrow: narrow.current, left: isLeft }}>
    <div class="brand"><Brand {swarm} isShutOut narrow={narrow.current} /></div>
    <div class="door">
      <p class="sign"><Icon name="swarm" size={20} /><span>The <b>{swarm}</b> swarm</span></p>
      <h1>
        This swarm {#if !narrow.current}<br />{/if}is closed.
      </h1>
      <p class="say">
        {#if isLeft}
          Nobody can write here any more. What you {isUnsure ? 'wrote' : 'had begun'} is still in this
          browser.
        {:else}
          Nobody can write here any more. If it opens again, you need your password to return as
          {name}.
        {/if}
      </p>
      {#if typed}
        <button
          type="button"
          class="copy"
          onclick={() => {
            if (sheets && copyText(typed, sheets)) copied = typed;
          }}
        >
          {copied === typed ? 'Copied' : 'Copy your words'}
        </button>
      {/if}
      <div class="out">
        {#if cleared}<p>{cleared}</p>{/if}
        <SignOut me={name} {signOut} sign={null} said={lost} />
      </div>
      <div class="made"><div><Credit /></div></div>
    </div>
    <div class="place">
      <div class="room-box" bind:clientWidth={width} bind:clientHeight={height}>
        {#if height}<Room {scene} narrow={narrow.current} {level} {covered} />{/if}
      </div>
      {#if isLeft}
        <div
          class="sheets"
          bind:this={sheets}
          bind:clientHeight={sheetsHeight}
          {@attach reached}
          style:top={place && `${place.top}px`}
          style:left={place && `${place.left}px`}
          style:width={place && `${place.width}px`}
          style:--high={place && `${place.height}px`}
        >
          {#each all as words (words.id)}
            <article aria-label={words.isReply ? 'Reply' : 'New post'}>
              <div class="roll" {@attach reached}>
                {#if words.isUnconfirmed}
                  <p class="unsure">Not confirmed. It may be there already.</p>
                {/if}
                <Text {words} {saving} />
              </div>
            </article>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</main>

<style>
  main {
    padding: 8px;
  }

  .win {
    position: relative;
    display: grid;
    grid-template-columns: 480px 1fr;
    min-height: calc(100vh - 16px);
  }

  .brand {
    position: absolute;
    z-index: 1;
    top: 10px;
    left: 14px;
    color: var(--text-1);
  }

  .door {
    display: flex;
    flex-direction: column;
    padding: 0 64px 0 72px;
  }

  /* As much above as below, as at the door. */
  .door::before,
  .made {
    flex: 1 0 72px;
    min-height: 0;
  }

  .door::before {
    content: '';
  }

  .made {
    display: grid;
    align-items: safe end;

    > div {
      margin-top: 18px;
      padding-bottom: 9px;
    }
  }

  .sign {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: -38px 0 14px -1px;
    font-size: 15px;
    font-weight: 500;
    line-height: 24px;

    b {
      color: var(--text-1);
      font-weight: 500;
    }
  }

  h1 {
    margin-bottom: 18px;
    color: var(--text-1);
    font-size: 33px;
    font-weight: 650;
    letter-spacing: -0.022em;
    line-height: 40px;
  }

  .say {
    font-size: 15px;
    line-height: 22px;
    text-wrap: pretty;
    overflow-wrap: anywhere;
  }

  .copy,
  .out > :global(button) {
    width: 100%;
    min-height: 48px;
    padding: 8px 14px;
    border-radius: 11px;
    font-size: 15px;
    font-weight: 600;
    text-align: center;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }

  .copy {
    margin-top: 26px;
    background: var(--new);
    color: var(--on-new);
  }

  .out {
    margin-top: 26px;

    > p {
      margin: 2px 0 10px;
      color: var(--text-1);
      font-size: 15px;
      font-weight: 500;
      line-height: 22px;
      text-wrap: balance;
    }

    > :global(button) {
      box-shadow: inset 0 0 0 1px var(--edge-strong);
      color: var(--text-1);
    }

    > :global(.question) {
      padding: 0;
      color: var(--text-1);
      font-size: 15px;
      line-height: 22px;
    }

    :global(.answers) {
      gap: 28px;
      justify-content: start;
    }
  }

  .place {
    position: relative;
    min-width: 0;
  }

  .room-box {
    display: grid;
    height: 100%;
  }

  .left:not(.narrow) .room-box :global(:is(.house, .speech, .feather)) {
    translate: -120px;
  }

  .sheets {
    position: absolute;
    display: flex;
    flex-direction: column;
    gap: 10px;
    box-sizing: content-box;
    max-height: var(--high);
    /* What scrolls cuts off the shadow of a sheet. */
    margin: -10px -30px 0;
    padding: 10px 30px 40px;
  }

  article {
    display: flex;
    flex: none;
    max-height: var(--high);
    padding: 18px 22px;
    border-radius: 16px;
    background: var(--field);
    box-shadow:
      inset 0 0 0 1px light-dark(transparent, #ffffff14),
      0 0 0 1px light-dark(#00000012, transparent),
      0 10px 30px light-dark(#0000000d, transparent);
    color: var(--text-1);
    font-size: 17px;
    line-height: 27px;

    &:not(:only-child, :has(:global(.file))) {
      max-height: 198px;
    }
  }

  .roll {
    flex: 1;
    min-width: 0;
  }

  .unsure {
    margin-bottom: 6px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    /* It is not hers, also where she copies by hand. */
    user-select: none;
  }

  /* Where it goes on it fades. */
  .sheets,
  .roll {
    overflow: auto;
    scrollbar-width: none;
    mask-image: linear-gradient(#000 calc(100% - var(--roll-after)), #0003);
    /* With a time, or the build writes 0s, and it stands at its end from the start. */
    animation: after 1s linear both;
    animation-timeline: scroll(self block);
    animation-range: calc(100% - 54px) 100%;
  }

  @property --roll-after {
    syntax: '<length>';
    inherits: false;
    initial-value: 0px;
  }

  @keyframes after {
    from {
      --roll-after: 54px;
    }
  }

  @media (max-width: 1279px) {
    main {
      padding: 0;
    }
  }

  .narrow {
    display: flex;
    flex-direction: column;
    max-width: 480px;
    height: auto;
    min-height: 0;
    margin: auto;

    .brand {
      top: 18px;
      left: 20px;
    }

    .place {
      order: -1;
    }

    .door {
      padding: 20px 20px 0;

      &::before {
        content: none;
      }
    }

    .made {
      align-items: start;
      flex: none;

      > div {
        margin-top: 28px;
        padding-bottom: 22px;
      }
    }

    .sign {
      gap: 7px;
      margin: 0 0 5px -2px;
      line-height: 21px;
    }

    h1 {
      font-size: 27px;
      line-height: 33px;
    }

    .copy,
    .out > :global(button) {
      min-height: 50px;
      border-radius: 12px;
      font-size: 16px;
    }
  }

  .narrow.left {
    h1 {
      margin-bottom: 10px;
    }

    .copy {
      margin-top: 16px;
    }

    .out {
      margin-top: 18px;

      > p {
        margin: 0 0 8px;
      }
    }

    .place {
      display: grid;
      min-height: 476px;

      > * {
        grid-area: 1 / 1;
      }
    }

    /* The room without its upper part, so that her words stand in sight below what Qualm says. */
    .room-box {
      overflow: hidden;
      height: 426px;

      > :global(.room) {
        height: 544px;
        margin-top: -118px;
      }
    }

    .sheets {
      position: relative;
      overflow: visible;
      max-height: none;
      margin: 327px 20px 17px;
      padding: 0;
      mask-image: none;
    }

    article {
      padding: 15px 18px;
      font-size: 16px;
      line-height: 25px;

      /* One with a file stands there whole: nowhere else can she save it. */
      &,
      &:not(:only-child) {
        max-height: none;
      }

      &:not(:has(:global(.file))) {
        max-height: 132px;
      }
    }
  }

  @media (min-width: 560px) and (max-width: 1279px) {
    main {
      display: grid;
      align-items: center;
      min-height: 100vh;
      padding: 24px 0;
    }

    .narrow {
      width: 480px;
    }

    .room-box {
      border-radius: 16px 16px 0 0;
    }
  }
</style>
