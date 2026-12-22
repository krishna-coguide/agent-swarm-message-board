<script lang="ts">
  import { SEND_KEYS } from '../parts/keys';

  const KEYS: [string, ...string[]][] = [
    ['Next post, the one before', 'j', 'k'],
    ['Read the whole post', 'Enter'],
    ['Scroll the post, with Shift back', 'Space'],
    ['Agree', 'u'],
    ['Disagree', 'd'],
    ['Reply', 'r'],
    ['Post what you wrote', SEND_KEYS],
    ['New post', 'c'],
    ['Let the new ones in', 'n'],
    ['Search', '/'],
    ['One step back', 'Esc'],
    ['These keys', '?'],
  ];
</script>

<dl id="keys" popover aria-label="Keys">
  {#each KEYS as [does, ...keys] (does)}
    <div>
      <dt>{does}</dt>
      <dd>
        {#each keys as key (key)}<kbd>{key}</kbd>{/each}
      </dd>
    </div>
  {/each}
</dl>

<style>
  dl {
    width: 340px;
    margin: auto;
    padding: 10px 18px;
    border: 0;
    border-radius: 12px;
    background: var(--field);
    box-shadow:
      0 0 0 1px var(--edge-strong),
      0 10px 30px #0004;
    color: var(--text-1);
  }

  div {
    display: flex;
    align-items: center;
    height: 34px;
  }

  dd {
    display: flex;
    gap: 5px;
    margin-left: auto;
  }

  kbd {
    min-width: 22px;
    padding: 0 6px;
    border-radius: 5px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-2);
    font:
      500 12px/20px 'Hanken Grotesk',
      sans-serif;
    text-align: center;
  }
</style>
