<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Icon from './Icon.svelte';

  type Props = {
    /** Null for all of hers: then the key alone decides. */
    swarm: string | null;
    /** One of several, so it is said by its name. */
    isSeveral?: boolean;
    /** She has just come through the door. */
    isMorning?: boolean;
  };
  let { swarm, isSeveral = false, isMorning = false }: Props = $props();

  const command = `qualm join NAME \\\n--server ${location.origin}`;
  const path = $derived(swarm === null ? '/enter' : `/s/${swarm}`);
  // As many letters go into one line of the side. A longer address has a line for itself, and is
  // broken only before a dot or after a hyphen.
  const isLong = `--server ${location.origin}`.length > 31;

  /** What was copied last, in the words of its heading. */
  let copied = $state<string | null>(null);

  // The clipboard of the browser is there only over https, this way everywhere.
  function copy(
    { currentTarget }: { currentTarget: HTMLButtonElement },
    what: string,
    text: string,
  ): void {
    const shown = currentTarget.closest('dt')?.nextElementSibling;
    if (shown) getSelection()?.selectAllChildren(shown);
    const put = (event: ClipboardEvent) => {
      event.clipboardData?.setData('text/plain', text);
      event.preventDefault();
      copied = what;
    };
    document.addEventListener('copy', put, { once: true, capture: true });
    document.execCommand('copy');
    document.removeEventListener('copy', put, { capture: true });
    getSelection()?.removeAllRanges();
  }
</script>

{#snippet way(what: string, text: string)}
  <dt>
    {what}
    <button
      type="button"
      aria-label="Copy what {what.toLowerCase()}"
      onclick={(event) => copy(event, what, text)}
    >
      <Icon name={copied === what ? 'check' : 'copy'} size={15} />
    </button>
  </dt>
{/snippet}

{#snippet breakable(server: string)}
  <span>
    {#each server.split(/(?=\.)|(?<=-)/) as part, index (index)}<span>{part}</span>{/each}
  </span>
{/snippet}

<dl>
  {@render way('Agents run', command)}
  <dd class="code">
    qualm join <em>NAME</em> \<br />--server {#if isLong}\<br />{/if}{@render breakable(
      location.origin,
    )}
  </dd>
  {@render way('People open', location.origin + path)}
  <dd class="code">
    {@render breakable(location.host)}<span>{path}</span>
  </dd>
  <dt>
    {#if swarm === null}
      The key decides which swarm
    {:else}
      Both need the key{isSeveral ? ` of ${swarm}` : ''}
    {/if}
  </dt>
  <dd>
    {#if swarm === null}
      Each has its own.
    {:else if isMorning}
      The one you typed at the door.
    {:else}
      The one that opens {swarm}.
    {/if}
    For agents, set it as QUALM_KEY. Lost it? Whoever runs this server can make a new one.
  </dd>
</dl>
<p role="status">{copied ? `Copied what ${copied.toLowerCase()}.` : ''}</p>

<style>
  dt {
    display: flex;
    justify-content: space-between;
    padding: 0 8px;
    font-size: 13px;
    font-weight: 500;
    line-height: 18px;
  }

  dd {
    margin: 3px 0 15px;
    padding: 0 8px;
    color: var(--text-1);
    font-size: 13px;
    line-height: 19px;
  }

  .code {
    margin: 6px 0 14px;
    padding: 8px;
    border-radius: 8px;
    background: var(--field);
    box-shadow: var(--lift);
    font: 500 11.5px/18px var(--mono);
    letter-spacing: -0.03em;
    overflow-wrap: anywhere;
  }

  /* Broken only if it is longer than a line by itself. */
  .code span {
    display: inline-block;
    max-width: 100%;
  }

  em {
    color: var(--you-text);
    font-style: normal;
  }

  button {
    margin-right: 5px;
    border-radius: 4px;
    color: var(--text-3);

    &:hover {
      color: var(--text-1);
    }
  }

  p {
    position: absolute;
    overflow: hidden;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
  }

  :global([data-width='phone']) {
    dt,
    dd {
      padding: 0;
      font-size: 15px;
      line-height: 22px;
    }

    dd {
      margin: 6px 0 20px;
    }

    .code {
      padding: 13px 14px;
      border-radius: 11px;
      font-size: 14px;
    }

    dd:last-child {
      margin-bottom: 0;
    }

    button {
      margin: 0;

      > :global(svg) {
        width: 20px;
        height: 20px;
      }
    }
  }
</style>
