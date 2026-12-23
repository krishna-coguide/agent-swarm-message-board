<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { getAbortSignal, tick, untrack } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import type { Board, Sent } from '../board/board';
  import type { Item } from '../wire';
  import { stoppedAt } from '../parts/age';
  import { getNow } from '../parts/clock.svelte';
  import { onlyFirst } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import { hearPress, intoWords } from '../parts/intoWords';
  import { isForRead, SEND_KEYS } from '../parts/keys';
  import { splitPieces } from '../parts/fileLine';
  import Outdated from '../parts/Outdated.svelte';
  import { commentProblem, namesProblem } from '../parts/limits';
  import { openTen } from '../unheard/says';
  import { filesProblem } from '../writing/filesProblem';
  import Text from '../writing/Text.svelte';
  import { followTold, Names } from '../writing/told.svelte';

  type Props = {
    board: Board;
    post: Item;
    /** She reads several swarms together, so it says in which one she answers. */
    isSeveral: boolean;
    /** Who wrote the comment that is answered. Null answers the post. */
    answers: string | null;
    /** Offered after a bare `@`. */
    people: () => string[];
    /** Somebody else than the author has commented on the post. */
    hasOthers: boolean;
    /** Who has, as far as it is loaded. */
    commented: readonly string[];
    /** The comment somebody came for. The reply answers it, if nothing was begun before. */
    came: number | null;
    isPhone: boolean;
    /** Another reply of hers waits above, and there it says why nobody hears her. */
    isSaid: boolean;
    /** It is being written, no longer only lying there. */
    ontouch: () => void;
    onsent: (sent: Sent) => void;
  };
  let {
    board,
    post,
    isSeveral,
    answers,
    people,
    hasOthers,
    commented,
    came,
    isPhone,
    isSaid,
    ontouch,
    onsent,
  }: Props = $props();

  const now = getNow();
  const draft = $derived(board.draft(post.item));
  const isOffline = $derived(board.offlineSince !== null);
  /** What she hears then. */
  const why = $derived.by(() => {
    const kept = draft.body ? 'What you wrote stays here.' : 'Go on writing, it is kept here.';
    if (!board.isCrowded) return `No connection. ${kept}`;
    const { first, second } = openTen(board.swarm, board.me);
    return isSaid ? kept : `${first}. ${second}.`;
  });
  const answered = $derived(answers ?? post.author);
  const whom = $derived(answered === board.me ? 'Reply' : `Reply to ${answered}`);
  const where = $derived(isSeveral ? `${whom} in ${board.swarm}` : whom);
  // Without room the swarm goes, whole: it stands at the top of the same screen, and whom she answers
  // stands nowhere else.
  const BOX_PADDING_PX = 10;
  let boxWidth = $state(Infinity);
  let whereWidth = $state(0);
  const asks = $derived(whereWidth > boxWidth - BOX_PADDING_PX ? whom : where);
  let field = $state<Text>();
  let isReading = $state(false);
  let input = $state<HTMLInputElement>();

  untrack(() => {
    draft.look();
    if (!draft.body && !board.uploads(post.item).isAdding) draft.to = came;
  });

  // A text that was left here lies there pale until it is touched. So nobody sends it before the
  // line about secrets has stood under it.
  let stopped = $state.raw(
    untrack(() =>
      draft.body && draft.changedAt ? stoppedAt(draft.changedAt / 1000, now()) : null,
    ),
  );
  let thrown = $state.raw<{ body: string; to: number | null } | null>(null);
  // Another tab may have emptied it since, or written something new.
  const left = $derived(draft.body ? stopped : null);
  const thrownAway = $derived(draft.body.trim() ? null : thrown);
  // Does the note fit behind the last word? If not, it stands below.
  let isNoteBehind = $state(true);

  const names = untrack(() => new Names((call, signal) => board.ask(call, signal)));
  const written = followTold(names, () => ({
    title: '',
    named: field?.named() ?? [],
    beside: field?.namedBeside() ?? [],
    unfinished: field?.unfinished() ?? null,
  }));
  const told = $derived(
    // Whom she answers first. The author of the post hears of every comment.
    [answered, post.author, ...written.told].filter(
      (name, index, all) => name !== board.me && all.indexOf(name) === index,
    ),
  );
  const missed = $derived(
    written.missed.find((name) => ![board.me, ...told, ...commented].includes(name)),
  );
  const uploads = $derived(board.uploads(post.item));
  let isFileRefused = $state(false);
  /** Pictures and their words stand here as they will stand there. */
  const isAsSent = $derived(
    uploads.list.length > 0 && splitPieces(draft.body, uploads.names).texts.every((text) => !text),
  );
  /** Those of a draft she comes back to are only asked for, which is no way worth a word. */
  const isComing = $derived(
    uploads.list.some(({ state }) => state === 'waiting' || state === 'sending'),
  );
  const problem = $derived(
    commentProblem(draft.body) ??
      namesProblem(written.named.length) ??
      filesProblem(uploads, board),
  );
  const canSend = $derived(draft.body.trim() !== '' && !isOffline && !problem);

  let form = $state<HTMLFormElement>();
  /** The caret is in it. */
  let isHere = $state(false);
  let width = $state(Infinity);
  // Below it less than 240 is left beside a picture.
  const NARROW_PX = 578;
  // From here on the keys have room between the small line and the signs.
  const KEYS_PX = 609;
  // Of the small line.
  const ROW_PX = 18;
  const isNarrow = $derived(isPhone || (uploads.list.length > 0 && width < NARROW_PX));
  /** On a phone her words have the whole width, and what she needs stands below them from the first
   * moment on, so that nothing moves while she writes. */
  const isOpen = $derived(
    // Beside "Take out" the cross would seem to mean the file.
    (isNarrow || (uploads.list.length > 0 && draft.to !== null)) &&
      (isHere || draft.body !== '' || thrownAway !== null),
  );
  const isCut = $derived(isOffline && (draft.body !== '' || isOpen));
  let isScrolled = $state(false);

  let hint = $state<HTMLElement>();
  /** So many names at most. All would take a row more than the small line has, and with it everything
   * above it would move while she writes. */
  let mostNames = $state(Infinity);
  const toldNames = $derived(told.join(' '));
  $effect(() => {
    void [toldNames, hasOthers, missed, written.nobody.length, width];
    const line = uploads.list.length ? hint : undefined;
    const mostPx = (isNarrow ? 3 : 2) * ROW_PX;
    const signal = getAbortSignal();
    void (async () => {
      // Measured before anybody sees it.
      for (const most of [Infinity, 2, 1]) {
        mostNames = most;
        await tick();
        if (signal.aborted || !line || line.clientHeight <= mostPx) return;
      }
    })();
  });

  /** A button takes the caret away before its press counts, and what stands there without words
   * would be gone. */
  function keepCaret(event: MouseEvent): void {
    if (isNarrow) event.preventDefault();
  }

  async function addFiles(chosen: File[], at?: number): Promise<void> {
    if (!chosen.length) return;
    touch();
    if (!board.takesFiles) isFileRefused = true;
    else {
      if (isReading) {
        isReading = false;
        await tick();
      }
      await field?.enclose(chosen, at);
    }
  }

  export async function focus(): Promise<void> {
    isReading = false;
    await tick();
    field?.focus();
  }

  async function tell(name: string): Promise<void> {
    if (isReading) await focus();
    field?.tell(name);
  }

  /** It is being written now, and no longer lies there pale. */
  export function touch(): void {
    stopped = null;
    ontouch();
  }

  function send(): void {
    if (left) {
      touch();
      void focus();
    } else if (!draft.look() && canSend) {
      const call: Sent['call'] = {
        type: 'comment',
        to: draft.to ?? post.item,
        body: draft.body,
        files: uploads.attached,
      };
      const sent = board.send(call, post.item);
      draft.body = '';
      uploads.startAnew();
      draft.to = null;
      isReading = false;
      isFileRefused = false;
      // By finger the focus lies on the arrow, which is off from now on, but the browser takes it away
      // only afterwards. If the field folded no sooner, the reply above it would slide.
      isHere = Boolean(form?.querySelector('textarea:focus'));
      onsent(sent);
    }
    // Not before: the field of a file goes with it. On a phone the keyboard would come up again.
    if (!isPhone) void focus();
  }

  function throwAway(): void {
    thrown = { body: draft.body, to: draft.to };
    uploads.drop();
    draft.body = '';
    draft.to = null;
    touch();
    void focus();
  }

  function bringBack(): void {
    Object.assign(draft, thrownAway);
    thrown = null;
    isFileRefused = false;
    void focus();
  }

  /** While she reads there is no field that hears it. */
  function press(event: KeyboardEvent): void {
    const isSend = event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.repeat;
    if (!isSend || !isForRead(event, '.post form')) return;
    // Firefox would press the button that has the focus.
    event.preventDefault();
    if (!canSend) return;
    send();
    void focus();
  }
