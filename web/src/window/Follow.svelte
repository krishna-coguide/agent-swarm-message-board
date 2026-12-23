<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { tick } from 'svelte';
  import type { Board } from '../board/board';
  import { isCommon } from '../parts/common';
  import { isRepeated } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import type { Follows, Source } from '../wire';
  import FullNote from './FullNote.svelte';
  import { fullOf } from './full';

  type Props = {
    board: Board;
    source: Extract<Source, { type: 'topic' | 'author' }> | { type: 'post'; item: number };
    /** Only a `word` right behind the name, a `button` beside it, or one that is `named` itself.
     * That of a post is always named, and says beside it what follows from it. */
    look?: 'word' | 'button' | 'named';
    /** Whether the last press was refused for want of room. For a place that has more room to say so. */
    onrefused?: (isRefused: boolean) => void;
  };
  let { board, source, look = 'button', onrefused }: Props = $props();

  const isPost = $derived(source.type === 'post');
  const whom = $derived(source.type === 'post' ? 'this post' : source.name);
  const isAmong = isCommon();
  const isNamed = $derived(look === 'named' || isPost);
  const isFollowed = $derived.by(() => {
    if (!board.following) return false;
    const { topics, authors, posts } = board.following;
    if (source.type === 'post') return posts.includes(source.item);
    return (source.type === 'topic' ? topics : authors).includes(source.name);
  });
  let isRefused = $state(false);
  const full = $derived(isRefused ? fullOf(board) : null);
  let note = $state<HTMLElement>();

  async function press() {
    const part: Follows = {
      topics: source.type === 'topic' ? [source.name] : [],
      authors: source.type === 'author' ? [source.name] : [],
      posts: source.type === 'post' ? [source.item] : [],
      everything: false,
    };
    isRefused = false;
    if (!isFollowed) {
      const answer = await board.ask({ type: 'subscribe', name: 'following', add: part });
      isRefused = answer.type === 'refused' && answer.refusal.code === 'invalid';
      // The last of them may just have been made in a terminal.
      if (isRefused) await board.ask({ type: 'subscriptions' });
      onrefused?.(isRefused);
      await tick();
      note?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const answer = await board.ask({
      type: 'unsubscribe',
      name: 'following',
      remove: { type: 'parts', ...part },
    });
    // Without its last part a subscription would be empty, so it goes as a whole. Never before:
    // another tab may just have added something.
    if (answer.type === 'refused' && answer.refusal.code === 'invalid')
      await board.ask({ type: 'unsubscribe', name: 'following', remove: { type: 'whole' } });
  }
</script>

<button
  type="button"
  class={{ quiet: look === 'word' }}
  aria-label={isNamed ? undefined : `Follow ${whom}${isAmong ? ` in ${board.swarm}` : ''}`}
  aria-pressed={isFollowed}
  disabled={board.offlineSince !== null || board.following === null}
  onclick={() => {
    if (!isRepeated()) void press();
  }}
>
  <Icon name={isFollowed ? 'check' : 'bell'} size={look === 'word' ? 15 : 16} />
  <span class="act">
    {isFollowed ? 'Following' : 'Follow'}{isNamed ? ` ${whom}` : ''}
  </span>
</button>
{#if look === 'named'}
  <!-- As wide as it gets. Whoever places it by its width counts on that, or it would move away when
       it is pressed. -->
  <span class="widest" aria-hidden="true"><Icon name="check" />Following {whom}</span>
{/if}
{#if isPost}
  <small role="status" bind:this={note}>
    {#if isFollowed}
      New comments come to your Inbox.
    {:else if full}<FullNote {full} />
    {/if}
  </small>
{/if}

<style>
  button,
  .widest {
    display: flex;
    flex: none;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 13px 0 10px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-weight: 500;
    white-space: nowrap;
  }

  .widest {
    height: 0;
    visibility: hidden;
  }

  button {
    &:hover {
      background: var(--hover);
    }

    &:active {
      background: var(--press);
    }

    &[aria-pressed='true'] {
      background: var(--on);
      box-shadow: none;
      color: var(--text-2);
    }

    &:disabled {
      opacity: 0.4;
      cursor: default;
    }
  }

  .quiet {
    position: relative;
    gap: 5px;
    height: auto;
    margin: 4px 10px 0 2px;
    padding: 0;
    box-shadow: none;
    font-size: 12.5px;
    line-height: 16px;

    &,
    &[aria-pressed='true'] {
      background: none;
      color: var(--text-3);
    }

    &:hover {
      color: var(--text-1);
    }

    /* Behind the longest names only the bell has room, and the word wraps out of sight. */
    .act {
      display: flex;
      flex-wrap: wrap;
      overflow: hidden;
      min-width: 0;
      height: 1lh;

      &::before {
        width: 1px;
        height: 1lh;
        margin-right: -1px;
        content: '';
      }
    }

    /* Larger to the finger, but not downwards: there the topics of a post can be pressed. */
    &::after {
      position: absolute;
      inset: -12px -12px 0 -10px;
      content: '';
    }
  }

  /* Beside the button on two lines at most. What has two sentences stands below it if either needs
   * more than one. */
  small {
    flex: 1 1 0;
    min-width: 0;
    scroll-margin-bottom: 16px;
    color: var(--text-2);
    font-size: 13px;
    line-height: 18px;
    text-wrap: balance;

    &:has(:global(.way)) {
      flex-basis: max-content;
    }
  }

  :global([data-width='phone']) button:not(.quiet) {
    height: 38px;
  }
</style>
