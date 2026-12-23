<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import { chooseLook, chosenLook, LOOKS } from '../look/look';
  import Credit from '../parts/Credit.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { SigningOut } from '../signOut';
  import type { Renewing } from '../door/renewal';
  import Both from './Both.svelte';
  import { type Followed, followedIn, isTwice, keyOf, signOf } from './followed';
  import { FOLLOWING, leadTo } from './leads';
  import NewPassword from './NewPassword.svelte';
  import { Seen } from './seen';
  import SignOut from './SignOut.svelte';
  import type { Swarm } from './swarm';
  import SwarmName from './SwarmName.svelte';
  import Ways, { letInto } from './Ways.svelte';

  type Props = {
    /** Those in which what she follows stands here. */
    boards: readonly Board[];
    at: Board;
    isCommon: boolean;
    /** As in Side. */
    person: Followed | null;
    swarms: Swarm[];
    signOut: SigningOut;
    /** Null where she is in no single swarm. */
    renewing: Renewing | null;
  };
  let { boards, at, isCommon, person, swarms, signOut, renewing }: Props = $props();

  let look = $state(chosenLook());
  let ways: Ways;

  const followed = $derived(followedIn(boards));
  /** Among these a name can stand twice. */
  const named = $derived(person ? [...followed, person] : followed);
  const seen = new Seen();
  // The rows have made room for these. What comes later has to do without until she opens it again.
  const atFirst = untrack(() => swarms);
</script>

