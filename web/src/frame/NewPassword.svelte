<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { NoneMade, Renewing } from '../door/renewal';
  import Icon from '../parts/Icon.svelte';
  import { isMarked } from '../remembered';
  import Question from './Question.svelte';

  type Props = {
    me: string;
    swarm: string;
    /** This browser remembers more than one swarm, and each has its own password. */
    isSeveral: boolean;
    renewing: Renewing;
    /** How large its sign is in the rows around it. */
    sign?: number;
  };
  let { me, swarm, isSeveral, renewing, sign = 16 }: Props = $props();

  let stage = $state<'row' | 'asked' | 'waiting' | NoneMade>('row');
  let hasUntried = $state(false);
  let row = $state<HTMLButtonElement>();

  function ask(): void {
    hasUntried = isMarked({ swarm, name: me }, 'untried');
    stage = 'asked';
  }

  async function leave(): Promise<void> {
    renewing.drop();
    stage = 'row';
    await tick();
    row?.focus();
  }

  async function make(): Promise<void> {
    stage = 'waiting';
    const answer = await renewing.ask();
    // Otherwise the door stands here now, or she has said Not now.
    if (answer && stage === 'waiting') stage = answer;
  }

  function press(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    // Only the question goes, and not what it stands in.
    event.preventDefault();
    event.stopPropagation();
    void leave();
  }

  onMount(() => () => renewing.drop());
</script>

{#if stage === 'row'}
  <button bind:this={row} onclick={ask}><Icon name="lock" size={sign} />New password</button>
{:else}
  <hr />
  <Question name="New password">
    <p>
      Your password{isSeveral ? ` for ${swarm}` : ''} works until you use the new one.
    </p>
    {#if stage === 'no answer' || stage === 'no line'}
      <p class="quiet">
        No answer yet.
        {hasUntried && stage === 'no answer'
          ? 'If you made one before and never used it, it may have ended.'
          : 'Your password still works.'}
      </p>
    {:else if stage === 'failed'}
      <p class="quiet">Something went wrong here. Your password still works.</p>
    {:else if hasUntried}
      <p class="quiet">If you made one before and never used it, it stops working.</p>
    {/if}
    {#snippet answers()}
      <button
        onclick={leave}
        onkeydown={press}
        {@attach (button) => button.focus({ preventScroll: true })}
      >
        Not now
      </button>
      <button disabled={stage === 'waiting'} onclick={make} onkeydown={press}>
        {stage === 'asked' || stage === 'waiting' ? 'Make a new one' : 'Retry'}
      </button>
    {/snippet}
  </Question>
  <!-- What stands below it is not to be taken for one of its answers, so it has to be in sight. -->
  <hr {@attach (line) => line.nextElementSibling?.scrollIntoView({ block: 'nearest' })} />
{/if}

<style>
  .quiet {
    color: var(--text-3);
  }

  hr {
    height: 1px;
    margin: 5px 10px;
    border: 0;
    background: var(--edge-strong);
  }

  :global([data-width='phone']) hr {
    margin: 10px 0 0;
    background: var(--edge);
  }

  :global([data-width='phone']) hr:last-of-type {
    margin: 8px 0;
  }
</style>
