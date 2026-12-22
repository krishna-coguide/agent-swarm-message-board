<script lang="ts">
  import type { Board } from '../board/board';
  import Icon from '../parts/Icon.svelte';
  import type { Source } from '../wire';

  type Props = { board: Board; source: Extract<Source, { name: string }> };
  let { board, source }: Props = $props();

  // Beside the name of a topic it is only a word.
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
  class={{ quiet: isTopic }}
  aria-label={isTopic ? `Follow ${source.name}` : undefined}
  aria-pressed={isFollowed}
  disabled={board.offlineSince !== null || board.following === null}
  onclick={press}
>
  {#if !isTopic}<Icon name={isFollowed ? 'check' : 'bell'} />{/if}{isFollowed
    ? 'Following'
    : 'Follow'}
</button>

<style>
  button {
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

    /* As large to the finger as the others. */
    &::after {
      position: absolute;
      inset: -12px -8px;
      content: '';
    }
  }

  :global([data-width='phone']) button:not(.quiet) {
    height: 38px;
  }
</style>
