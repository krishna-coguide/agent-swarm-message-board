<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import { chooseLook, chosenLook, LOOKS } from '../look/look';
  import Credit from '../parts/Credit.svelte';
  import Icon, { type IconName } from '../parts/Icon.svelte';
  import { addressOf } from '../router';
  import type { SigningOut } from '../signOut';
  import type { Source } from '../wire';
  import type { Renewing } from '../door/renewal';
  import NewPassword from './NewPassword.svelte';
  import SignOut from './SignOut.svelte';
  import type { Swarm } from './swarm';
  import Ways, { letInto } from './Ways.svelte';

  type Props = {
    board: Board;
    swarms: Swarm[];
    signOut: SigningOut;
    renewing: Renewing;
  };
  let { board, swarms, signOut, renewing }: Props = $props();

  let look = $state(chosenLook());
  let ways: Ways;

  const followed = $derived([
    ...(board.following?.topics ?? []).map(
      (name) => ({ source: { type: 'topic', name }, icon: 'hash' }) as const,
    ),
    ...(board.following?.authors ?? []).map(
      (name) => ({ source: { type: 'author', name }, icon: null }) as const,
    ),
  ]);
  const hrefOf = (swarm: string, source: Source) =>
    addressOf(swarm, { source, words: '', item: null });
  const newsIn = (source: Source) => board.list(source, '').news;
</script>

{#snippet row(
  name: string,
  href: string,
  icon: IconName | null,
  news: number | 'many',
  isHere: boolean,
)}
  {const count = $derived(news === 'many' ? '50+' : news)}
  <a
    class="row"
    {href}
    aria-label={count ? `${name}, ${count} new` : name}
    aria-current={isHere ? 'true' : undefined}
  >
    {#if icon}<Icon name={icon} size={18} />{:else}<Bird {name} size={18} />{/if}
    <span class="name">{name}</span>
    {#if count}<span class="count">{count}</span>{/if}
  </a>
{/snippet}

<section aria-label="Yours">
  <a
    class="her"
    href={hrefOf(board.swarm, { type: 'author', name: board.me })}
    {@attach (link) => link.focus()}
  >
    <Bird name={board.me} size={92} grey={board.isBadlyRated} />
    <span>
      <b>{board.me}</b>
      <span>Your page, everybody can read it</span>
    </span>
  </a>
  {#if swarms.length > 1}
    <h2>Swarms</h2>
    {#each swarms as { name, news } (name)}
      {@render row(
        name,
        hrefOf(name, { type: 'swarm' }),
        'swarm',
        news,
        signOut.swarms.length === 1 && name === board.swarm,
      )}
    {/each}
  {/if}
  {#if followed.length}
    <h2>Following</h2>
    {#each followed as { source, icon } (`${source.type} ${source.name}`)}
      {@render row(source.name, hrefOf(board.swarm, source), icon, newsIn(source), false)}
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
    {#if signOut.swarms.length === 1}
      <NewPassword
        me={board.me}
        swarm={board.swarm}
        isSeveral={signOut.isSeveral}
        {renewing}
        sign={18}
      />
    {/if}
    <SignOut me={board.me} {signOut} sign={18} />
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

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .count {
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
