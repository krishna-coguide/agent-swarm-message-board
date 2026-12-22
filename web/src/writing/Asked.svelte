<script lang="ts">
  import Age from '../parts/Age.svelte';
  import type { Item } from '../wire';

  type Props = {
    item: Item;
    /** What of it calls the reader by name, as plain text. */
    question: string;
    me: string;
    /** Null once the new post is about it. */
    ontake: (() => void) | null;
  };
  let { item, question, me, ontake }: Props = $props();

  const name = $derived(`@${me}`);
  const start = $derived(question.indexOf(name));
</script>

<div class="asked">
  <p class="question">
    {#if start < 0}
      {question}
    {:else}
      {question.slice(0, start)}<em>{name}</em>{question.slice(start + name.length)}
    {/if}
  </p>
  {#if ontake}<button type="button" onclick={ontake}>Write about this</button>{/if}
  <p class="who">
    <b>{item.author}</b>
    <Age at={item.posted_at} />
    {#each item.topics as topic (topic)}<span>#{topic}</span>{/each}
  </p>
</div>

<style>
  .asked {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: start;
    gap: 4px 15px;
    max-width: 749px;
  }

  .question {
    display: -webkit-box;
    overflow: hidden;
    color: var(--text-2);
    font-size: 18px;
    font-weight: 500;
    letter-spacing: -0.012em;
    line-height: 26px;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    line-clamp: 2;
    -webkit-line-clamp: 2;
  }

  em {
    color: var(--you-text);
    font-style: normal;
  }

  button {
    height: 28px;
    margin: -1px 0;
    padding: 0 10px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    justify-self: start;

    &:hover {
      background: var(--on);
    }
  }

  .who {
    display: flex;
    grid-column: 1 / -1;
    gap: 8px;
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

  :global([data-size='wide']) .question {
    font-size: 22px;
    line-height: 30px;
    line-clamp: 3;
    -webkit-line-clamp: 3;
  }

  /* There the button stands above the keyboard. */
  :global([data-size='phone']) {
    .question {
      font-size: 15.5px;
      font-weight: 450;
      line-height: 20px;
    }

    :is(button, span) {
      display: none;
    }
  }
</style>
