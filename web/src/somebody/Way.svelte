<script lang="ts">
  import type { Board } from '../board/board';
  import Bird from '../bird/Bird.svelte';
  import Icon from '../parts/Icon.svelte';
  import { addressOf, goTo, pageAt, type View } from '../router';
  import { nameOf } from '../window/List.svelte';

  type Props = {
    board: Board;
    name: string;
    isBadly: boolean;
    /** The name on the page itself is out of sight, and the sentences do not say whose they are. */
    isNamed: boolean;
    /** Up to the top of the page. */
    onup: () => void;
  };
  let { board, name, isBadly, isNamed, onup }: Props = $props();

  const FEED: View = { source: { type: 'swarm' }, words: '', item: null };

  /** The last place in this swarm that was not this name, as the browser remembers it. */
  function lastPlace(): { key: string; label: string } | null {
    if (!('navigation' in window)) return null;
    const here = navigation.currentEntry?.index ?? 0;
    for (const { url, key } of navigation.entries().slice(0, here).reverse()) {
      const page = pageAt(new URL(url ?? location.href));
      if (!('swarm' in page) || page.swarm !== board.swarm) continue;
      if (page.type === 'topics') return { key, label: 'All topics' };
      if (page.type !== 'window') continue;
      const { source } = page.view;
      if (source.type !== 'author' || source.name !== name)
        return { key, label: nameOf(page.view) };
    }
    return null;
  }
  const from = lastPlace();

  function goBack(): void {
    if (from) navigation.traverseTo(from.key);
    else goTo(addressOf(board.swarm, FEED), 'push');
  }
</script>

<div>
  <button type="button" class="back" onclick={goBack}>
    <Icon name="back" size={20} />{from?.label ?? nameOf(FEED)}
  </button>
  {#if isNamed}
    <button type="button" class="up" aria-label="{name}, to the top" onclick={onup}>
      <Bird {name} size={24} grey={isBadly} /><span>{name}</span>
    </button>
  {/if}
</div>

<style>
  div {
    position: sticky;
    z-index: 2;
    top: 0;
    display: flex;
    justify-content: space-between;
    height: 48px;
    background: var(--list);
    font-size: 15px;
  }

  button {
    display: flex;
    align-items: center;
    height: 48px;
  }

  .back {
    flex: none;
    gap: 4px;
    padding: 0 18px 0 10px;
    color: var(--text-2);
    font-weight: 500;
  }

  .up {
    gap: 8px;
    min-width: 0;
    padding-right: 18px;
    color: var(--text-1);
    font-weight: 600;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
