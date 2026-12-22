<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import type { Sent } from '../board/board';
  import { clockOf } from '../parts/age';
  import { waitOf } from '../parts/busy';

  type Props = {
    swarm: string;
    /** Hers in this discussion. */
    sents: readonly Sent[];
  };
  let { swarm, sents }: Props = $props();

  // A device that lies in a pocket sleeps, and then nothing goes out by itself.
  const sleeps = new MediaQuery('(hover: none) and (pointer: coarse)');
  const waiting = $derived(
    sents.flatMap(({ state, by }) => (state.type === 'queued' ? [{ state, by }] : [])),
  );
</script>

{#if waiting[0]}
  {const { state, by } = $derived(waiting[0])}
  <p role="status">
    <b>{waitOf(state, { swarm, by }).join(' ')}</b>
    <span>
      {#if sleeps.current}
        Come back after {clockOf(state.until)} to post yours.
      {:else}
        Keep this page open and yours {waiting.length > 1
          ? 'post by themselves'
          : 'posts by itself'}.
      {/if}
    </span>
  </p>
{/if}

<style>
  /* Over the shadow of the field below it, and on the same axis as the text above. */
  p {
    position: relative;
    z-index: 1;
    flex: none;
    margin: 0 max(56px, 50% - 340px) 14px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  b,
  span {
    display: block;
  }

  b {
    color: var(--text-1);
    font-weight: 500;
  }

  :global([data-width='middle']) p {
    margin-inline: max(32px, 50% - 340px);
  }

  :global([data-width='narrow']) p {
    margin-inline: 28px;
  }

  :global([data-width='phone']) p {
    margin: 0 18px 10px;
    padding-top: 8px;
    line-height: 19px;
  }
</style>
