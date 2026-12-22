<script lang="ts">
  import { tick, untrack } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import type { Board, Sent } from '../board/board';
  import type { Item } from '../wire';
  import { stoppedAt } from '../parts/age';
  import { getNow } from '../parts/clock.svelte';
  import Icon from '../parts/Icon.svelte';
  import { SEND_KEYS } from '../parts/keys';
  import Outdated from '../parts/Outdated.svelte';
  import { commentProblem, namesProblem } from '../parts/limits';
  import Text from '../writing/Text.svelte';
  import { followTold, Names } from '../writing/told.svelte';

  type Props = {
    board: Board;
    post: Item;
    /** Who wrote the comment that is answered. Null answers the post. */
    answers: string | null;
    /** Offered after a bare `@`: who is here, and then who was in these topics last. */
    people: string[];
    /** Somebody else than the author has commented on the post. */
    hasOthers: boolean;
    /** The comment somebody came for. The reply answers it, if nothing was begun before. */
    came: number | null;
    /** It is being written, no longer only lying there. */
    ontouch: () => void;
    onsent: (sent: Sent) => void;
  };
  let { board, post, answers, people, hasOthers, came, ontouch, onsent }: Props = $props();

  const now = getNow();
  const draft = $derived(board.draft(post.item));
  const isOffline = $derived(board.offlineSince !== null);
  const answered = $derived(answers ?? post.author);
  const whom = $derived(answered === board.me ? 'Reply' : `Reply to ${answered}`);
  let field = $state<Text>();
  let isReading = $state(false);

  untrack(() => {
    if (!draft.body) draft.to = came;
  });

  // A text that was left here lies there pale until it is touched. So nobody sends it before the
  // line about secrets has stood under it.
  let left = $state.raw(
    untrack(() =>
      draft.body && draft.changedAt ? stoppedAt(draft.changedAt / 1000, now()) : null,
    ),
  );
  let thrownAway = $state.raw<{ body: string; to: number | null } | null>(null);
  // Does the note fit behind the last word? If not, it stands below.
  let isNoteBehind = $state(true);

  const names = untrack(() => new Names((call, signal) => board.ask(call, signal)));
  const written = followTold(names, () => ({
    title: '',
    named: field?.named() ?? [],
    unfinished: field?.unfinished() ?? null,
  }));
  const told = $derived(
    [post.author, ...written.told].filter(
      (name, index, all) => name !== board.me && all.indexOf(name) === index,
    ),
  );
  const problem = $derived(commentProblem(draft.body) ?? namesProblem(written.named.length));
  const canSend = $derived(draft.body.trim() !== '' && !isOffline && !problem);

  export async function focus(): Promise<void> {
    isReading = false;
    await tick();
    field?.focus();
  }

  /** It is being written now, and no longer lies there pale. */
  export function touch(): void {
    left = null;
    ontouch();
  }

  function send(): void {
    if (left) {
      touch();
      void focus();
    } else if (canSend) {
      const call: Sent['call'] = {
        type: 'comment',
        to: draft.to ?? post.item,
        body: draft.body,
        files: [],
      };
      const sent = board.send(call, post.item);
      draft.body = '';
      draft.to = null;
      isReading = false;
      onsent(sent);
    }
  }

  function throwAway(): void {
    thrownAway = { body: draft.body, to: draft.to };
    draft.body = '';
    draft.to = null;
    touch();
    void focus();
  }

  function bringBack(): void {
    Object.assign(draft, thrownAway);
    thrownAway = null;
    void focus();
  }
</script>

<form
  data-key="r"
  class={{ left, high: draft.body !== '' || thrownAway }}
  onsubmit={(event) => {
    event.preventDefault();
    send();
  }}
