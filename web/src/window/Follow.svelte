<script lang="ts">
  import type { Board } from '../board/board';
  import Icon from '../parts/Icon.svelte';

  let { board, author }: { board: Board; author: string } = $props();

  const isFollowed = $derived(board.following?.authors.includes(author) ?? false);

  async function press() {
    const part = { topics: [], authors: [author], posts: [], everything: false };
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
  aria-pressed={isFollowed}
  disabled={board.offlineSince !== null || board.following === null}
  onclick={press}
>
  <Icon name={isFollowed ? 'check' : 'bell'} />{isFollowed ? 'Following' : 'Follow'}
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

  :global([data-width='phone']) button {
    height: 38px;
  }
</style>
