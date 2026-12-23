<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Age from '../parts/Age.svelte';
  import type { Item } from '../wire';

  type Props = {
    item: Item;
    /** What of it calls the reader by name, as plain text. */
    question: string;
    me: string;
    /** Null once the new post is about it. */
    offer: { take: () => void; leave: () => void } | null;
  };
  let { item, question, me, offer }: Props = $props();

  const name = $derived(`@${me}`);
  const start = $derived(question.indexOf(name));
</script>

<div class="asked" data-part="leaves">
  <p class="question">
    <bdi>
      {#if start < 0}
        {question}
      {:else}
        {question.slice(0, start)}<em>{name}</em>{question.slice(start + name.length)}
      {/if}
    </bdi>
  </p>
  <p class="who">
    <b>{item.author}</b>
    <Age at={item.posted_at} />
    {#each item.topics as topic (topic)}<span>#{topic}</span>{/each}
  </p>
  {#if offer}
    <div class="offer">
      <button type="button" onclick={offer.leave}>Something else</button>
      <button type="button" class="take" onclick={offer.take}>Write about this</button>
    </div>
  {/if}
</div>

<style>
  .asked {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 10px 16px;
  }

  .question {
    display: -webkit-box;
    grid-column: 1 / -1;
    overflow: hidden;
    color: var(--text-2);
    font-size: 22px;
    font-weight: 500;
    letter-spacing: -0.012em;
    line-height: 30px;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    line-clamp: 3;
    -webkit-line-clamp: 3;
  }

  em {
    color: var(--you-text);
    font-style: normal;
  }

  /* What has no room goes to a second row, and that is not shown. So no topic is cut. */
  .who {
    display: flex;
    flex-wrap: wrap;
    gap: 0 8px;
    height: 18px;
    overflow: hidden;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    white-space: nowrap;
  }

  b {
    color: var(--text-2);
    font-weight: 500;
  }

  .offer {
    display: flex;
    gap: 22px;
    margin: -7px 0;
    color: var(--text-3);
    font-weight: 500;
    white-space: nowrap;
  }

  button:hover {
    color: var(--text-1);
  }

  .take {
    height: 32px;
    padding: 0 13px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);

    &:hover {
      background: var(--on);
    }
  }

  /* There the button stands above the keyboard. */
  :global([data-size='phone']) {
    .asked {
      gap: 3px;
    }

    .question {
      font-size: 15.5px;
      font-weight: 450;
      line-height: 20px;
      line-clamp: 2;
      -webkit-line-clamp: 2;
    }

    :is(.offer, .who span) {
      display: none;
    }
  }
</style>
