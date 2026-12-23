<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Unkept } from './board/board';
  import Outdated from './parts/Outdated.svelte';

  let { unkept }: { unkept: Unkept } = $props();

  /** The list leaves room for it. Asked with `:has` instead, Chromium works out the style of the whole
   * page anew for every comment that is drawn. */
  function marksPage(): () => void {
    document.body.dataset.updated = '';
    return () => {
      delete document.body.dataset.updated;
    };
  }
</script>

<div class="updated" {@attach marksPage}><Outdated {unkept} isApart /></div>

<style>
  .updated {
    position: fixed;
    top: 6px;
    right: 14px;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 12px 18px 12px 24px;
    border-radius: 12px;
    background: var(--list);
    box-shadow: 0 0 0 1px var(--edge-strong);
    color: var(--text-2);
    font-size: 13px;
    line-height: 18px;
  }

  .updated > :global(span) {
    flex: 1;
  }

  /* Breaks between the two sentences if at all. */
  .updated > :global(span > *) {
    display: inline-block;
  }

  .updated :global(b) {
    color: var(--text-1);
    font-weight: 500;
  }

  .updated :global(button) {
    height: 32px;
    padding: 0 13px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-size: 14px;
    font-weight: 500;

    &:hover {
      background: var(--hover);
    }
  }

  /* Where there is a list it stands at its foot, and never over what is read or written. The
    numbers are those of the columns in Frame and Columns. */
  :global(body:has(section.list)) .updated {
    inset: auto auto 8px 252px;
    width: 479px;
    height: 60px;
    border-radius: 0 0 0 12px;
    box-shadow: inset 0 1px var(--edge);
  }

  :global(body[data-updated] section.list .rows) {
    padding-bottom: 72px;
  }

  @media (max-width: 1279px) {
    :global(body:has(section.list)) .updated {
      left: 76px;
      width: 343px;
      padding: 12px 14px 12px 20px;
    }
  }

  @media (max-width: 900px) {
    :global(body:has(section.list)) .updated {
      width: 291px;
    }
  }

  /* Above the bar. An open post covers it. */
  @media (max-width: 760px) {
    :global(body:has(section.list)) .updated {
      inset: auto 0 62px;
      width: auto;
      height: 68px;
      padding: 12px 18px;
      border-radius: 0;
    }
  }
</style>
