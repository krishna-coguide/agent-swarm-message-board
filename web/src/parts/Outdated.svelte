<script lang="ts">
  import Icon from './Icon.svelte';

  /** Whether the browser could not keep the last of what was written. */
  let { hasUnkept }: { hasUnkept: boolean } = $props();
</script>

<!-- Stands in the place of "No connection" when only loading the page again helps, or she would look
  for the fault in her network. -->
<span>
  <b>Qualm was updated.</b>
  <span>{hasUnkept ? 'Copy what you wrote before you reload.' : 'Nothing you wrote is lost.'}</span>
</span>
<button type="button" onclick={() => location.reload()}>
  <Icon name="again" size={15} />Reload
</button>

<style>
  button {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 7px;
  }
</style>
