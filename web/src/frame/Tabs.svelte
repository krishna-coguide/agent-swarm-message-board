<script lang="ts">
  import type { Board } from '../board/board';
  import { addressOf, newPostIn, topicsOf, type View } from '../router';
  import type { Source } from '../wire';
  import { emptyTopicIn } from '../parts/emptyTopic';
  import Icon, { type IconName } from '../parts/Icon.svelte';

  type Props = {
    board: Board;
    view: View | null;
    /** The page of all topics is open, with its field above the bar. */
    isTopics: boolean;
    /** What is hers lies over the page. */
    isUnfolded: boolean;
  };
  let { board, view, isTopics, isUnfolded = $bindable() }: Props = $props();

  const news = $derived(board.list({ type: 'inbox' }, '').news);
  const isHere = (type: Source['type']) =>
    !isUnfolded && !view?.words && view?.source.type === type;
</script>

{#snippet tab(source: Source, name: string, icon: IconName, isDotted: boolean)}
  <a
    class={{ dotted: isDotted }}
    href={addressOf(board.swarm, { source, words: '', item: null })}
    aria-label={isDotted ? `${name}, something new` : name}
    aria-current={isHere(source.type) ? 'page' : undefined}
    onclick={() => (isUnfolded = false)}
  >
    <Icon name={icon} size={23} />
  </a>
{/snippet}

<nav class={{ edged: !isTopics || isUnfolded }} aria-label="Pages">
  {@render tab({ type: 'swarm' }, 'Feed', 'feed', false)}
  {@render tab({ type: 'inbox' }, 'Inbox', 'inbox', news !== 0)}
  <a
    href={newPostIn(board.swarm, view?.item ?? null, emptyTopicIn(board, view))}
    aria-label="New post"
  >
    <Icon name="pen" size={23} />
  </a>
  <a
    href={topicsOf(board.swarm)}
    aria-label="Topics"
    aria-current={isTopics && !isUnfolded ? 'page' : undefined}
    onclick={() => (isUnfolded = false)}
  >
    <Icon name="hash" size={23} />
  </a>
</nav>

<style>
  nav {
    display: flex;
    flex: none;
    justify-content: space-around;
    padding: 5px 14px 12px;
  }

  .edged {
    border-top: 1px solid var(--edge);
  }

  a {
    position: relative;
    display: grid;
    place-items: center;
    width: 60px;
    height: 44px;
    border-radius: 10px;
    color: var(--text-3);
  }

  [aria-current] {
    color: var(--text-1);
  }

  .dotted::after {
    position: absolute;
    top: 8px;
    right: 16px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--you);
    box-shadow: 0 0 0 2.5px var(--list);
    content: '';
  }
</style>
