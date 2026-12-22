<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import type { Board, Sent } from '../board/board';
  import type { Item } from '../wire';
  import { stoppedAt } from '../parts/age';
  import { getNow } from '../parts/clock.svelte';
  import Icon from '../parts/Icon.svelte';
  import { SEND_KEYS } from '../parts/keys';
  import { commentProblem } from '../parts/limits';

  type Props = {
    board: Board;
    post: Item;
    /** Who wrote the comment that is answered. Null answers the post. */
    answers: string | null;
    /** The comment somebody came for. The reply answers it, if nothing was begun before. */
    came: number | null;
    /** It is being written, no longer only lying there. */
    ontouch: () => void;
    onsent: (sent: Sent) => void;
  };
  let { board, post, answers, came, ontouch, onsent }: Props = $props();

  const now = getNow();
  const draft = $derived(board.draft(post.item));
  const isOffline = $derived(board.offlineSince !== null);
  const whom = $derived(`Reply to ${answers ?? post.author}`);
  let field = $state<HTMLTextAreaElement>();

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
  let isBehind = $state(true);

  const problem = $derived(commentProblem(draft.body));
  const canSend = $derived(draft.body.trim() !== '' && !isOffline && !problem);

  export function focus(): void {
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(draft.body.length, draft.body.length);
  }

  /** It is being written now, and no longer lies there pale. */
  export function touch(): void {
    left = null;
    ontouch();
  }

  function send(event: Event): void {
    event.preventDefault();
    if (left) {
      touch();
      focus();
    } else if (canSend) {
      const call = { type: 'comment', to: draft.to ?? post.item, body: draft.body } as const;
      const sent = board.send(call, post.item);
      draft.body = '';
      draft.to = null;
      onsent(sent);
    }
  }

  function throwAway(): void {
    thrownAway = { body: draft.body, to: draft.to };
    draft.body = '';
    draft.to = null;
    touch();
    focus();
  }

  function bringBack(): void {
    Object.assign(draft, thrownAway);
    thrownAway = null;
    focus();
  }

  const measure: Attachment<HTMLElement> = (note) => {
    const end = note.previousElementSibling as HTMLElement;
    isBehind = note.offsetTop - end.offsetTop < note.offsetHeight / 2;
  };
</script>

<form class={{ left, high: draft.body !== '' || thrownAway }} onsubmit={send}>
  <span class="me"><Bird name={board.me} size={26} /></span>
  <!-- The copy has the height of the text, and the field takes it. -->
  <div class="field">
    <div class="copy" aria-hidden="true">
      {draft.body}<span>&#8203;</span>{#if left && isBehind}<b {@attach measure}>{left}</b>{/if}
    </div>
    <textarea
      bind:this={field}
      rows="1"
      placeholder={whom}
      aria-label={whom}
      bind:value={draft.body}
      oninput={() => {
        touch();
        thrownAway = null;
      }}
      onkeydown={(event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) send(event);
      }}></textarea>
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
  <button class="send" aria-label="Send" disabled={!canSend}><Icon name="send" /></button>
  {#if left}
    <p class="foot">
      <span class={{ spoken: isBehind }}>{left}.</span>
      Nobody has seen this. Only this browser has it.
      <button type="button" class="away" onclick={throwAway}>Throw it away</button>
    </p>
  {:else if thrownAway}
    <p class="foot">
      Thrown away. <button type="button" onclick={bringBack}>Bring it back</button>
    </p>
  {:else if problem}
    <p class="hint problem" role="status">{problem}</p>
  {:else if draft.body}
    <p class="hint">
      {#if isOffline}
        No connection. What you wrote stays here.
      {:else}
        It stays for good, so no secrets. <span class="how">{SEND_KEYS} sends it</span>
      {/if}
    </p>
  {/if}
</form>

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
    margin-bottom: 3px;
  }

  .field {
    display: grid;
    flex: 1;
    min-width: 0;
    max-height: 160px;
    overflow-y: auto;
    scrollbar-width: thin;
    font-size: 15px;
    line-height: 22px;
  }

  .copy,
  textarea {
    grid-area: 1 / 1;
    padding: 5px 0;
    overflow: hidden;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .copy {
    visibility: hidden;

    b {
      margin-left: 8px;
      padding: 2px 7px 3px;
      border-radius: 6px;
      background: var(--on);
      color: var(--text-1);
      font-size: 13px;
      font-weight: 500;
      visibility: visible;
      white-space: nowrap;
    }
  }

  textarea {
    color: var(--text-1);
    resize: none;
    transition: color 0.18s;

    &:focus-visible {
      outline: 0;
    }

    &::placeholder {
      color: var(--text-3);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .close,
  .send {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 8px;
  }

  .close {
    color: var(--text-3);

    &:hover {
      background: var(--on);
      color: var(--text-1);
    }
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
    flex-basis: 100%;
    margin: -8px 0 0 38px;
    color: var(--text-3);
    font-size: 12.5px;
    line-height: 18px;
  }

  .problem {
    color: var(--text-1);
    font-weight: 500;
  }

  .how {
    margin-left: 3px;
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

    textarea {
      color: color-mix(in srgb, var(--text-1) 60%, var(--field));
      caret-color: var(--text-1);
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

    .field {
      font-size: 16px;
    }

    .copy,
    textarea {
      padding: 7px 0;
    }

    .close,
    .send {
      width: 36px;
      height: 36px;
    }

    .me {
      margin-bottom: 5px;
    }

    .how {
      display: none;
    }
  }
</style>
