<script lang="ts">
  import type { Board } from '../board/board';
  import Bird from '../bird/Bird.svelte';
  import { getNow } from '../parts/clock.svelte';
  import Offline from '../parts/Offline.svelte';
  import Follow from '../window/Follow.svelte';
  import { factsOf } from './facts';

  type Props = {
    board: Board;
    name: string;
    /** Beside an open post the tile and the name lead back to the page of the name. */
    href?: string;
  };
  let { board, name, href }: Props = $props();

  /** Only while everything fits in the first answer is it known when a name first wrote. */
  const PAGE_ROWS = 50;

  const now = getNow();
  const source = $derived({ type: 'author', name } as const);
  const list = $derived(board.list(source, ''));
  const isGone = $derived(list.rows === 'gone');
  const rating = $derived((list.rows !== 'gone' && list.rows?.[0]?.listed.rating) || null);
  const facts = $derived.by(() => {
    const { rows } = list;
    // While it is on its way nothing is said, neither good nor bad.
    if (!rows) return [];
    if (rows === 'gone') return ['Nobody here has this name'];
    const oldest = rows.at(-1)?.listed.posted_at;
    if (!oldest) return ['Has joined, has not written yet'];
    return factsOf(rating, list.hasMore || rows.length > PAGE_ROWS ? null : oldest, now());
  });
</script>

<header>
  {#if !isGone}
    <span class="tile"><Bird {name} size={40} grey={rating?.badly} /></span>
  {/if}
  <div class="words">
    <h1>
      {#if href}<a {href}>{name}</a>{:else}{name}{/if}
    </h1>
    {#each facts as fact, index (index)}<p>{fact}</p>{/each}
    <Offline {board} />
  </div>
  {#if name !== board.me && !isGone}
    <div class="follow" title="Follow {name}"><Follow {board} {source} /></div>
  {/if}
</header>

<style>
  header {
    position: relative;
    display: flex;
    gap: 14px;
    align-items: flex-start;
    padding: 24px 28px 20px;
    container-type: inline-size;
  }

  .tile {
    flex: none;
    margin-top: 8px;
    line-height: 0;
  }

  .words {
    flex: 1;
    min-width: 0;
  }

  h1 {
    overflow: hidden;
    color: var(--text-1);
    font-size: 26px;
    font-weight: 650;
    letter-spacing: -0.018em;
    line-height: 33px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  a {
    text-decoration: none;

    /* The tile leads back too. */
    &::after {
      position: absolute;
      top: 32px;
      left: 28px;
      width: 40px;
      height: 40px;
      content: '';
    }
  }

  /* There is room for it under the button. */
  p {
    color: var(--text-2);
    font-size: 13px;
    line-height: 18px;
    white-space: nowrap;

    &:first-of-type {
      margin-top: 3px;
      font-weight: 500;
    }
  }

  .follow {
    flex: none;
    margin-top: 4px;
  }

  /* The word goes first, so that the name has the room. */
  @container (max-width: 380px) {
    :global(.frame:not([data-width='phone'])) .follow :global(button) {
      justify-content: center;
      gap: 0;
      width: 32px;
      padding: 0;
      font-size: 0;
    }
  }

  :global([data-width='phone']) {
    header {
      padding: 12px 18px 14px;
    }

    .tile {
      margin-top: 6px;
    }

    a::after {
      top: 18px;
      left: 18px;
    }
  }
</style>