</script>

<svelte:window onkeydown={press} />

<form
  bind:this={form}
  bind:clientWidth={width}
  data-key="r"
  data-drop
  class={{
    left,
    high: draft.body !== '' || thrownAway,
    holds: uploads.list.length > 0,
    open: isOpen,
    narrow: isNarrow,
  }}
  onfocusin={({ target }) => {
    if (target instanceof HTMLTextAreaElement) isHere = true;
  }}
  onfocusout={({ relatedTarget }) => {
    // Choosing a file takes only the window away, and the caret comes back with it.
    const isIn = (node: EventTarget | null) => node instanceof Node && form?.contains(node);
    if (!isIn(relatedTarget) && !isIn(document.activeElement)) isHere = false;
  }}
  onsubmit={(event) => {
    event.preventDefault();
    send();
  }}
  onkeydowncapture={(event) => {
    // A key that is held down is one press: the first one may only wake what was left, and in the
    // empty field it is the one that has sent.
    const isInWords = event.target instanceof HTMLTextAreaElement && draft.body !== '';
    const isLine = isInWords && !event.ctrlKey && !event.metaKey;
    if (event.key !== 'Enter' || !event.repeat || isLine) return;
    event.preventDefault();
    event.stopPropagation();
  }}
  {@attach !isReading && intoWords(() => field?.focus())}
  {@attach hearPress(() => {
    if (left) touch();
  })}
