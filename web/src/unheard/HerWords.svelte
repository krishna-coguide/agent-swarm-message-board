<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import type { Words } from '../board/board';
  import { HOST } from '../door/hall';
  import SignOut from '../frame/SignOut.svelte';
  import { getNow } from '../parts/clock.svelte';
  import { copyText } from '../parts/copy';
  import Icon from '../parts/Icon.svelte';
  import { clearedBy, type SigningOut } from '../signOut';
  import type { Saving } from './saving.svelte';
  import { saysOf, type Silent } from './says';
  import { typedIn } from './taken';
  import Text from './Text.svelte';

  type Props = {
    /** A closed swarm. */
    one: Silent;
    /** What she had begun there. */
    all: readonly Words[];
    signOut: SigningOut;
    saving: Saving;
    /** On the phone it covers the list the focus was in. */
    isCovering?: boolean;
  };
  let { one, all, signOut, saving, isCovering = false }: Props = $props();

  const now = getNow();
  const says = $derived(saysOf(one, now()));
  /** Asked anew whenever her words change. */
  const lost = $derived.by(() => {
    void all;
    return signOut.stake();
  });
  const cleared = $derived(clearedBy(lost));

  /** What was copied last. */
  let copied = $state<string | null>(null);
  let texts = $state<HTMLElement>();
  let scroll = $state<HTMLElement>();

  export function turn(pages: 1 | -1): void {
    // A few lines stay in sight.
    if (scroll) scroll.scrollBy({ top: pages * (scroll.clientHeight - 90) });
  }

  const takeFocus = (heading: HTMLElement) => {
    if (untrack(() => isCovering)) heading.focus({ preventScroll: true });
  };

  function copy(typed: string, at: number): void {
    const shown = texts?.children[at]?.querySelector('.hers');
    if (shown && copyText(typed, shown)) copied = typed;
  }
</script>

<div class="scroll" data-key="Space" bind:this={scroll}>
  <h1 tabindex="-1" {@attach takeFocus}>{says.first}. <span>{says.second}</span></h1>
  <div class="by">
    <Bird name={HOST} size={40} />
    <div>
      <b>Qualm</b>
      <p>at the door</p>
    </div>
  </div>
  <div class="texts" bind:this={texts}>
    {#each all as words, at (words.id)}
      {const typed = $derived(typedIn(words))}
      {const isCopied = $derived(copied === typed)}
      {const kind = $derived(words.isReply ? 'Reply' : 'New post')}
      <article aria-label={kind}>
        <Bird name={one.name} size={32} />
        <div class="said">
          <header>
            <b>{one.name}</b>
            <span>{kind}</span>
            {#if words.isUnconfirmed}<span>Not confirmed</span>{/if}
            {#if typed}
              <button type="button" onclick={() => copy(typed, at)}>
                <Icon name={isCopied ? 'check' : 'copy'} size={15} />{isCopied ? 'Copied' : 'Copy'}
              </button>
            {/if}
          </header>
          <div class="hers"><Text {words} {saving} /></div>
        </div>
      </article>
    {/each}
  </div>
  <div class="end">
    {#if cleared}<p>{cleared}</p>{/if}
    <SignOut me={one.name} {signOut} sign={null} said={lost} />
  </div>
</div>

<style>
  .scroll {
    flex: 1;
    min-height: 0;
    /* As an open post. */
    padding: 36px max(56px, 50% - 340px) 28px;
    overflow: auto;
    scrollbar-width: none;
  }

  h1 {
    outline: 0;
    color: var(--text-1);
    font-size: 26px;
    font-weight: 650;
    letter-spacing: -0.016em;
    line-height: 33px;
    overflow-wrap: anywhere;
    text-wrap: balance;

    > span {
      display: inline-block;
    }
  }

  .by {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 18px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 20px;
  }

  b {
    color: var(--text-1);
    font-size: 14px;
    font-weight: 600;
  }

  .by b {
    display: block;
  }

  .texts {
    margin-top: 30px;
    padding-top: 26px;
    border-top: 1px solid var(--edge);
  }

  article {
    display: grid;
    grid-template-columns: 32px 1fr;
    gap: 0 14px;
    padding-bottom: 22px;
  }

  .said {
    min-width: 0;
  }

  header {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 20px;
    color: var(--text-3);
    font-size: 13px;
    white-space: nowrap;

    > b {
      overflow: hidden;
      text-overflow: ellipsis;
    }

    > button {
      position: relative;
      display: flex;
      flex: none;
      align-items: center;
      gap: 5px;
      height: 26px;
      margin: 0 -7px 0 auto;
      padding: 0 7px;
      border-radius: 7px;
      color: var(--text-1);
      font-weight: 500;

      &:hover {
        background: var(--on);
      }

      &:active {
        background: var(--press);
      }
    }
  }

  .hers {
    margin-top: 2px;
    color: var(--text-body);
    font-size: 15px;
    line-height: 23px;
  }

  .end {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 16px;
    margin-top: 4px;
    padding-top: 16px;
    border-top: 1px solid var(--edge);

    > p {
      color: var(--text-1);
      font-size: 15px;
      font-weight: 500;
      line-height: 22px;
      text-wrap: balance;
    }

    > :global(button) {
      max-width: 100%;
      padding: 6px 13px;
      border-radius: 8px;
      box-shadow: inset 0 0 0 1px var(--edge-strong);
      color: var(--text-2);
      font-weight: 500;
      line-height: 20px;
      text-wrap: balance;
      overflow-wrap: anywhere;

      &:hover {
        color: var(--text-1);
      }
    }

    > :global(.question) {
      flex-basis: 100%;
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

  :global([data-width='middle']) .scroll {
    padding: 32px max(32px, 50% - 340px) 28px;
  }

  :global([data-width='narrow']) {
    .scroll {
      padding: 28px 28px 24px;
    }

    h1 {
      font-size: 23px;
      line-height: 29px;
    }
  }

  :global([data-width='phone']) {
    .scroll {
      padding: 6px 18px 24px;
    }

    h1 {
      font-size: 22px;
      line-height: 28px;
      text-wrap: pretty;
    }

    .texts {
      margin-top: 24px;
      padding-top: 22px;
    }

    header > button {
      height: 34px;

      /* 44 for a finger. */
      &::after {
        position: absolute;
        inset: -5px 0;
        content: '';
      }
    }

    .hers {
      font-size: 15.5px;
    }

    .end {
      margin-top: 0;
      padding-top: 20px;

      > :global(button) {
        width: 100%;
        min-height: 44px;
        margin-top: 4px;
        padding: 11px 14px;
        font-size: 15px;
        line-height: 22px;
        text-align: center;
      }
    }
  }
</style>
