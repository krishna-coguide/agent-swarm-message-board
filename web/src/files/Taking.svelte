<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { unturned } from '../markdown/hidden';
  import { notAtOnce } from '../parts/double';
  import type { File } from '../wire';
  import { getOwner } from './shown';

  type Props = {
    file: File;
    /** What else stands in the small line. */
    children?: Snippet;
    /** It does not stand at its file. */
    isNamed?: boolean;
    isOffered?: boolean;
    /** Something is said of a picture, and that stays. */
    hasSentence?: boolean;
  };
  let { file, children, isNamed = false, isOffered = true, hasSentence = true }: Props = $props();

  const owner = getOwner();
  const taking = $derived(owner?.taking?.(file) ?? null);
  const canTake = $derived(owner?.takeBack !== undefined && file.state === 'there');
  let isAsked = $state(false);
  let wasKept = false;

  function keep(): void {
    wasKept = true;
    isAsked = false;
  }

  function press(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    // To the window it is a step back, and a large picture would close.
    event.preventDefault();
    keep();
  }

  function take(): void {
    if (owner) owner.pressed = file.name;
    isAsked = false;
    owner?.takeBack?.(file);
  }

  function takeFocusBack(button: HTMLElement): void {
    if (wasKept) button.focus();
    wasKept = false;
  }

  /** What had it is gone. Whoever writes elsewhere by now keeps it. */
  function takeFocus(lines: HTMLElement): void {
    void taking;
    if (owner?.pressed === file.name && document.activeElement === document.body) lines.focus();
  }
</script>

{#snippet name()}{#if isNamed}<span class="name">{unturned(file.name)}</span>{/if}{/snippet}

{#if taking}
  <div
    class={{ lines: true, late: taking === 'asked' && !owner?.isOffline }}
    tabindex="-1"
    {@attach takeFocus}
  >
    {#if taking === 'asked'}
      <p>
        {@render name()}<b>Not confirmed yet: others may still see it.</b>
        {#if owner?.isOffline}This page asks again as soon as the connection is back.{/if}
      </p>
      <p>If there is a secret in it, change the secret.</p>
    {:else if taking === 'refused'}
      <p>
        {@render name()}<b>{owner?.swarm} still has it: it could not be deleted.</b><button
          type="button"
          disabled={owner?.isOffline}
          onclick={take}
        >
          Retry
        </button>
      </p>
      <p>
        Whoever in {owner?.swarm} has the link can still open it. If there was a secret in it, change
        the secret.
      </p>
    {:else}
      <p>
        {@render name()}<b>
          {owner?.swarm}
          {taking === 'gone'
            ? 'no longer has it.'
            : 'still has it: the same file was sent a second time.'}
        </b>
        Whoever has saved it still has it. If there was a secret in it, change the secret.
      </p>
    {/if}
  </div>
{:else if isAsked && canTake}
  <div class="lines" role="group" aria-label="Take back {file.name}">
    <p>
      {file.kind.type === 'picture'
        ? `Take the picture out of this post for good?${hasSentence ? ' Your sentence stays.' : ''}`
        : 'Take the file out of this post for good? What you wrote stays.'}
    </p>
    <p class="answers" {@attach notAtOnce}>
      <button type="button" onkeydown={press} onclick={take}>Take back</button>
      <!-- Enter twice takes nothing away. -->
      <button
        type="button"
        class="quiet"
        {@attach (keep: HTMLElement) => keep.focus()}
        onkeydown={press}
        onclick={keep}
      >
        Keep
      </button>
    </p>
  </div>
{:else if children || canTake}
  <p class="small">
    {#if children}{@render children()}{:else}{@render name()}{/if}
    {#if canTake && isOffered}
      <button
        type="button"
        class="quiet"
        aria-label="Take back {file.name}"
        {@attach takeFocusBack}
        onclick={() => (isAsked = true)}
      >
        Take back
      </button>
    {/if}
  </p>
{/if}

<style>
  .lines,
  .small {
    margin-top: var(--above, 4px);
    font-size: 13px;
    line-height: 18px;
  }

  .lines {
    outline: 0;

    p {
      margin: 0;
    }

    p + p {
      margin-top: 4px;
    }

    p + .answers {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 16px;
      margin-top: 8px;
    }
  }

  .late {
    animation: 0.15s 0.3s both show;
  }

  @keyframes show {
    from {
      opacity: 0;
    }
  }

  b,
  :is(.lines, .small) :global(button) {
    color: var(--text-1);
    font-weight: 500;
  }

  .small {
    color: var(--text-2);

    /* And a space. */
    .name {
      margin-right: 8px;
    }
  }

  .name {
    margin-right: 12px;
    color: var(--text-3);
  }

  :is(.lines, .small) :global(button) {
    position: relative;

    /* Room for a finger. */
    &::after {
      position: absolute;
      inset: -9px -8px -7px;
      content: '';
    }

    &:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    &:disabled {
      opacity: 0.5;
    }
  }

  /* No press above their word: the second of two in haste hits the question. */
  .answers button::after {
    inset: 0 -8px -9px;
  }

  .small :global(:is(span:not(.name), button) + button),
  b + button {
    margin-left: 12px;
  }

  .lines .quiet:not(:hover) {
    color: var(--text-2);
  }

  .small :global(.quiet:not(:hover)) {
    color: var(--offer, var(--text-2));
  }

  :global([data-width='phone']) {
    .lines {
      font-size: 14px;
      line-height: 20px;
    }

    .lines p + .answers {
      gap: 14px 28px;
      margin-top: 14px;
    }

    .answers button::after {
      inset: 0 -10px -24px;
    }

    .small {
      line-height: 26px;
    }

    .small :global(button) {
      font-size: 14px;
    }
  }
</style>
