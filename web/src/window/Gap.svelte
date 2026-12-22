<script lang="ts">
  import type { Gap } from '../board/board';
  import Icon from '../parts/Icon.svelte';

  type Props = {
    gap: Gap;
    where: 'earlier' | 'between' | 'later';
    /** The steps whose line runs past it, as in a comment. */
    lines: number[];
  };
  let { gap, where, lines }: Props = $props();

  // One press brings so many at most.
  const NEAREST = 20;

  const words = $derived.by(() => {
    if (where === 'later' && gap.reading === 'last') return 'Going to the newest';
    if (gap.reading) return `Getting ${Math.min(gap.count, NEAREST)} ${where}`;
    return null;
  });
</script>

<div class={{ between: where === 'between' }}>
  {#each lines as line (line)}<i style:--line={line}></i>{/each}
  {#if words}
    <span class="reading" role="status">{words}</span>
  {:else}
    <button type="button" onclick={() => (where === 'earlier' ? gap.readLast() : gap.readFirst())}>
      <span class={{ turned: where === 'earlier' }}><Icon name="unfold" size={15} /></span>
      {gap.count}
      {where}
    </button>
  {/if}
  <hr />
  {#if where === 'later' && !words}
    <button type="button" class="newest" onclick={() => gap.readLast()}>Go to the newest</button>
  {/if}
</div>

<style>
  div {
    --step-width: 46px;

    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    height: 20px;
    margin-bottom: 22px;
    color: var(--text-2);
    font-size: 13px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  button {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    margin: 0 -8px;
    padding: 0 9px 0 6px;
    border-radius: 7px;
    color: var(--text-1);
    font-weight: 550;

    &:hover {
      background: var(--on);
    }

    &:active {
      background: var(--press);
    }
  }

  .turned {
    transform: rotate(180deg);
  }

  .newest {
    padding: 0 8px;
    color: var(--text-2);
    font-weight: 500;
  }

  /* Said only if it takes a while, in the place of the number. */
  .reading {
    margin-left: 19px;
    color: var(--text-3);
    animation: 0s 0.5s both show;
  }

  @keyframes show {
    from {
      visibility: hidden;
    }
  }

  hr {
    flex: 1;
    border: 0;
    border-top: 1px solid var(--edge-strong);
  }

  .between {
    margin: -6px 0 14px;
    padding-left: 40px;

    button {
      margin: 0;
      padding: 0 8px 0 4px;
      color: var(--text-3);
      font-weight: 500;

      &:hover {
        color: var(--text-1);
      }
    }

    hr {
      visibility: hidden;
    }
  }

  i {
    position: absolute;
    top: -16px;
    bottom: -14px;
    left: calc(var(--line) * var(--step-width) + 15px);
    border-left: 1.5px solid var(--edge-strong);
  }

  :global([data-width='phone']) {
    button {
      height: 36px;
    }

    i {
      display: none;
    }
  }
</style>