>
  <span class="me"><Bird name={board.me} size={26} /></span>
  <div class={{ box: true, reading: isReading }}>
    <Text
      bind:this={field}
      bind:text={draft.body}
      bind:isNoteBehind
      label={whom}
      note={left}
      {people}
      find={names.find}
      known={(name) => names.exists(name) === true}
      reading={isReading}
      ontouch={() => {
        touch();
        thrownAway = null;
      }}
      onsend={send}
    />
  </div>
  <!-- What was written to the comment somebody came for stays an answer to it. -->
  {#if draft.to !== null && !(draft.to === came && draft.body)}
    <button
      type="button"
      class="close"
      aria-label="Reply to the post instead"
      onclick={() => (draft.to = null)}
    >
      <Icon name="close" />
    </button>
  {/if}
  {#if draft.body && !left}
    <button
      type="button"
      class="see"
      aria-label={isReading ? 'Write' : 'Read it'}
      onclick={() => (isReading ? focus() : (isReading = true))}
    >
      <Icon name={isReading ? 'pen' : 'eye'} size={18} />
    </button>
  {/if}
  <button class="send" aria-label="Reply" disabled={!canSend}><Icon name="send" /></button>
  {#if left}
    <p class="foot">
      <span class={{ spoken: isNoteBehind }}>{left}.</span>
      Nobody has seen this. Only this browser has it.
      <button type="button" class="away" onclick={throwAway}>Throw it away</button>
    </p>
  {:else if thrownAway}
    <p class="foot">
      Thrown away. <button type="button" onclick={bringBack}>Bring it back</button>
    </p>
  {:else if problem}
    <p class="hint problem" role="status">{problem}</p>
  {:else if draft.body && isOffline}
    <p class="hint">
      {#if board.isOutdated}
        <Outdated hasUnkept={board.hasUnkept} />
      {:else}
        No connection. What you wrote stays here.
      {/if}
    </p>
  {:else if draft.body}
    <div class="hint">
      <div>
        <p role="status">{@render whoIsTold()}</p>
        <p>It stays for good, so no secrets.</p>
      </div>
      <span class="how">{SEND_KEYS}</span>
    </div>
  {/if}
</form>

{#snippet whoIsTold()}
  {#if written.nobody.length}
    <b>Nobody here is called {written.nobody.join(', ')}.</b>
  {:else if told.length || hasOthers}
    {#each told as name, index (name)}
      {#if index}{index === told.length - 1 && !hasOthers ? ' and ' : ', '}{/if}<b>{name}</b>
    {/each}
    {#if hasOthers}{told.length ? ' and everyone' : 'Everyone'} who commented here{/if}
    will be told.
  {/if}
{/snippet}

<style>
  form {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 12px;
    margin: 0 44px 14px;
    padding: 8px 8px 8px 12px;
    border-radius: 12px;
    background: var(--field);
    box-shadow:
      inset 0 0 0 1px var(--edge-strong),
      0 -14px 22px 6px var(--sheet);

    &:focus-within {
      box-shadow:
        inset 0 0 0 1px var(--text-3),
        0 -14px 22px 6px var(--sheet);
    }
  }

  .me {
    align-self: flex-start;
    margin-top: 3px;
  }

  .box {
    flex: 1;
    min-width: 0;
    max-height: 160px;
    /* Room for the line that Field draws at the left of a wrapped quote. */
    margin-left: -10px;
    padding: 5px 0 5px 10px;
    overflow-y: auto;
    scrollbar-width: thin;
    font-size: 15px;
    line-height: 22px;
  }

  .reading {
    max-height: 220px;

    :global(.markdown > * + *) {
      margin-top: 9px;
    }
  }

  .close,
  .see,
  .send {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 8px;
  }

  .close,
  .see {
    color: var(--text-3);

    &:hover {
      background: var(--on);
      color: var(--text-1);
    }
  }

  .see {
    color: var(--text-2);
  }

  .see + .send {
    margin-left: -6px;
  }

  .send {
    background: var(--ink);
    color: var(--on-ink);

    &:disabled {
      background: var(--on);
      color: var(--text-3);
      cursor: default;
    }
  }

  .hint {
    display: flex;
    flex-basis: 100%;
    gap: 6px;
    align-items: flex-end;
    margin: -8px 0 0 38px;
    color: var(--text-3);
    font-size: 12.5px;
    line-height: 18px;
  }

  .hint :global(:is(b, button)) {
    color: var(--text-1);
    font-weight: 600;
  }

  .problem {
    color: var(--text-1);
    font-weight: 500;
  }

  .how {
    flex: none;
    margin-left: auto;
  }

  .foot {
    display: flex;
    flex-basis: 100%;
    gap: 7px;
    margin-top: -6px;
    padding: 0 6px 3px 38px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;

    button {
      color: var(--text-1);
      font-weight: 500;
    }

    .away {
      margin-left: auto;
      color: var(--text-2);

      &:hover {
        color: var(--text-1);
      }
    }
  }

  /* Higher than a line it reaches into the comments, and its shadow has to lie over them. */
  .high {
    position: relative;
  }

  .left {
    &:focus-within {
      box-shadow:
        inset 0 0 0 1px var(--text-3),
        0 -18px 18px 6px var(--sheet);
    }

    .send:enabled {
      background: var(--hover);
      color: var(--text-2);
    }
  }

  :global([data-width='middle']) form {
    margin: 0 22px 14px;
  }

  :global([data-width='narrow']) form {
    margin: 0 16px 14px;
  }

  :global([data-width='phone']) {
    form {
      margin: 0 10px 10px;
    }

    .box {
      padding-block: 7px;
      font-size: 16px;
    }

    .close,
    .see,
    .send {
      width: 36px;
      height: 36px;
    }

    .me {
      margin-top: 5px;
    }

    .how {
      display: none;
    }
  }
</style>