>
  <span class="me"><Bird name={board.me} size={isNarrow ? 28 : 26} /></span>
  <div
    class={{ box: true, reading: isReading, scrolled: isScrolled }}
    bind:clientWidth={boxWidth}
    onscroll={({ currentTarget }) => (isScrolled = currentTarget.scrollTop > 0)}
  >
    {#if isSeveral}
      <span class="measure" aria-hidden="true"><b bind:clientWidth={whereWidth}>{where}</b></span>
    {/if}
    <Text
      bind:this={field}
      bind:text={draft.body}
      bind:isNoteBehind
      {uploads}
      swarm={board.swarm}
      onfiles={addFiles}
      isStuck={isOffline || uploads.isCrowdedOut}
      isSaidBeside
      label={where}
      placeholder={isOpen && draft.to !== null ? 'Reply' : asks}
      note={left}
      {people}
      find={names.find}
      known={(name) => names.exists(name) === true}
      reading={isReading}
      ontouch={() => {
        touch();
        // One Enter too many has only made a line, and is no reason to lose what was thrown away.
        if (draft.body.trim()) thrown = null;
        isFileRefused = false;
      }}
      onsend={send}
    />
  </div>
  {#if draft.to !== null}
    {#if isOpen}<span class="whom">to {answered}</span>{/if}
    <button
      type="button"
      class="close"
      aria-label="Reply to the post instead"
      onmousedown={(event) => event.preventDefault()}
      onclick={() => {
        draft.to = null;
        // The cross goes. On a phone the keyboard would come up unasked.
        if (!isPhone) field?.focus();
      }}
    >
      <Icon name="close" size={isOpen ? 14 : 16} />
    </button>
  {/if}
  {#if draft.body && !left && !isAsSent}
    <button
      type="button"
      class={{ see: true, lit: isPhone && isReading }}
      aria-label={isReading ? 'Write' : 'Read it'}
      disabled={uploads.adding.length > 0}
      onmousedown={keepCaret}
      onclick={() => (isReading ? focus() : (isReading = true))}
    >
      <Icon name={isReading && !isPhone ? 'pen' : 'eye'} size={18} />
    </button>
  {/if}
  {#if board.takesFiles && !left}
    <button
      type="button"
      class="add"
      aria-label="Add a file"
      onmousedown={(event) => event.preventDefault()}
      onclick={() => input?.click()}
    >
      <Icon name="plus" size={18} />
    </button>
    <input
      bind:this={input}
      type="file"
      multiple
      hidden
      onchange={({ currentTarget }) => {
        void addFiles([...(currentTarget.files ?? [])]);
        currentTarget.value = '';
      }}
    />
  {/if}
  <button
    class="send"
    aria-label="Reply"
    disabled={!canSend}
    onmousedown={onlyFirst}
    onclick={onlyFirst}
  >
    <Icon name="send" />
  </button>
  {#if left}
    <p class="foot">
      <span class={{ spoken: isNoteBehind }}>{left}.</span>
      {#if problem && !isComing}<b>{problem}</b>{/if}
      Nobody has seen this. {uploads.list.length ? '' : 'Only this browser has it.'}
      <button type="button" class="away" onclick={throwAway}>Throw it away</button>
    </p>
  {:else if thrownAway}
    <p class="foot thrown" role="status">
      <span>
        Thrown away. <button type="button" onclick={bringBack}>Bring it back</button>
      </span>
      {#if isFileRefused}<b>This server takes no files.</b>{/if}
    </p>
  {:else if problem && !(isCut && board.isOutdated)}
    {const [what, ...how] = $derived(problem.split(/(?<=\.) /))}
    <p class="hint" role="status"><b>{what}</b> {how.join(' ')}</p>
  {:else if draft.body || isOpen || isFileRefused}
    <!-- What stands there with a connection and without one. From her first letter on both have the same
      place, or the field above them would jump under her hand when it goes or comes back. -->
    <div class="either">
      {#if draft.body || !isCut}
        <div class="hint" bind:this={hint} style:visibility={isCut ? 'hidden' : null}>
          <div>
            <p role="status">
              {#if isFileRefused}<b>This server takes no files.</b>{:else}{@render whoIsTold()}{/if}
            </p>
            <p>
              {uploads.list.length
                ? 'Words stay for good, so no secrets. Files stay while there is room.'
                : 'It stays for good, so no secrets.'}
            </p>
          </div>
          {#if isOpen || !uploads.list.length || width >= KEYS_PX}
            <span class="how">{SEND_KEYS}</span>
          {/if}
        </div>
      {/if}
      {#if draft.body || isCut}
        <p class="hint" style:visibility={isCut ? null : 'hidden'}>
          {#if isCut && board.isOutdated}
            <!-- Also if something is wrong with a file: one on its way would seem to go on by itself. -->
            <Outdated unkept={board.unkeptByUpdate} />
          {:else}{why}{/if}
        </p>
      {/if}
    </div>
  {/if}
</form>

{#snippet whoIsTold()}
  {#if written.nobody.length}
    <b>Nobody here is called {written.nobody.join(', ')}.</b>
  {:else if missed}
    <b>{missed} may miss this.</b>
    <button
      type="button"
      class="tell"
      onmousedown={(event) => event.preventDefault()}
      onclick={() => tell(missed)}
    >
      Tell {missed}
    </button>
  {:else if told.length + Number(hasOthers) > mostNames}
    {#each told.slice(0, mostNames) as name, index (name)}
      {index ? ', ' : ''}<b>{name}</b>
    {/each}
    and {told.length - mostNames === 1 && !hasOthers ? 'one other' : 'others'} will be told.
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
    /* 12 further out on both sides than the text above it. */
    margin: 0 max(44px, 50% - 352px) 14px;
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

  .measure {
    position: absolute;
    overflow: hidden;
    width: 0;
    height: 0;
    /* As the field has it. */
    font-kerning: none;
    white-space: nowrap;

    b {
      display: inline-block;
      font-weight: inherit;
    }
  }

  .reading {
    max-height: 220px;

    :global(.markdown > * + *) {
      margin-top: 9px;
    }
  }

  .close,
  .see,
  .add,
  .send {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 8px;
  }

  .close,
  .see,
  .add {
    color: var(--text-3);

    &:hover:enabled {
      background: var(--on);
      color: var(--text-1);
    }
  }

  .see:enabled {
    color: var(--text-2);

    &.lit {
      background: var(--on);
      color: var(--text-1);
    }
  }

  /* With files the text has the whole width, as in the comment. */
  .holds {
    --picture-width: 260px;
    --picture-height: 180px;
    --file-above: 12px;
    --file-below: 12px;
    --remarks-below: 18px;
    --file-facts: flex-start;

    position: relative;

    .box {
      flex-basis: calc(100% - 38px);
      max-height: 372px;
    }

    .box :global(.empty:not(:focus-within, .held)) {
      height: 0;
      margin: 0;

      /* Nothing stands above that it could keep away from, or the file before it does. */
      + :global(*) {
        margin-top: 0;
      }
    }

    .box + button {
      margin-left: auto;
    }

    .hint {
      min-height: 36px;
    }

    p.hint {
      align-items: flex-start;
    }
  }

  /* The signs stand at the right end of the small lines, which grow upwards. */
  .holds:not(.open) {
    .box ~ button {
      order: 1;
    }

    /* Room for three signs: the eye comes while she writes, and nothing moves then. */
    .either,
    .foot {
      flex-basis: calc(100% - 130px);
    }

    .hint {
      flex-basis: calc(100% - 168px);
      margin-top: -4px;
    }

    /* It has just the room it needs, and each browser draws it a little wider or narrower. */
    .hint p + p {
      white-space: nowrap;
    }

    /* Apart from the sentence, or it would read as its next word. */
    .how {
      margin-right: -8px;
      padding-left: 6px;
    }

    .foot {
      display: block;
      margin-top: -4px;
      padding-bottom: 0;
    }

    /* Far from the arrow. */
    .away {
      display: block;
      margin-left: 0;
    }
  }

  .add,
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
      /* A press goes to what is around it, and leads into the words. */
      pointer-events: none;
    }
  }

  .either {
    display: grid;
    flex-basis: 100%;
    align-items: start;

    > * {
      grid-area: 1 / 1;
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
    text-wrap: pretty;

    /* Its two sentences run on, or each would break in a column of its own. */
    &[role='status'] {
      display: block;
    }
  }

  .hint :global(:is(b, button)) {
    color: var(--text-1);
    font-weight: 600;
  }

  /* Only what can be pressed is white. */
  .hint div b {
    color: var(--text-2);
  }

  .tell {
    margin: 0 4px;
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

    b,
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

  /* What comes in beside the offer goes below as a whole if it has no room there. */
  .thrown {
    flex-wrap: wrap;
    gap: 0 12px;

    span {
      display: flex;
      gap: 7px;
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
    margin: 0 max(22px, 50% - 352px) 14px;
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

    .see,
    .add,
    .send {
      width: 36px;
      height: 36px;
    }

    .me {
      margin-top: 4px;
    }

    .how {
      display: none;
    }
  }

  /* What she needs stands in a row of its own below her words. */
  .open {
    row-gap: 0;

    .box ~ button {
      margin-block: 6px 0;
    }

    /* The first of those at the right. */
    .whom + .close + *,
    .box + :not(.whom) {
      margin-left: auto;
    }

    .whom {
      margin: 6px -8px 0 38px;
      color: var(--text-2);
      font-size: 14px;
      line-height: 36px;
    }

    .close {
      width: 24px;
      height: 36px;
    }

    .hint,
    .foot {
      margin-top: 7px;
    }
  }

  .open.narrow {
    column-gap: 10px;
    padding: 10px 10px 9px 12px;

    &,
    &:focus-within {
      box-shadow:
        inset 0 0 0 1px var(--edge-strong),
        0 -14px 22px 6px var(--sheet);
    }

    .me {
      margin-top: 0;
    }

    .box {
      flex: none;
      width: calc(100% - 32px);
      max-height: 146px;
      padding-block: 2px 0;
      line-height: 24px;
    }

    .box:not(.reading) {
      --text-body: var(--text-1);
    }

    .scrolled {
      mask-image: linear-gradient(transparent, #000 20px);
    }

    /* To a thumb each is 44. */
    button {
      position: relative;

      &::after {
        position: absolute;
        inset: -4px;
        content: '';
      }
    }

    /* The signs stand right above it. */
    .tell::after {
      inset: -7px -8px -19px;
    }

    /* Everything said here has the same height, so that the signs above it stay where they are. */
    .hint,
    .foot {
      min-height: 36px;
      margin-left: 38px;
      padding: 0;
      font-size: 13px;
    }

    .add {
      color: var(--text-2);
    }

    .foot:not(.thrown) {
      display: block;
    }

    .thrown {
      align-content: flex-start;

      span {
        display: block;
      }
    }

    .hint {
      align-items: flex-start;

      p {
        display: inline;
      }
    }
  }

  .narrow.holds {
    --file-gap: 16px;
    --picture-width: 120px;
    --picture-height: 96px;

    .box {
      max-height: 372px;
    }

    .hint {
      min-height: 54px;
    }

    /* 44 for a finger, between her words beside the picture and those below it. */
    .box :global(figure) {
      margin-bottom: 12px;
    }

    .box :global(.beside) {
      row-gap: 14px;
    }

    .box :global(figure button::after) {
      inset: -14px -8px -12px;
    }
  }
</style>
