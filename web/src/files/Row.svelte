<script lang="ts">
  import Icon from '../parts/Icon.svelte';
  import { sizeOf } from './shown';

  let { name, size, address }: { name: string; size: number; address: string } = $props();

  // What it is is said by its ending, so a long name is cut off before it.
  const ending = $derived(/\.[^.]{1,9}$/.exec(name)?.[0] ?? '');
</script>

<div class="row">
  <Icon name="leaf" />
  <b title={name}><span>{name.slice(0, name.length - ending.length)}</span>{ending}</b>
  <span class="size">{sizeOf(size)}</span>
  <!-- What it is nobody knows but its name says, so the page never opens it. -->
  <a href={address} download={name} aria-label="Save {name}"><Icon name="save" size={17} /></a>
</div>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: 400px;
    height: 40px;
    padding: 0 6px 0 12px;
    border-radius: 9px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-3);
    font-size: 14px;
  }

  b {
    display: flex;
    min-width: 0;
    color: var(--text-1);
    font-weight: 500;
    white-space: pre;

    span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .size {
    flex: none;
  }

  .row a {
    display: grid;
    flex: none;
    place-items: center;
    width: 28px;
    height: 28px;
    margin-left: auto;
    border-radius: 7px;
    color: var(--text-2);

    &:hover {
      background: var(--hover);
      color: var(--text-1);
    }
  }

  :global([data-width='phone']) .row {
    max-width: none;
    height: 48px;

    a {
      width: 40px;
      height: 40px;
    }
  }
</style>
