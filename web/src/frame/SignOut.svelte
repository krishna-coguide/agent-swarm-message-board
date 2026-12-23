<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy, tick } from 'svelte';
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
  /** A sentence each, as they stand there. Empty if nothing would be lost. Another list with each
   * question. */
  let losses = $state.raw<string[]>([]);
  /** The question that she has answered with Sign out. */
  let answered: string[] | null = null;
  let row = $state<HTMLButtonElement>();

  const all = $derived(signOut.swarms.length > 1 ? allOf(signOut.swarms.length) : null);
  const which = $derived(all ?? signOut.swarms[0]);
  /** Once some are gone, whatever is left is said by its name. */
  const isNamed = $derived(signOut.isSeveral || stage === 'dropped');

  function losing(): string[] {
    const { stake, files } = signOut.stake();
    return [clearedBy(stake), without(files)]
      .filter((loss) => loss !== null)
      .filter((loss) => loss !== said);
  }

  function ask(): void {
    losses = losing();
    stage = 'asked';
  }

  async function stay(): Promise<void> {
    answered = null;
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

  // It is closed with what it stands in, and then nobody can say Stay any more.
  onDestroy(() => (answered = null));

  /** One after the other: whatever the server has not answered stays, and is named. Once the question
   * is closed no other one goes. */
  async function leave(): Promise<void> {
    if (answered === losses) return;
    const question = (answered = losses);
    for (const swarm of [...signOut.swarms]) {
      // Another tab can have kept something since. Nothing goes that does not stand here.
      const now = losing();
      if (now.some((loss) => !losses.includes(loss))) {
        losses = now;
        return;
      }
      const isOut = await signOut.out(swarm);
      if (answered !== question) return;
      if (isOut) continue;
      stage = 'dropped';
      losses = [];
      return;
    }
  }
</script>

{#if stage === 'row'}
  <button bind:this={row} onclick={ask}>
    {#if sign !== null}<Icon name="out" size={sign} />{/if}
    Sign out{isNamed || sign === null ? ` of ${which}` : ''}
  </button>
{:else}
  <!-- With something else to say it comes anew: a second press goes through it, and the focus is on what
    changes nothing. -->
  {#key losses}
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
      {/if}
      {#each losses as loss (loss)}<p>{loss}</p>{/each}
      {#snippet answers()}
        {#if stage !== 'dropped' || losses.length}
          <button
            onclick={stay}
            onkeydown={press}
            {@attach (button) => button.focus({ preventScroll: true })}
          >
            Stay
          </button>
          <button onclick={leave} onkeydown={press}>
            Sign out{stage === 'dropped' ? ` of ${which}` : ''}
          </button>
        {:else}
          <button
            onclick={leave}
            onkeydown={press}
            {@attach (button) => button.focus({ preventScroll: true })}
          >
            Sign out of {which}
          </button>
        {/if}
      {/snippet}
    </Question>
  {/key}
{/if}
