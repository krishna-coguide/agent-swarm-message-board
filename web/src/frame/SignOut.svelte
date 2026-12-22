<script lang="ts">
  import { tick } from 'svelte';
  import type { Stake } from '../board/stake';
  import Icon from '../parts/Icon.svelte';
  import { allOf, type SigningOut } from '../signOut';

  /** `hasSign`: as the rows around it. */
  type Props = { me: string; signOut: SigningOut; hasSign?: boolean };
  let { me, signOut, hasSign = false }: Props = $props();

  const CLEARED: Record<Stake, string | null> = {
    nothing: null,
    begun: 'Signing out clears what you have not posted.',
    unconfirmed: 'Signing out clears words that may not have arrived.',
  };
  const inWords = new Intl.ListFormat('en-GB');

  let stage = $state<'row' | 'asked' | 'dropped'>('row');
  /** Null if nothing would be lost. */
  let cleared = $state<string | null>(null);
  let isLeaving = false;
  let row = $state<HTMLButtonElement>();

  const all = $derived(signOut.swarms.length > 1 ? allOf(signOut.swarms.length) : null);
  const which = $derived(all ?? signOut.swarms[0]);
  /** Once some are gone, whatever is left is said by its name. */
  const isNamed = $derived(signOut.isSeveral || stage === 'dropped');

  function ask(): void {
    cleared = CLEARED[signOut.stake()];
    stage = 'asked';
  }

  async function stay(): Promise<void> {
    stage = 'row';
    await tick();
    row?.focus();
  }

  function press(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    // Only the question goes, and not what it stands in.
    event.preventDefault();
    event.stopPropagation();
    void stay();
  }

  /** One after the other: whatever the server has not answered stays, and is named. */
  async function leave(): Promise<void> {
    if (isLeaving) return;
    isLeaving = true;
    for (const swarm of [...signOut.swarms])
      if (!(await signOut.out(swarm))) {
        stage = 'dropped';
        break;
      }
    isLeaving = false;
  }
</script>

{#if stage === 'row'}
  <button bind:this={row} onclick={ask}>
    {#if hasSign}<Icon name="out" />{/if}
    Sign out{isNamed ? ` of ${which}` : ''}
  </button>
{:else}
  <div
    class="question"
    role="group"
    aria-label="Sign out"
    {@attach (question) => question.scrollIntoView({ block: 'nearest' })}
  >
    <div role="alert">
      {#if stage === 'dropped'}
        <p>You are still in {inWords.format(signOut.swarms)}. The connection dropped.</p>
      {:else}
        <p>
          {#if all}
            You need {all} passwords to return.
          {:else}
            You need your password to return{isNamed ? ` to ${which}` : ''} as {me}.
          {/if}
        </p>
        {#if cleared}<p>{cleared}</p>{/if}
      {/if}
    </div>
    <div class="answers">
      {#if stage === 'dropped'}
        <button onclick={leave} {@attach (button) => button.focus({ preventScroll: true })}>
          Sign out of {which}
        </button>
      {:else}
        <button
          onclick={stay}
          onkeydown={press}
          {@attach (button) => button.focus({ preventScroll: true })}
        >
          Stay
        </button>
        <button onclick={leave} onkeydown={press}>Sign out</button>
      {/if}
    </div>
  </div>
{/if}

<style>
  .question {
    padding: 7px 10px 0;
    font-size: 13px;
    line-height: 18px;
  }

  p {
    text-wrap: balance;
    overflow-wrap: anywhere;
  }

  p + p {
    margin-top: 8px;
  }

  .answers {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    margin-top: 3px;

    button {
      min-height: 32px;
      color: var(--text-3);
      font-weight: 500;
      text-align: left;
      overflow-wrap: anywhere;
    }

    button:first-child,
    button:hover {
      color: var(--text-1);
    }
  }

  :global([data-width='phone']) {
    .question {
      padding: 12px 0 0;
      scroll-margin-bottom: 16px;
      color: var(--text-1);
      font-size: 15px;
      line-height: 22px;
    }

    .answers {
      justify-content: start;
      gap: 28px;
      margin: 0;

      button {
        min-height: 44px;
      }
    }
  }
</style>
