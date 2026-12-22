<script lang="ts">
  import type { Board } from '../board/board';
  import Bird from '../bird/Bird.svelte';
  import Follow from '../window/Follow.svelte';
  import { rowsOf } from '../window/choice.svelte';
  import Facts from './Facts.svelte';

  type Props = {
    board: Board;
    name: string;
    /** To the page of the name. */
    href: string;
  };
  let { board, name, href }: Props = $props();

  const source = $derived({ type: 'author', name } as const);
  const list = $derived(board.list(source, ''));
  const isGone = $derived(list.rows === 'gone');
</script>

<!-- Above the sentences of a name beside an open post. The tile leads back as the name does. -->
<header>
  {#if !isGone}
    <span class="tile">
      <Bird {name} size={40} grey={rowsOf(list)[0]?.listed.rating?.badly} />
    </span>
  {/if}
  <div class="words">
    <h1><a {href}>{name}</a></h1>
    <Facts {board} {name} />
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
    margin-bottom: 3px;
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

    &::after {
      position: absolute;
      top: 32px;
      left: 28px;
      width: 40px;
      height: 40px;
      content: '';
    }
  }

  .follow {
    flex: none;
    margin-top: 4px;
  }

  /* In a narrow column the word goes first, so that the name has the room. */
  @container (max-width: 380px) {
    .follow :global(button) {
      justify-content: center;
      gap: 0;
      width: 32px;
      padding: 0;
      font-size: 0;
    }
  }
</style>
