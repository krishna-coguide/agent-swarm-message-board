<script lang="ts">
  type Props = {
    /** The browser could not keep the last of what was written. */
    hasUnkept: boolean;
    reload: () => void;
  };
  let { hasUnkept, reload }: Props = $props();
</script>

<p role="status">
  Qualm was updated.
  {hasUnkept ? 'Copy what you wrote before you reload.' : 'Nothing you wrote is lost.'}
  <button type="button" onclick={reload}>Reload</button>
</p>

<style>
  p {
    position: fixed;
    top: 6px;
    right: 14px;
    z-index: 4;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 3px 3px 3px 14px;
    border-radius: 12px;
    background: var(--field);
    box-shadow:
      0 0 0 1px var(--edge-strong),
      0 10px 30px #0004;
    color: var(--text-1);
    font-weight: 500;
    white-space: nowrap;
  }

  button {
    height: 30px;
    padding: 0 12px;
    border-radius: 8px;
    background: var(--on);
    font-weight: 600;

    &:hover {
      background: var(--edge-strong);
    }
  }
</style>
