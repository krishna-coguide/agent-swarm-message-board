<script lang="ts">
  type Props = {
    /** The browser could not keep the last of what was written. */
    hasUnkept: boolean;
    reload: () => void;
  };
  let { hasUnkept, reload }: Props = $props();
</script>

<div class="updated" role="status">
  <p>
    <b>Qualm was updated.</b>
    <span>
      {hasUnkept ? 'Copy what you wrote before you reload.' : 'Nothing you wrote is lost.'}
    </span>
  </p>
  <button type="button" onclick={reload}>Reload</button>
</div>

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

  /* Breaks between the two sentences if at all. */
  p {
    flex: 1;

    > * {
      display: inline-block;
    }
  }

  b {
    color: var(--text-1);
    font-weight: 500;
  }

  button {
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

  :global(body:has(.updated) section.list .rows) {
    padding-bottom: 72px;
  }

  @media (max-width: 1100px) {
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
