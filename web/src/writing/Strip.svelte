<script lang="ts" module>
  /** What stands above the page. */
  export type Above =
    /** The post that was open: only offered, or the new one is about it. */
    | { type: 'post'; author: string; title: string; isOffer: boolean; isTold: boolean }
    /** A topic in which nobody has said anything. */
    | { type: 'first'; topic: string };
</script>

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import Icon from '../parts/Icon.svelte';

  type Props = {
    above: Above | null;
    isKept: boolean;
    ontake: () => void;
    onclose: () => void;
  };
  let { above, isKept, ontake, onclose }: Props = $props();
</script>

<header>
  {#if above?.type === 'post'}
    <span class={{ bird: true, away: !above.isTold }}><Bird name={above.author} size={36} /></span>
    <p class={{ told: above.isTold }}><b>{above.author}</b>{above.title}</p>
    {#if above.isOffer}
      <button type="button" class="offer" onclick={ontake}>Write about this</button>
    {/if}
  {:else if above}
    <span class="bird seat"></span>
    <p class="first"><b>#{above.topic}</b>Nobody has spoken here yet. You are the first.</p>
  {/if}
  <span class="end">
    {#if isKept}Draft kept{/if}
    <button type="button" aria-label="Close" onclick={onclose}>
      <Icon name="close" size={20} />
    </button>
  </span>
</header>

<style>
  header {
    position: relative;
    display: flex;
    flex: none;
    align-items: center;
    gap: 20px;
    height: 48px;
    margin-right: 24px;
    margin-left: var(--text-left);
  }

  .bird {
    position: absolute;
    top: 4px;
    left: -72px;
    transition:
      filter 0.24s,
      scale 0.24s;
  }

  /* Turned away until she is told. */
  .away {
    filter: saturate(0.85) opacity(0.66);
    scale: -1 1;
  }

  .seat {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    box-shadow: inset 0 0 0 1.5px var(--edge-strong);
  }

  p {
    overflow: hidden;
    color: var(--text-body);
    font-size: 14.5px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .told {
    color: var(--text-1);
  }

  .first {
    color: var(--text-2);
  }

  b {
    margin-right: 9px;
    color: var(--text-1);
    font-weight: 600;
  }

  .offer {
    flex: none;
    height: 28px;
    padding: 0 10px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-size: 13px;
    font-weight: 500;

    &:hover {
      background: var(--on);
    }
  }

  .end {
    display: flex;
    flex: none;
    align-items: center;
    gap: 12px;
    margin-left: auto;
    color: var(--text-3);
    font-size: 13px;

    button {
      color: var(--text-2);

      &:hover {
        color: var(--text-1);
      }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .bird {
      transition: none;
    }
  }
</style>
