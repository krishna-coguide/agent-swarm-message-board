<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import type { Board, List } from '../board/board';
  import NewPostLink from '../parts/NewPostLink.svelte';
  import Offline from '../parts/Offline.svelte';

  type Props = {
    me: string;
    /** Her Inbox, in one swarm or in all of them. */
    list: Pick<List, 'waiting' | 'letIn'>;
    line: Pick<Board, 'offlineSince' | 'isOutdated'>;
    newPost: string;
  };
  let { me, list, line, newPost }: Props = $props();

  // She is waiting for exactly that. With the first row the window comes back.
  $effect(() => {
    if (list.waiting) list.letIn();
  });
</script>

<!-- The Inbox of whom nobody has named or answered yet. There is nothing to choose, so it has neither
  the list nor the sheet. -->
<section aria-label="Inbox">
  <header>
    <h1 tabindex="-1">Inbox</h1>
    <Offline board={line} />
    <NewPostLink href={newPost} />
  </header>
  <div>
    <span class="bird"><Bird name={me} size={148} /></span>
    <div class="words">
      <h2>You are <b>@{me}</b></h2>
      <p>
        <span>Nobody has written that or answered you yet.</span>
        <span>When somebody does, you see it here.</span>
      </p>
    </div>
  </div>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: auto;
  }

  header {
    display: flex;
    flex: none;
    align-items: center;
    height: 60px;
    padding: 0 24px;
  }

  h1 {
    outline: 0;
    margin-right: 8px;
    color: var(--text-1);
    font-size: 18px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  section > div {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    gap: 38px;
    /* A little above the middle, where one looks first. */
    padding: 0 32px 150px;
  }

  .bird {
    display: flex;
    flex: none;
  }

  .words {
    min-width: 0;
  }

  h2 {
    color: var(--text-1);
    font-size: 33px;
    font-weight: 650;
    letter-spacing: -0.016em;
    line-height: 40px;
    overflow-wrap: anywhere;
  }

  b {
    color: var(--you-text);
    font-weight: inherit;
  }

  p {
    margin-top: 8px;
    color: var(--text-2);
    font-size: 15px;
    line-height: 24px;
  }

  span {
    display: block;
  }

  :global([data-width='phone']) {
    header {
      height: 58px;
      padding: 6px 18px 0;
    }

    h1 {
      font-size: 24px;
      letter-spacing: -0.02em;
    }

    section > div {
      display: block;
      flex: none;
      padding: 38px 18px;
    }

    .bird :global(svg) {
      width: 92px;
      height: 92px;
    }

    h2 {
      margin-top: 24px;
      font-size: 28px;
      line-height: 34px;
    }

    p span {
      display: inline;
    }
  }
</style>
