<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { PlacedRow } from '../../src/board/board';
  import type { LiveTogether } from '../../src/board/together.svelte';
  import { followWidth } from '../../src/frame/width';
  import Leaving from '../../src/Leaving.svelte';
  import { followClock, setNow } from '../../src/parts/clock.svelte';
  import { signOutOf } from '../../src/signOut';
  import HerWords from '../../src/unheard/HerWords.svelte';
  import { Saving } from '../../src/unheard/saving.svelte';
  import { Standing } from '../../src/unheard/standing.svelte';
  import Unheard from '../../src/unheard/Unheard.svelte';
  import { Common } from '../../src/window/common.svelte';
  import Row from '../../src/window/Row.svelte';

  let { together }: { together: LiveTogether } = $props();

  setNow(followClock());
  const widthOf = followWidth();
  const width = $derived(widthOf());
  const common = untrack(() => new Common(together));
  $effect(() => common.gathered.follow());
  const { groups } = $derived(common.gathered);
  const standing = untrack(
    () =>
      new Standing(
        together,
        () => groups && common.round,
        () => false,
      ),
  );
  const saving = untrack(() => new Saving(together));

  let hash = $state(location.hash);
  const open = $derived(
    together.silent.find(({ swarm, hasWords }) => hash === `#${swarm}` && hasWords),
  );
  const isRoom = $derived(width !== 'phone' || open !== undefined);
  const isList = $derived(width !== 'phone' || !open);

  const signOutFrom = (swarm: string) => ({
    swarms: [swarm],
    isSeveral: true,
    stake: () => together.stake([swarm]),
    async out() {
      const who = together.whoIn(swarm);
      const isOut = await signOutOf(swarm);
      if (isOut && who) together.forget(who);
      return isOut;
    },
  });
</script>

<svelte:window onhashchange={() => (hash = location.hash)} />
<Leaving {together} isTooOld={false} />

{#snippet posts(some: readonly PlacedRow[])}
  {#each some as { board, row } (`${board.swarm} ${row.listed.item}`)}
    <Row
      {row}
      href="#post"
      me={board.me}
      swarm={board.swarm}
      words=""
      draft=""
      isOpen={false}
      isUnread
      round={0}
      isLead={false}
      isAgreed={false}
      hasTopic
      texts={undefined}
      onneed={() => () => {}}
    />
  {/each}
{/snippet}

<div class="page" data-width={width}>
  {#if isList}
    <section aria-label="Feed">
      <button onclick={() => common.letIn('')}>
        {together.list({ type: 'swarm' }, '').waiting} new
      </button>
      {#each standing.rows as one (one.swarm)}
        <Unheard
          {one}
          href="#{one.swarm}"
          isOpen={one.swarm === open?.swarm}
          signOut={signOutFrom(one.swarm)}
        />
      {/each}
      {#if groups}{@render posts([...groups.each, ...groups.rest])}{/if}
    </section>
  {/if}
  {#if isRoom}
    <section class="room" aria-label="Open post">
      {#if open}
        <HerWords
          one={open}
          all={together.wordsIn(open.swarm)}
          signOut={signOutFrom(open.swarm)}
          {saving}
        />
      {/if}
    </section>
  {/if}
</div>

<style>
  .page {
    display: grid;
    grid-template-columns: 480px 1fr;
    height: 100%;
    margin-left: 252px;
    background: var(--list);

    &[data-width='middle'] {
      grid-template-columns: 344px 1fr;
      margin-left: 76px;
    }

    &[data-width='narrow'] {
      grid-template-columns: 292px 1fr;
      margin-left: 76px;
    }

    &[data-width='phone'] {
      grid-template-columns: 1fr;
      margin-left: 0;
    }
  }

  section {
    overflow: auto;
    min-width: 0;
    padding-left: 10px;
  }

  [data-width='middle'] section,
  [data-width='narrow'] section {
    padding-left: 8px;
  }

  [data-width] .room,
  [data-width='phone'] section {
    padding-left: 0;
  }

  .room {
    display: flex;
    flex-direction: column;
    background: var(--sheet);
  }
</style>
