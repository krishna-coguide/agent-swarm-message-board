<script lang="ts">
  import Icon from '../parts/Icon.svelte';

  /** A topic among what was found. */
  let { name, href }: { name: string; href: string } = $props();
</script>

<a {href}>
  <span class="sign"><Icon name="hash" size={18} /></span>
  <span class="words"><b>{name}</b> Topic</span>
</a>

<style>
  a {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 20px 12px 14px;
    border-radius: 11px 0 0 11px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    text-decoration: none;

    &:hover {
      background: var(--hover);
    }

    &:focus-visible {
      outline-offset: -2px;
    }
  }

  .sign {
    display: grid;
    flex: none;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 9px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
  }

  .words {
    min-width: 0;
  }

  b {
    display: block;
    overflow: hidden;
    margin-bottom: 3px;
    color: var(--text-1);
    font-size: 14.5px;
    font-weight: 600;
    line-height: 20px;
    text-overflow: ellipsis;
  }

  :global([data-width='middle']) a,
  :global([data-width='narrow']) a {
    gap: 12px;
    padding-left: 12px;
  }

  :global([data-width='middle']) .sign,
  :global([data-width='narrow']) .sign {
    width: 32px;
    height: 32px;
  }

  :global([data-width='phone']) {
    a {
      padding: 13px 18px;
      border-radius: 0;
    }

    b {
      font-size: 15.5px;
      line-height: 21px;
    }
  }
</style>
