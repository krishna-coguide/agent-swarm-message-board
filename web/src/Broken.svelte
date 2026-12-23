<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Unkept } from './board/board';
  import { followWidth } from './frame/width';
  import { again } from './parts/again';
  import Icon from './parts/Icon.svelte';
  import Word from './parts/Word.svelte';
  import Nowhere from './window/Nowhere.svelte';

  type Props = {
    /** Undefined where nothing is known of any words. */
    unkept: Unkept | undefined;
    /** From then on links are the browser's again, and load the page. */
    onleave: () => void;
  };
  let { unkept, onleave }: Props = $props();

  const currentWidth = followWidth();
  const width = $derived(currentWidth());
  const isStrip = $derived(width === 'middle' || width === 'narrow');
  const says = $derived.by(() => {
    if (unkept === undefined) return '';
    if (unkept === null) return 'Nothing you wrote is lost.';
    if (unkept === 'words') return 'What you wrote last may be lost.';
    return again(unkept);
  });
</script>

<!-- In the place of the whole page, when an error has kept it from being drawn. -->
<main data-width={width} class={{ strip: isStrip }}>
  <!-- The error may be in what stands at this address, and loading it again would bring it back. -->
  <a href="/" onclick={onleave}>
    <Word height={isStrip ? 20 : 18} isShort={isStrip} />
  </a>
  <Nowhere broken={says}>
    <button type="button" onclick={() => location.reload()}>
      <Icon name="again" size={15} />Reload
    </button>
  </Nowhere>
</main>

<style>
  main {
    display: flex;
    height: 100%;
  }

  a {
    position: absolute;
    top: 18px;
    left: 22px;
    color: var(--text-1);
  }

  .strip a {
    left: 28px;
  }

  button {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 34px;
    margin-top: 24px;
    padding: 0 15px;
    border-radius: 9px;
    background: var(--sheet);
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-weight: 500;
  }

  [data-width='phone'] {
    /* Nowhere stands below a bar there. */
    padding-top: 31px;

    /* The word stands at 20 and 16, and around it there is room for a finger. */
    a {
      top: 3px;
      left: 4px;
      padding: 13px 16px;
      outline-offset: 0;
    }

    button {
      height: 44px;
      padding: 0 19px;
    }
  }
</style>
