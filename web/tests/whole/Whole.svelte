<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { LiveCount } from '../../src/board/count.svelte';
  import type { LiveSession } from '../../src/board/session.svelte';

  type Props = {
    session: LiveSession;
    signOut: () => void;
    others: { swarm: string; count: LiveCount }[];
  };
  let { session, signOut, others }: Props = $props();

  const POST = 1;
  const board = $derived(session.board);
  const list = $derived(board?.list({ type: 'swarm' }, ''));
  // Asked for and read in one step, as a window may do.
  const rows = $derived(board?.list({ type: 'topic', name: 'release' }, '').rows);
  const heron = $derived(board?.list({ type: 'author', name: 'heron' }, ''));
  const inbox = $derived(board?.list({ type: 'inbox' }, ''));
  const talks = $derived(inbox && inbox.rows !== 'gone' ? (inbox.rows ?? []) : []);
  const thread = $derived(board?.thread(POST));
  const draft = $derived(thread?.post && board?.draft(POST));

  const part = { topics: [], authors: [], posts: [POST], everything: false };
  function follow() {
    void board?.ask(
      board.following?.posts.includes(POST)
        ? { type: 'unsubscribe', name: 'following', remove: { type: 'parts', ...part } }
        : { type: 'subscribe', name: 'following', add: part },
    );
  }

  function send() {
    if (!board || !draft) return;
    board.send({ type: 'comment', to: POST, body: draft.body, files: [] }, POST);
    draft.body = '';
  }
</script>

<p role="status">
  {session.refusal ? JSON.stringify(session.refusal) : (board?.me ?? 'nobody')}
  {board?.offlineSince === null ? 'online' : 'offline'}
</p>
{#if !board && session.writing}
  <p>Something of hers: {session.writing.unkept ? 'not kept' : 'kept'}</p>
{/if}
<button onclick={() => session.connect()}>Come in</button>
<button onclick={signOut}>Sign out</button>
{#each others as { swarm, count } (swarm)}
  <p>New in {swarm}: {count.news}</p>
{/each}

{#if board && list && thread}
  <p>In the topic: {rows?.length}</p>
  <p>Inbox: {inbox?.news}</p>
  <button onclick={follow}>
    {board.following?.posts.includes(POST) ? 'Following' : 'Follow'} the post
  </button>
  <button onclick={() => inbox?.letIn()}>{inbox?.waiting} new in the inbox</button>
  <ul aria-label="Inbox">
    {#each talks as row (row.listed.item)}
      <li>
        {row.listed.opening}{inbox?.isNew(row) ? ', new' : ''}, around it {board
          .newsAround(row.listed.item)
          ?.join(' ')}
        <button onclick={() => board.markRead(row.listed)}>Read</button>
      </li>
    {/each}
  </ul>
  <p>Of heron: {heron?.rows?.length}</p>
  <p>Heron talks with {heron?.talksWith?.names.join()} of {heron?.talksWith?.total}</p>
  <button onclick={() => heron?.letIn()}>{heron?.waiting} new of heron</button>
  <p>{board.unkept ? 'Something stands only here' : 'All is kept'}</p>
  <button onclick={() => list.letIn()}>{list.waiting} new</button>
  <ul aria-label="Posts">
    {#each list.rows === 'gone' ? [] : list.rows as { listed } (listed.item)}
      <li>
        {listed.kind.type === 'post' ? listed.kind.title : ''}
        {listed.votes.up} up
        <button onclick={() => board.ask({ type: 'vote', item: listed.item, vote: 'up' })}>
          Up
        </button>
        <button onclick={() => board.ask({ type: 'vote', item: listed.item, vote: 'none' })}>
          Take back
        </button>
      </li>
    {/each}
  </ul>

  <button onclick={() => thread.letIn()}>{thread.waiting.length} new comments</button>
  <ul aria-label="Comments">
    {#each thread.parts as part ('type' in part ? part.id : part.item)}
      {#if 'type' in part}
        <li><button onclick={() => part.readLast()}>{part.count} more</button></li>
      {:else}
        <li>
          <span data-testid="text">{part.body}</span>
          <button onclick={() => board.markRead(part)}>Read</button>
        </li>
      {/if}
    {/each}
  </ul>

  <ul aria-label="On their way">
    {#each board.unsettled as sent (sent)}
      <li>
        {sent.call.body}: {sent.state.type} as {sent.by}
        <button onclick={() => sent.retry()}>Retry</button>
        <button onclick={() => sent.takeBack()}>Take it back</button>
      </li>
    {/each}
  </ul>
  {#if draft}
    <label>Reply <textarea bind:value={draft.body}></textarea></label>
    <button onclick={send}>Send</button>
  {/if}
{/if}
