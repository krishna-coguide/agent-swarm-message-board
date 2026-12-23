<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import Icon from '../parts/Icon.svelte';
  import { allOf, clearedBy, goesWith, type Lost, type SigningOut, without } from '../signOut';
  import Question from './Question.svelte';

  type Props = {
    me: string;
    signOut: SigningOut;
    /** How large it is in the rows around it. Null for a button that is no row. */
    sign?: number | null;
    /** What stands above it already would be cleared. Null if nothing is said there. */
    said?: Lost | null;
  };
  let { me, signOut, sign = 16, said = null }: Props = $props();

  const inWords = new Intl.ListFormat('en-GB');
  const isIn = <One,>(some: readonly One[], all: readonly One[]) =>
    some.every((one) => all.includes(one));

  /** Another one each time, as each question is. */
  const nothing = (): Lost => ({ stakes: [], hasFeed: false, changed: [], files: [] });

  /** `left`: some are gone, and what is left would lose more than she was told. */
  let stage = $state<'row' | 'asked' | 'left' | 'dropped'>('row');
  /** What stands there would be lost. Another one with each question. */
  let named = $state.raw(nothing());
  const above = $derived(said ? goesWith(said) : []);
  const losses = $derived(
    [isIn(goesWith(named), above) ? null : clearedBy(named), without(named)].filter(
      (loss) => loss !== null,
    ),
  );
  /** The question that she has answered with Sign out. */
  let answered: Lost | null = null;
  let row = $state<HTMLButtonElement>();

  const all = $derived(signOut.swarms.length > 1 ? allOf(signOut.swarms.length) : null);
  const which = $derived(all ?? signOut.swarms[0]);
  /** She has answered already, so what is left is said by its name. */
  const isGoingOn = $derived(stage === 'left' || stage === 'dropped');

  function ask(): void {
    named = signOut.stake();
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
    if (answered === named) return;
    const question = (answered = named);
    let isSomeOut = false;
    for (const swarm of [...signOut.swarms]) {
      // Another tab can have kept something since. Nothing goes that does not stand here.
      const now = signOut.stake();
      const isSaid = isIn(goesWith(now), [...above, ...goesWith(named)]);
      if (!isSaid || !isIn(now.files, named.files)) {
        named = now;
        if (isSomeOut) stage = 'left';
        return;
      }
      const isOut = await signOut.out(swarm);
      if (answered !== question) return;
      if (isOut) {
        isSomeOut = true;
        continue;
      }
      stage = 'dropped';
      named = nothing();
      return;
    }
    // Still here if she has come in again in another tab.
    stage = 'row';
  }
</script>

{#if stage === 'row'}
  <button bind:this={row} onclick={ask}>
    {#if sign !== null}<Icon name="out" size={sign} />{/if}
    Sign out{signOut.isSeveral || sign === null ? ` of ${which}` : ''}
  </button>
{:else}
  <!-- With something else to say it comes anew: a second press goes through it, and the focus is on what
    changes nothing. -->
  {#key named}
    <Question name="Sign out">
      {#if isGoingOn}
        <p>
          You are still in {inWords.format(signOut.swarms)}.{stage === 'dropped'
            ? ' The connection dropped.'
            : ''}
        </p>
      {:else}
        <p>
          {#if all}
            You need {all} passwords to return.
          {:else}
            You need your password to return{signOut.isSeveral ? ` to ${which}` : ''} as {me}.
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
            Sign out{isGoingOn ? ` of ${which}` : ''}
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
