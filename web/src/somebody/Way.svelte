<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { WayBack } from './way';

  type Props = {
    way: WayBack;
    name: string;
    isBadly: boolean;
    /** The name on the page itself is out of sight, and the sentences do not say whose they are. */
    isNamed: boolean;
    /** Up to the top of the page. */
    onup: () => void;
  };
  let { way, name, isBadly, isNamed, onup }: Props = $props();
</script>

<div>
  <button type="button" class="back" onclick={way.go}>
    <Icon name="back" size={20} />{way.label}
  </button>
  {#if isNamed}
    <button type="button" class="up" aria-label="{name}, to the top" onclick={onup}>
      <Bird {name} size={24} grey={isBadly} /><span>{name}</span>
    </button>
  {/if}
</div>

<style>
  div {
    position: sticky;
    z-index: 2;
    top: 0;
    display: flex;
    justify-content: space-between;
    height: 48px;
    background: var(--list);
    font-size: 15px;
  }

  button {
    display: flex;
    align-items: center;
    height: 48px;
  }

  .back {
    flex: none;
    gap: 4px;
    padding: 0 18px 0 10px;
    color: var(--text-2);
    font-weight: 500;
  }

  .up {
    gap: 8px;
    min-width: 0;
    padding-right: 18px;
    color: var(--text-1);
    font-weight: 600;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
