<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board } from '../board/board';
  import type { View } from '../router';
  import type { Source } from '../wire';
  import Icon, { type IconName } from '../parts/Icon.svelte';
  import { leadsFromAll, leadsIn } from './leads';

  type Props = {
    at: Board;
    isCommon: boolean;
    /** This browser remembers more than one swarm. */
    isSeveral: boolean;
    /** In the Inbox. */
    news: number | 'many';
    view: View | null;
    /** The page of all topics is open, with its field above the bar. */
    isTopics: boolean;
    /** What is hers lies over the page. */
    isUnfolded: boolean;
  };
  let { at, isCommon, isSeveral, news, view, isTopics, isUnfolded }: Props = $props();

  const leads = $derived(isCommon ? leadsFromAll(at.swarm) : leadsIn(at.swarm, isSeveral));
  /** The feed of one of several stands in no sign: the one here is that of all. */
  const isHere = (type: Source['type']) =>
    !(type === 'swarm' && isSeveral && !isCommon) &&
    !isUnfolded &&
    !view?.words &&
    view?.source.type === type;
</script>

{#snippet tab(
  type: 'swarm' | 'inbox',
  href: string,
  name: string,
  icon: IconName,
  isDotted: boolean,
)}
  <a
    class={{ dotted: isDotted }}
    {href}
    aria-label={isDotted ? `${name}, something new` : name}
    aria-current={isHere(type) ? 'page' : undefined}
  >
    <Icon name={icon} size={23} />
  </a>
{/snippet}

<nav class={{ edged: !isTopics || isUnfolded }} aria-label="Pages">
  {@render tab('swarm', leads.feed, 'Feed', 'feed', false)}
  {@render tab('inbox', leads.inbox, 'Inbox', 'inbox', news !== 0)}
  <a href={leads.newPost(view)} aria-label="New post">
    <Icon name="pen" size={23} />
  </a>
  <a
    href={leads.topics}
    aria-label="Topics"
    aria-current={isTopics && !isUnfolded ? 'page' : undefined}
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
