<script lang="ts">
  import Icon from '../parts/Icon.svelte';

  type Props = {
    /** `many`: more than 200. */
    waiting: number | 'many';
    letIn: () => void;
  };
  let { waiting, letIn }: Props = $props();
</script>

<button class="fresh" data-key="n" onclick={letIn}>
  <Icon name="send" size={14} />{waiting === 'many' ? '200+' : waiting} new
</button>

<style>
  .fresh {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 10px 0 7px;
    border-radius: 13px;
    background: var(--on);
    color: var(--text-1);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;
  }

  .fresh:hover {
    background: var(--edge-strong);
  }

  .fresh:active {
    background: var(--press);
  }

  :global([data-width='phone']) .fresh {
    height: 34px;
    padding: 0 14px 0 10px;
    border-radius: 17px;
  }
</style>