{#snippet row(one: Followed)}
  {const { board, source } = $derived(one)}
  {const { name } = $derived(source)}
  {const icon = $derived(signOf(one))}
  {const swarm = $derived(isTwice(one, named) ? board.swarm : null)}
  {const full = $derived(swarm ? `${name} in ${swarm}` : name)}
  {const news = $derived(seen.mayAsk(one) && board.list(source, '').news)}
  {const count = $derived(news === 'many' ? '50+' : news)}
  {const isQuiet = $derived(swarms.some((other) => other.word && other.name === board.swarm))}
  <a
    class={{ row: true, quiet: isQuiet, tall: swarm }}
    href={leadTo(board.swarm, source)}
    aria-label={count ? `${full}, ${count} new` : full}
    {@attach seen.watch(one)}
  >
    {#if icon}<Icon name={icon} size={18} />{:else}<Bird {name} size={18} isMuted={isQuiet} />{/if}
    {#if swarm}<Both {name} {swarm} />{:else}<span class="name">{name}</span>{/if}
    {#if count}<span class="count">{count}</span>{/if}
  </a>
{/snippet}

<section aria-label="Yours">
  <a
    class="her"
    href={leadTo(at.swarm, { type: 'author', name: at.me })}
    {@attach (link) => link.focus()}
  >
    <Bird name={at.me} size={92} grey={at.isBadlyRated} />
    <span>
      <b>{at.me}</b>
      <span>Your page, everybody can read it</span>
    </span>
  </a>
  {#if swarms.length > 1}
    <h2>Swarms</h2>
    {#each swarms as { name, news, word } (name)}
      {const said = $derived(word ?? (news && `${news === 'many' ? '50+' : news} new`))}
      <a
        class={{ row: true, quiet: word, tall: true }}
        href={leadTo(name, { type: 'swarm' })}
        aria-label={said ? `${name}, ${said}` : name}
        aria-current={!isCommon && name === at.swarm ? 'true' : undefined}
      >
        <Icon name="swarm" size={18} />
        <SwarmName
          {name}
          {news}
          {word}
          stood={atFirst.find((swarm) => swarm.name === name)?.word}
          isSeveral
        />
      </a>
    {/each}
  {/if}
  {#if followed.length}
    <h2>
      <a href={leadTo(at.swarm, FOLLOWING)}>Following<Icon name="next" size={12} /></a>
    </h2>
    {#each followed as one (keyOf(one))}
      {@render row(one)}
    {/each}
  {/if}
  <div class="own">
    <button onclick={() => ways.open()}><Icon name="invite" size={18} />{letInto(signOut)}</button>
    <fieldset>
      <legend class="spoken">Light or dark</legend>
      {#each LOOKS as { look: value, name, icon }, index (name)}
        <label>
          <input
            type="radio"
            name="look"
            {value}
            bind:group={look}
            onchange={() => chooseLook(value)}
          /><Icon name={icon} size={index === 0 ? 18 : 16} />{name}
        </label>
      {/each}
    </fieldset>
    {#if renewing}
      <NewPassword me={at.me} swarm={at.swarm} isSeveral={signOut.isSeveral} {renewing} sign={18} />
    {/if}
    <SignOut me={at.me} {signOut} sign={18} />
  </div>
  <div class="credit"><Credit /></div>
  <Ways bind:this={ways} {signOut} />
</section>

<style>
  section {
    flex: 1;
    overflow-y: auto;
    padding: 0 10px 24px;
    scrollbar-width: none;
  }

  .her {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 18px 8px 14px;
    border-radius: 12px;
    color: var(--text-3);
    font-size: 14px;
    line-height: 20px;
    text-decoration: none;

    > :global(svg) {
      flex: none;
    }

    > span {
      min-width: 0;
    }

    /* A long name takes two lines, and is never cut. */
    b {
      display: block;
      margin-bottom: 1px;
      color: var(--text-1);
      font-size: 24px;
      font-weight: 650;
      letter-spacing: -0.02em;
      line-height: 29px;
      overflow-wrap: anywhere;
      text-wrap: balance;
    }
  }

  h2 {
    margin: 16px 0 5px;
    padding: 0 10px;
    color: var(--text-3);
    font-size: 13.5px;
    font-weight: 500;
    line-height: 16px;
  }

  h2 {
    position: relative;

    /* As far as the rows above and below it, for the thumb. */
    > a::after {
      position: absolute;
      inset: -16px 0 -5px;
      content: '';
    }
  }

  h2 a {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: inherit;
    text-decoration: none;

    &:active {
      color: var(--text-1);
    }
  }

  .row {
    display: flex;
    align-items: center;
    gap: 11px;
    height: 44px;
    padding: 0 20px 0 10px;
    border-radius: 8px;
    color: var(--text-2);
    font-size: 16px;
    font-weight: 500;
    text-decoration: none;

    > :global(svg:not([viewBox='0 0 40 40'])) {
      color: var(--text-3);
    }

    &:active {
      background: var(--press);
    }

    &[aria-current],
    &[aria-current] > :global(svg) {
      color: var(--text-1);
    }
  }

  /* As in Side.svelte, on the ground of the phone. */
  .quiet:not([aria-current]) {
    --clear: 55%;
    --haze: var(--list);

    color: var(--text-3);
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* It can have two lines. */
  .row.tall {
    --said-size: 14px;

    align-items: flex-start;
    height: auto;
    min-height: 44px;
    padding-block: 12px;

    > :global(svg) {
      margin-top: 1px;
    }
  }

  .count {
    flex: none;
    margin-left: auto;
    color: var(--text-3);
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }

  .own {
    margin: 32px 10px 0;
    color: var(--text-2);
    font-size: 16px;

    :global(svg) {
      color: var(--text-3);
    }

    > :global(button) {
      display: flex;
      align-items: center;
      gap: 11px;
      width: 100%;
      min-height: 44px;
      text-align: left;
      overflow-wrap: anywhere;
    }
  }

  .credit {
    margin: 22px 10px 0;
  }

  fieldset {
    display: flex;
    gap: 24px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  label {
    display: flex;
    align-items: center;
    gap: 7px;
    line-height: 44px;

    /* Its word stands below those of the rows. */
    &:first-of-type {
      gap: 11px;
    }

    &:has(:checked) {
      color: var(--text-1);
    }

    &:has(:focus-visible) {
      border-radius: 8px;
      outline: 2px solid var(--ring);
    }
  }

  input {
    position: absolute;
    opacity: 0;
  }
</style>
