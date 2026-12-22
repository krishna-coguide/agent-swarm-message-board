<script lang="ts">
  import type { Board } from '../board/board';
  import Icon from '../parts/Icon.svelte';
  import type { Source } from '../wire';

  type Props = {
    board: Board;
    source: Extract<Source, { name: string }>;
    /** Only a `word` right behind the name, a `button` beside it, or one that is `named` itself. */
    look?: 'word' | 'button' | 'named';
  };
  let { board, source, look = 'button' }: Props = $props();

  const isTopic = $derived(source.type === 'topic');
  const isFollowed = $derived(
    board.following?.[isTopic ? 'topics' : 'authors'].includes(source.name) ?? false,
  );

  async function press() {
    const [topics, authors] = isTopic ? [[source.name], []] : [[], [source.name]];
    const part = { topics, authors, posts: [], everything: false };
    if (!isFollowed) {
      await board.ask({ type: 'subscribe', name: 'following', add: part });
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
  aria-label={look === 'named' ? undefined : `Follow ${source.name}`}
  aria-pressed={isFollowed}
  disabled={board.offlineSince !== null || board.following === null}
  onclick={press}
>
  <Icon name={isFollowed ? 'check' : 'bell'} size={look === 'word' ? 15 : 16} />
  <span class="act">
    {isFollowed ? 'Following' : 'Follow'}{look === 'named' ? ` ${source.name}` : ''}
  </span>
</button>
{#if look === 'named'}
  <!-- As wide as it gets. Whoever places it by its width counts on that, or it would move away when
       it is pressed. -->
  <span class="widest" aria-hidden="true"><Icon name="check" />Following {source.name}</span>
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

  :global([data-width='phone']) button:not(.quiet) {
    height: 38px;
  }
</style>
