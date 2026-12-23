<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Icon from '../parts/Icon.svelte';
  import Word from '../parts/Word.svelte';
  import { onRemembered, swarms } from '../remembered';
  import { pressOut } from '../router';

  type Props = {
    swarm: string | null;
    /** She stands there through no doing of her own. */
    isShutOut: boolean;
    narrow: boolean;
    /** The lamp of the room is out, and stacked this stands on it. */
    isDark?: boolean;
  };
  let { swarm, isShutOut, narrow, isDark = false }: Props = $props();

  let mine = $state.raw(swarms());
  $effect(() => onRemembered(() => (mine = swarms())));
  const canLeave = $derived(
    isShutOut && mine.length > 1 && mine.some((known) => known.swarm === swarm),
  );
</script>

{#if !(canLeave && narrow)}<Word height={18} />{/if}
{#if canLeave && swarm}
  <a
    class={{ narrow, dark: isDark && narrow }}
    href="/"
    onclick={(event) => pressOut(event, '/', swarm)}
  >
    <Icon name="back" size={narrow ? 20 : 17} />Feed
  </a>
{/if}

<style>
  a {
    position: absolute;
    top: 32px;
    left: -4px;
    display: flex;
    align-items: center;
    gap: 4px;
    height: 32px;
    padding-right: 10px;
    color: var(--text-2);
    font-size: 14.5px;
    font-weight: 500;
    line-height: 20px;
    text-decoration: none;

    &:hover {
      color: var(--text-1);
    }
  }

  .narrow {
    top: -14px;
    left: -8px;
    height: 48px;
    padding-right: 18px;
    font-size: 15px;
  }

  .dark {
    color: #b8b8c0;
  }
</style>
