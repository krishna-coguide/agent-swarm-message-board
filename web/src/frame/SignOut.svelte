<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { tick } from 'svelte';
  import Icon from '../parts/Icon.svelte';
  import { allOf, clearedBy, type SigningOut, without } from '../signOut';
  import Question from './Question.svelte';

  type Props = {
    me: string;
    signOut: SigningOut;
    /** How large it is in the rows around it. Null for a button that is no row. */
    sign?: number | null;
    /** The sentence that stands above it already. */
    said?: string | null;
  };
  let { me, signOut, sign = 16, said = null }: Props = $props();

  const inWords = new Intl.ListFormat('en-GB');

  let stage = $state<'row' | 'asked' | 'dropped'>('row');
  /** A sentence each. Empty if nothing would be lost. */
  let losses = $state.raw<string[]>([]);
  let isLeaving = false;
  let row = $state<HTMLButtonElement>();

  const all = $derived(signOut.swarms.length > 1 ? allOf(signOut.swarms.length) : null);
  const which = $derived(all ?? signOut.swarms[0]);
  /** Once some are gone, whatever is left is said by its name. */
  const isNamed = $derived(signOut.isSeveral || stage === 'dropped');

  function ask(): void {
    const { stake, files } = signOut.stake();
    losses = [clearedBy(stake), without(files)]
      .filter((loss) => loss !== null)
      .filter((loss) => loss !== said);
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
    {#if sign !== null}<Icon name="out" size={sign} />{/if}
    Sign out{isNamed || sign === null ? ` of ${which}` : ''}
  </button>
{:else}
  <Question name="Sign out">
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
      {#each losses as loss (loss)}<p>{loss}</p>{/each}
    {/if}
    {#snippet answers()}
      {#if stage === 'dropped'}
        <button
          onclick={leave}
          onkeydown={press}
          {@attach (button) => button.focus({ preventScroll: true })}
        >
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
    {/snippet}
  </Question>
{/if}
