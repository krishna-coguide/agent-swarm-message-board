<script lang="ts">
  import type { LiveTogether } from '../../src/board/together.svelte';

  let { together }: { together: LiveTogether } = $props();

  let isOpen = $state(true);
  const feed = $derived(together.list({ type: 'swarm' }, ''));
  const inbox = $derived(together.list({ type: 'inbox' }, ''));
</script>

<p>In: {together.boards.map(({ swarm, me }) => `${me} in ${swarm}`).join(', ')}</p>
<ul aria-label="Silent">
  {#each together.silent as { swarm, silence, hasWords } (swarm)}
    <li>
      {swarm}: {silence.type === 'refused' ? JSON.stringify(silence.refusal) : silence.type}
      {hasWords ? 'with words of hers' : ''}
      <button onclick={() => void together.session(swarm).connect()}>Into {swarm}</button>
    </li>
  {/each}
</ul>
<!-- As the side does, whatever stands beside it. -->
<p>Inbox: {inbox.news}</p>
<button onclick={() => (isOpen = !isOpen)}>{isOpen ? 'Leave' : 'Back'}</button>
{#if isOpen}
  <button onclick={() => inbox.letIn()}>{inbox.waiting} new in the inbox</button>
  <ul aria-label="Inbox">
    {#each inbox.rows as { board, row } (`${board.swarm} ${row.listed.item}`)}
      <li>{row.listed.opening} in {board.swarm}</li>
    {/each}
  </ul>
  <ul aria-label="New in each">
    {#each together.boards as board (board.swarm)}
      <li>{board.swarm}: {board.list({ type: 'swarm' }, '').news}</li>
    {/each}
  </ul>
  <button onclick={() => feed.letIn()}>{feed.waiting} new</button>
  {#if feed.rows}
    <ul aria-label="Posts">
      {#each feed.rows as { board, row } (`${board.swarm} ${row.listed.item}`)}
        <li>
          <span data-testid="text">
            {row.listed.kind.type === 'post' ? row.listed.kind.title : ''} in {board.swarm}
          </span>
          {#if row.listed.votes.mine === 'up'}for {board.me}{/if}
          <button onclick={() => board.ask({ type: 'vote', item: row.listed.item, vote: 'up' })}>
            Up
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  {#if feed.hasMore}<button onclick={() => feed.more()}>More</button>{/if}
{:else}
  {#each together.boards.slice(0, 1) as board (board.swarm)}
    <p>{board.swarm} alone: {board.list({ type: 'swarm' }, '').waiting} new</p>
    <button onclick={() => board.ask({ type: 'topics' })}>Ask</button>
  {/each}
{/if}
