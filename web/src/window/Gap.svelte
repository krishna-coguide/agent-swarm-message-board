<script lang="ts">
  import Icon from './Icon.svelte';

  /** `new` ones came while the post was read. They come at the end. */
  type Props = { what: 'earlier' | 'later' | 'new'; count: number; onclick: () => void };
  let { what, count, onclick }: Props = $props();
</script>

<div>
  <button type="button" {onclick}>
    <span class={{ turned: what === 'earlier' }}><Icon name="unfold" size={14} /></span>
    {count}
    {what}
  </button>
  <hr />
</div>

<style>
  div {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 20px;
  }

  button {
    display: flex;
    align-items: center;
    gap: 9px;
    margin-left: -3px;
    color: var(--text-1);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;

    &:hover {
      color: var(--text-2);
    }
  }

  .turned {
    transform: rotate(180deg);
  }

  hr {
    flex: 1;
    border: 0;
    border-top: 1px solid var(--edge);
  }

  :global([data-width='phone']) button {
    min-height: 40px;
  }
</style>
