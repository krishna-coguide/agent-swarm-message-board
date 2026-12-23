<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { flushSync, tick, untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { Attachment } from 'svelte/attachments';
  import type { Board } from '../board/board';
  import Icon from '../parts/Icon.svelte';
  import { intoWords } from '../parts/intoWords';
  import { isForInput, SEND_KEYS } from '../parts/keys';
  import { clockOf } from '../parts/age';
  import { lateOf, waitOf } from '../parts/busy';
  import { isRepeated, keepWriting, onlyFirst } from '../parts/double';
  import { commentProblem, titleProblem } from '../parts/limits';
  import { NAME_LETTERS, namesOnly } from '../parts/name';
  import Outdated from '../parts/Outdated.svelte';
  import { reasonOf } from '../parts/refusal';
  import { sleeps } from '../parts/sleeps';
  import { filesProblem } from '../writing/filesProblem';
  import { breakAt, findUnheard, joinAt, readText } from '../writing/marks';
  import { type Brought, isPost as isPostSent, sendWith } from '../writing/sent';
  import Invite from './Invite.svelte';
  import { laidIn, shortened } from './laid';
  import { edgeOf, lettersFor, linesOf } from './letters';
  import type { Morning } from './morning.svelte';
  import Said, { type Note } from './Said.svelte';
  import WithFiles from './WithFiles.svelte';
  import type { Item, Listed } from '../wire';

  type Props = {
    board: Board;
    morning: Morning;
    /** Of the room. */
    width: number;
    isPhone: boolean;
    /** Where the part of the table ends that is his who speaks, if there is room beside it. */
    side: number | null;
    /** The birds make room for what lies below his sentence. */
    isGiving: boolean;
    /** Around what everybody looks at, and around what only she sees so far. */
    lie: Attachment<HTMLElement>;
    lieHers: Attachment<HTMLElement>;
    /** Leads to New post, with what is begun there. */
    onnewpost?: (brought?: Brought) => void;
    /** The height of what was said. */
    above: number;
    /** And of what is written. */
    below: number;
  };
  let {
    board,
    morning,
    width,
    isPhone,
    side,
    isGiving,
    lie,
    lieHers,
    onnewpost,
    above = $bindable(),
    below = $bindable(),
  }: Props = $props();

  let field = $state<HTMLTextAreaElement>();
  let topicField = $state<HTMLTextAreaElement>();
  let button = $state<HTMLButtonElement>();
  // The birds on the phone end at this height, so what is not needed stays free below.
  const spare = $derived(isPhone ? Math.max(0, 157 - above - below) : 0);
  let isAtEnd = $state(true);

  const { said, spoken, sent, others, draft, line, silent, greeting, addressee } =
    $derived(morning);
  /** What stands in the line. */
  const shown = $derived(line || greeting);
  const isPost = $derived(sent ? sent.call.type === 'post' : morning.on === null);
  /** What ends the room stands there last, by itself. */
  const now = $derived(morning.news ?? said.at(-1));
  const before = $derived(morning.news ? undefined : said.at(-2));
  const isAlone = $derived(others.length === 0 && board.busy?.names === 1);
  /** Who was here or spoke before her line was sent. */
  const faster = $derived(now?.author ?? others[0]);
  const arrival = $derived.by(() => {
    if (isPost && line && now) return `${now.author} has posted`;
    return others[0] ? `${others[0]} has joined` : '';
  });
  const isSeated = $derived(morning.birds.length > 2);
  // Whom the line answers changes with the sentence, and with it where her words go: until the one
  // before has sat down it is his.
  const SIT_MS = 170;
  let standing = $state.raw(untrack(() => now));
  $effect(() => {
    const next = now;
    const settle = () => {
      standing = next;
      morning.settle();
    };
    if (!untrack(() => isSeated) || prefersReducedMotion.current) {
      untrack(settle);
      return;
    }
    const timer = setTimeout(settle, SIT_MS);
    return () => clearTimeout(timer);
  });
  const seen = $derived(isSeated ? standing : now);
  const answered = $derived.by(() => {
    const at = spoken.findIndex(({ item }) => item === seen?.item);
    return spoken
      .slice(0, at < 0 ? undefined : at + 1)
      .findLast(({ author }) => author !== board.me);
  });
  const progress = $derived(sent?.state.type);
  const refusal = $derived(sent?.state.type === 'refused' ? sent.state.refusal : null);
  const near = $derived(refusal?.code === 'near_topic' ? refusal.near : null);
  const isFull = $derived(refusal?.code === 'cannot_store');
  /** It has waited, and goes out no more by itself. */
  const isLate = $derived(refusal?.code === 'over_limit');
  /** After the wait it is hers again, and she writes on where it stands. */
  const isLocked = $derived(sent !== null && !isLate);
  /** Another post is begun under New post, and both would become one. */
  const isOtherBegun = $derived(isPost && isLate && draft.changedAt !== null);
  /** Why it waits or has waited, in two lines. */
  const wait = $derived.by((): [string, string] | null => {
    if (!sent) return null;
    const isShort = isPhone && !isPost;
    const whose = { swarm: board.swarm, by: sent.by, isShort, isInRoom: true };
    if (refusal?.code === 'over_limit') return ['Not posted yet.', lateOf(refusal.limit, whose)];
    if (sent.state.type !== 'queued') return null;
    const [why] = waitOf(sent.state, whose);
    const until = clockOf(sent.state.until);
    return sleeps.current
      ? [why, `Come back after ${until} to post it.`]
      : [why, `Keep this page open. It posts after ${until}.`];
  });
  const isEmpty = $derived(line === '');
  /** So high is the place under her words, also when nothing is said there any more: what she has in
   * her hands stays where it is. Until her line is empty. */
  let kept = $derived.by(() => {
    void isEmpty;
    return 0;
  });
  const LINE_PX = 20;
  const TELL_PX = 40;
  /** While it waits and after it: the longest sentence says how high. */
  const keepHeight: Attachment<HTMLElement> = (status) => {
    const watch = new ResizeObserver(() => (kept = Math.max(kept, status.offsetHeight)));
    watch.observe(status);
    return () => watch.disconnect();
  };
  /** The last letter she typed in the topic cannot stand there. */
  let isOdd = $state(false);
  /** She has chosen a topic herself, or taken it away. */
  let hasChosen = $state(false);
  /** Where nobody has posted yet, a hello needs no choice. It is not in the draft, or it would stand
   * under New post too. */
  const given = $derived(
    isPost && !sent && !now && !hasChosen && (shown.trim() || others.length) ? 'hello' : '',
  );
  const topic = $derived(topicOf(sent?.call.type === 'post' ? sent.call : draft) || given);
  const label = $derived.by(() => {
    if (!isPost && addressee) return `Reply to ${addressee}`;
    return `${invitation.name ?? ''}${invitation.words}`;
  });
  /** She has said something to him, and he has not answered. */
  const isGreeted = $derived(
    silent !== null &&
      said.some(({ author, mentions }) => author === board.me && mentions.includes(silent)),
  );
  /** Who has just come. */
  let came = $state<string | null>(null);
  const CAME_MS = 4000;
  // Whoever is there when it is first known has not come just now. As one text: the list is made anew
  // with each word that is said.
  const here = $derived(board.busy ? morning.birds.join(' ') : '');
  let known = untrack(() => here);
  $effect(() => {
    const names = here.split(' ');
    const before = known.split(' ');
    came = (known && names.length > 2 && names.findLast((name) => !before.includes(name))) || null;
    known = here;
    const timer = setTimeout(() => (came = null), CAME_MS);
    return () => clearTimeout(timer);
  });
  /** What stands at the right of a sentence, where the phone has "Let others in" otherwise. */
  const note = $derived.by((): Note | null => {
    const answer = morning.waiting.at(-1);
    if (answer) return { type: 'waiting', name: answer.author };
    if (addressee && addressee !== now?.author) return { type: 'addressee', name: addressee };
    const joined = silent ?? morning.coming ?? came;
    return joined && joined !== now?.author ? { type: 'joined', name: joined } : null;
  });
  const invitation = $derived.by((): { name?: string; words: string } => {
    if (isPost) return { words: others.length ? 'Say hello' : 'Say the first thing' };
    if (answered && seen && seen.author !== board.me) {
      return { words: `Reply to ${answered.author}` };
    }
    if (others[0] && !morning.heard.some(({ author }) => author !== board.me)) {
      return { name: others[0], words: ` has joined${isGreeted ? '' : '. Say hello'}` };
    }
    return { words: others.length ? 'Reply' : 'Say more' };
  });
  const letters = $derived(lettersFor(shown || invitation.words, { width, isPhone }));
  const uploads = $derived(morning.on === null ? null : board.uploads(morning.on));
  /** Files are being read for the line, which may hold none yet, or none any more. `uploads` alone
   * does not say so: there each is done a moment before its line stands here. */
  let isAdding = $state(false);
  let withFiles = $state<WithFiles>();
  /** Files stand in the line, with her words beside the first one. */
  const holds = $derived(!isPost && (isAdding || morning.holdsFiles) ? morning.on : null);
  const edge = $derived(edgeOf(width));
  /** Hers lies beside the sentence, and her words stay in the line. */
  const isApart = $derived(holds !== null && side !== null);
  const GAP = 24;
  const ROOMY = 500;
  /** Of the room at the right. */
  const beside = $derived(side === null ? null : width - side - GAP - edge);
  /** What he says, and what lies there. Beside the large seat there is room for less. Hers lies
   * beside his where both fit, and takes its place where they do not. */
  const layOut = (item: Item | Listed) => {
    const laid = side === null ? laidIn(item) : shortened(laidIn(item));
    const isLying = laid.files.length > 0 || laid.text !== '';
    const isHidden = holds !== null && (beside === null || beside < ROOMY);
    return {
      laid,
      side: isLying || isApart ? side : null,
      isHidden: isLying && isHidden,
      isLying,
    };
  };
  const OTHER = 280;
  /** The height of what is remarked about her files. */
  let warned = $state(0);
  const hersAt = $derived.by(() => {
    if (!isApart || side === null || !now) return null;
    const { isLying, isHidden } = layOut(now);
    return side + GAP + (isLying && !isHidden ? OTHER : 0);
  });
  /** Sentence and line go to the left for it, once the one before has sat down. */
  const mine = $derived(seen ? layOut(seen).side : null);
  let isFileRefused = $state(false);
  const problem = $derived.by(() => {
    if (isPost) return titleProblem(line);
    if (sent || !uploads) return null;
    return commentProblem(line) ?? filesProblem(uploads, board);
  });
  /** Whom she calls by name without an `@`, or has not named at all though nobody else is here, and
   * where it is missing. An answer tells all who have spoken here. */
  const unheard = $derived.by(() => {
    // Beside a picture that is only shown, and tells nobody.
    if (sent || problem || (greeting && holds === null) || board.offlineSince !== null) return null;
    const isToldAnyway = (name: string) => !isPost && spoken.some(({ author }) => author === name);
    const called = findUnheard(
      line,
      others.filter((name) => !isToldAnyway(name)),
    );
    if (called) return { ...called, words: `@${called.name}` };
    if (!silent || readText(line).names.includes(silent)) return null;
    return { name: silent, start: 0, end: 0, words: `@${silent}, ` };
  });
  const isUnsure = $derived(progress === 'unconfirmed' || progress === 'waiting');
  const isOffline = $derived(!sent && !problem && line !== '' && board.offlineSince !== null);
  /** Only loading the page again helps, whatever else could be said. */
  const isOutdated = $derived(board.isOutdated && line !== '');
  /** Her answer waits at the upper edge of its button, and what is said about it has the place below
   * from the start: so nothing in the room moves while she waits. */
  const isHeld = $derived(
    !isPost &&
      (holds === null || isApart) &&
      (sent ||
        kept ||
        unheard ||
        isOffline ||
        isOutdated ||
        (!isApart && (isFileRefused || problem))),
  );
  let topicWidth = $state(0);
  // The sides of the table, the gaps, and the button.
  const AROUND_PX = 58 + 32 + 100;
  /** What the longest of the sentences needs that can stand between the topic and the button. */
  const wordsPx = $derived(
    unheard
      ? 150 + 15 * unheard.name.length
      : Math.max(270, 200 + 8 * Math.max(board.swarm.length, board.me.length)),
  );
  const isTight = $derived(
    isPost && (mine ?? Math.min(width, 640)) - topicWidth < AROUND_PX + wordsPx,
  );
  /** On the phone it does not fit beside what else stands there. */
  const isWordy = $derived(
    !isOutdated &&
      (isPhone
        ? unheard || wait || kept > 0 || (isPost && (problem || (refusal && !isFull)))
        : (isTight && (unheard || wait)) || (isPost && kept > LINE_PX)),
  );
  const LONG_LINE = 500;
  /** Only the short words fit beside the button. */
  const isNarrow = $derived(isPhone || (mine !== null && mine < LONG_LINE));
  /** What is said takes the place of the topic. */
  const isTopicOut = $derived(near || isUnsure || (isPhone && (isFull || isOutdated)));
  const ROOM_BESIDE_PX = 410;
  /** What stands in the topic while it is empty. A tap marks the whole name, so a letter that cannot
   * stand there often leaves it empty, and on a small phone nothing fits beside it. */
  const unnamed = $derived(
    isPhone && isOdd && width < ROOM_BESIDE_PX ? NAME_LETTERS : 'Name a topic',
  );
  /** More than the name of somebody. */
  const hasWords = $derived(holds !== null || line.replace(/^\s*@[a-z0-9-]+,?/, '').trim() !== '');
  const canSend = $derived(
    !sent &&
      hasWords &&
      !problem &&
      board.offlineSince === null &&
      // What else is in the draft would be lost.
      (!isPost || (topic !== '' && draft.body === '')),
  );

  /** As it is. Sent without a connection, nobody would know any more that it is not there. */
  const canGoAgain = $derived(isLate && board.offlineSince === null);

  function topicOf(of: { topics: readonly string[]; new_topics: readonly string[] }): string {
    return of.topics[0] ?? of.new_topics[0] ?? '';
  }

  function write(next: string): void {
    isFileRefused = false;
    if (!isPost) writeAnswer(morning.ownOf(next));
    // There she sees both, what has waited first.
    else if (isOtherBegun) onnewpost?.();
    else {
      const own = morning.ownOf(next.replaceAll(/\s*\n\s*/g, ' '));
      if (regain()) draft.title = own;
    }
  }

  function writeAnswer(next: string): void {
    const before = line;
    const letter = sent;
    if (!regain()) return;
    // What was begun elsewhere meanwhile stands below it now.
    const rest = sent === letter ? '' : draft.body.slice(before.length);
    begin();
    draft.body = next ? next + rest : rest.trimStart();
    if (rest) void keepCaret();
  }

  /** Svelte puts her behind what has come below her words, if she stood at their end. */
  async function keepCaret(): Promise<void> {
    const area = document.activeElement;
    if (!(area instanceof HTMLTextAreaElement)) return;
    const { selectionStart } = area;
    // Svelte itself waits for the first.
    await tick();
    await tick();
    area.setSelectionRange(selectionStart, selectionStart);
  }

  /** With the first change what has waited is a draft again. False if another tab has posted it or
   * thrown it away: what stands there now is another text, and is not to be changed. */
  function regain(): boolean {
    if (!sent || !isLate) return true;
    const { call } = sent;
    sent.takeBack();
    draft.look();
    const isHers = call.type !== 'post' || draft.title === call.title;
    return isHers && draft.body.startsWith(call.body);
  }

  /** Whom it answers stays as it was at the first letter or file, whoever says something meanwhile.
   * This is asked with each change, and other fields ask only once, as they open. `isAdding` lasts
   * until the line of the file stands here, and `uploads` knows of it also if she was away. */
  function begin(): void {
    if (draft.body || isAdding || uploads?.isAdding) return;
    draft.to = answered?.kind.type === 'comment' ? answered.item : null;
  }

  async function change(): Promise<void> {
    const isMixed = isPost && draft.changedAt !== null;
    sent?.takeBack();
    if (isMixed) return onnewpost?.();
    await tick();
    focus();
  }

  function focus(): void {
    if (withFiles) withFiles.focus();
    else field?.focus();
  }

  async function addFiles(chosen: File[], at?: number): Promise<void> {
    if (isOtherBegun) return onnewpost?.({ files: chosen, line: field });
    flushSync(regain);
    if (!board.takesFiles) isFileRefused = true;
    else if (isPost) {
      // A first sentence has no room for them, and New post has. She goes there at once: some pictures
      // are made anew first, and by then she is in the middle of a word.
      onnewpost?.({ files: chosen, line: field });
    } else {
      if (holds === null) begin();
      // Another field takes the place of the line at once, or her next letters would fall on nothing.
      const { selectionStart = 0, selectionEnd = 0 } = field ?? {};
      const isWriting = holds === null && field === document.activeElement;
      flushSync(() => (isAdding = true));
      if (isWriting) {
        focus();
        const next = document.activeElement;
        if (next instanceof HTMLTextAreaElement)
          next.setSelectionRange(selectionStart, selectionEnd);
      }
      await withFiles?.enclose(chosen, at);
      // Others may still be read, and she can have taken out all that lay there.
      isAdding = uploads?.isAdding ?? false;
    }
  }

  /** What the line holds takes its files itself. */
  function takeFiles(event: Event, from: DataTransfer | null): void {
    const chosen = [...(from?.files ?? [])];
    // Cells of a spreadsheet come as a picture too, and there the words count.
    if (holds !== null || isLocked || !chosen.length || from?.getData('text/plain')) return;
    event.preventDefault();
    void addFiles(chosen);
  }

  /** Puts in what is missing, and she goes on where she was. */
  function tell({ start, end, words }: NonNullable<typeof unheard>): void {
    if (withFiles) withFiles.insert(start, start === end ? words : '@');
    if (!field) return;
    const { selectionStart, selectionEnd } = field;
    const moved = (place: number) => (place < end ? place : place + words.length - (end - start));
    field.focus();
    field.setSelectionRange(start, end);
    // Outdated, but nothing else keeps what was typed before within reach of Ctrl+Z.
    document.execCommand('insertText', false, words);
    field.setSelectionRange(moved(selectionStart), moved(selectionEnd));
  }

  /** The same words once more, where there is nothing to change. */
  function retry(): void {
    sent?.retry();
    focus();
  }

  /** Nothing was stored, because the topic is nearly like another one. She chooses, and it goes. */
  function sendIn(topics: { topics: string[]; new_topics: string[] }): void {
    if (!sent || !isPostSent(sent)) return;
    sendWith(board, sent, topics);
    focus();
  }

  function send(event: Event): void {
    event.preventDefault();
    if (canGoAgain) return retry();
    if (sent || draft.look()) return;
    if (canSend) isFileRefused = false;
    else withFiles?.showBlocking();
    if (canSend && isWordy) kept ||= unheard && isPost ? TELL_PX : LINE_PX;
    if (!line.trim()) focus();
    else if (isPost && !topic) topicField?.focus();
    else if (canSend && isPost) {
      const topics = topicOf(draft) ? [...draft.topics] : [given];
      const new_topics = [...draft.new_topics];
      board.send(
        { type: 'post', title: draft.title.trim(), body: '', topics, new_topics, files: [] },
        null,
      );
      Object.assign(draft, { title: '', topics: [], new_topics: [] });
    } else if (canSend && morning.on !== null) {
      board.send(
        {
          type: 'comment',
          to: draft.to ?? morning.on,
          body: draft.body,
          files: uploads?.attached ?? [],
        },
        morning.on,
      );
      uploads?.startAnew();
      Object.assign(draft, { body: '', to: null });
    }
    focus();
  }

  /** A post stays for good, so a mere Enter only goes on: to the topic, and from there to the
   * button. */
  function press(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || isForInput(event)) return;
    if (event.ctrlKey || event.metaKey) send(event);
    else if (event.target === topicField) {
      event.preventDefault();
      if (topic) button?.focus();
    } else if (event.target === field && isPost) {
      event.preventDefault();
      if (line.trim()) topicField?.focus();
    }
  }

  function ignoreHeld(event: KeyboardEvent): void {
    if (event.repeat && event.key === 'Enter') event.preventDefault();
  }

  /** As in Text.svelte: lines that stand under each other here also do once they are drawn. */
  function breakLine(event: InputEvent & { currentTarget: HTMLTextAreaElement }): void {
    if (isPost || event.isComposing) return;
    const { value, selectionStart: start, selectionEnd: end } = event.currentTarget;
    const isBack = event.inputType === 'deleteContentBackward' && start === end;
    const edit =
      event.inputType === 'insertLineBreak'
        ? breakAt(value, start, end)
        : isBack
          ? joinAt(value, start)
          : null;
    if (!edit) return;
    event.preventDefault();
    event.currentTarget.setSelectionRange(edit.start, edit.end);
    // As in `tell`.
    document.execCommand(edit.words ? 'insertText' : 'delete', false, edit.words);
  }

  const topicOnly = namesOnly((name, odd) => {
    isOdd = odd;
    if (isOtherBegun) return onnewpost?.();
    if (!regain()) {
      // It can be the same as before, and then nobody else takes her letter out.
      if (topicField) topicField.value = topic;
      return;
    }
    hasChosen = true;
    Object.assign(draft, { topics: name ? [name] : [], new_topics: [] });
  });

  /** Her first letter takes the place of the whole name. */
  function markAll(area: HTMLTextAreaElement): void {
    area.select();
    const { value } = area;
    // With Tab, WebKit puts its own caret as soon as this has returned. By then she can have written or
    // gone on, and in Chromium it would take the focus back.
    setTimeout(() => {
      if (area.value === value && document.activeElement === area) area.select();
    });
  }

  /** The first press only leads there: WebKit would put its caret once the button is let go. The next
   * one puts the caret where it is. */
  function onlyLead(event: MouseEvent & { currentTarget: HTMLTextAreaElement }): void {
    if (document.activeElement === event.currentTarget) return;
    event.preventDefault();
    event.currentTarget.focus();
  }

  const follow: Attachment<HTMLTextAreaElement> = (area) => {
    area.focus({ preventScroll: true });
    area.setSelectionRange(area.value.length, area.value.length);
    const look = () => {
      isAtEnd = area.selectionStart === area.value.length;
    };
    document.addEventListener('selectionchange', look);
    return () => document.removeEventListener('selectionchange', look);
  };
</script>

<div class="table" {@attach keepWriting}>
  <form
    data-drop
    class={{
      reply: !isPost,
      quiet: progress === 'queued',
      held: isHeld,
      wordy: isWordy,
      holds: holds !== null && !isApart,
      apart: isApart,
      left: mine,
    }}
    style:--table-air="{edge}px"
    style:--hers={hersAt && `${hersAt}px`}
    style:--warned="{isApart ? warned : 0}px"
    style:width={mine && `${mine}px`}
    style:margin-bottom="{spare}px"
    onsubmit={send}
    onpaste={(event) => takeFiles(event, event.clipboardData)}
    ondragover={(event) => event.dataTransfer?.types.includes('Files') && event.preventDefault()}
    ondrop={(event) => takeFiles(event, event.dataTransfer)}
    {@attach intoWords(focus)}
  >
    <!-- Who comes is said here, always in the same place: after her own post nothing else tells it. -->
    <p class="heard" role="status">{arrival}</p>
    <div class="head" style:height={above ? `${above}px` : null}>
      <div class="said" aria-live="polite" bind:offsetHeight={above}>
        {#if isPost}
          <p class="who" aria-live="off">
            <span class="names">
              <span class="whose">
                {#if !others.length || shown}
                  <b>{board.me}</b>{#if isAlone}, the first one here{/if}
                {:else}
                  <b>{others[0]}</b> has joined
                {/if}
              </span>
              {#if shown && faster}
                <span class="note"><b>{faster}</b> has {now ? 'posted' : 'joined'}</span>
              {/if}
            </span>{#if shown && faster && !line}<span class="hello">. Say hello</span>{/if}
          </p>
        {:else if now}
          <Said
            {board}
            {now}
            {...layOut(now)}
            {isGiving}
            {lie}
            {before}
            topic={morning.topic}
            {note}
            onhear={() => morning.hear()}
            isUngreeted={silent !== null && line === '' && !isGreeted}
            {isSeated}
            isBrief={holds !== null && !isApart}
            isShared={isApart}
            {width}
            {isPhone}
          />
        {/if}
      </div>
    </div>
    {#if isPhone}
      <!-- Only the button gives way: what it has opened stays until she closes it. -->
      <div
        class={{
          invite: true,
          away: isPost ? shown && faster : note,
          beside: note?.type === 'addressee',
        }}
      >
        <Invite swarm={board.swarm} />
      </div>
    {/if}
    <div class={{ own: true, idle: !shown }} style:height={below ? `${below}px` : null}>
      <div class="write" bind:offsetHeight={below}>
        {#if holds !== null}
          <WithFiles
            bind:this={withFiles}
            {board}
            on={holds}
            {draft}
            {sent}
            {isLocked}
            onwrite={writeAnswer}
            {isApart}
            lie={lieHers}
            bind:warned
            people={others}
            {label}
            onsend={() => button?.click()}
            onfiles={addFiles}
          />
        {:else}
          <!-- The copy has the height of the text, and the field takes it. -->
          <div
            class="line"
            style:--letter-size="{letters.size}px"
            style:--letter-line="{letters.line}px"
            style:--letter-track="{letters.track}em"
          >
            <div class="copy" aria-hidden="true">
              {#each readText(shown).lines as pieces, row (row)}{row
                  ? '\n'
                  : ''}{#each pieces as { text, name }, at (at)}{#if name}<span class="at">
                      @
                    </span>{text.slice(
                      1,
                    )}{:else}{text}{/if}{/each}{/each}{#if isAtEnd && !isLocked}<i
                ></i>{/if}{#if !shown}<span class="invitation">
                  {#if invitation.name}<b>{invitation.name}</b>{/if}{invitation.words}
                </span>{/if}&#8203;
            </div>
            <textarea
              rows="1"
              class={{ end: isAtEnd }}
              aria-label={label}
              readonly={isLocked}
              bind:this={field}
              bind:value={() => shown, write}
              onkeydown={press}
              onbeforeinput={breakLine}
              {@attach follow}></textarea>
          </div>
        {/if}
        <div class={{ foot: true, low: letters.size < 46 && !isPhone, near }}>
          {#if isPost && (shown || others.length) && !isTopicOut}
            <label
              class={{ topic: true, named: topic, sending: isLocked }}
              bind:offsetWidth={topicWidth}
            >
              <Icon name="hash" />
              <!-- The copy makes the field as wide and as high as the name, and is seen while she writes
                   elsewhere: a field has no dots. -->
              <span aria-hidden="true">
                {#each isPhone ? linesOf(topic, width) : [topic] as part, at (at)}
                  <span>{part || unnamed}</span>
                {/each}
              </span>
              <textarea
                rows="1"
                cols="1"
                enterkeyhint="next"
                aria-label="Topic"
                placeholder={unnamed}
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                readonly={isLocked}
                value={topic}
                onkeydown={press}
                onmousedown={onlyLead}
                onfocus={({ currentTarget }) => markAll(currentTarget)}
                onblur={() => (isOdd = false)}
                bind:this={topicField}
                {@attach topicOnly}></textarea>
            </label>
          {/if}
          <p
            class={{ status: true, two: wait, below: !isPost && (wait || kept > LINE_PX) }}
            role="status"
            style:min-height={kept && (isWordy || isHeld) ? `${kept}px` : null}
            {@attach wait && (isWordy || isHeld) ? keepHeight : null}
          >
            {#if isOutdated}
              <Outdated
                unkept={board.unkeptByUpdate}
                kept={isPhone ? 'It is kept here.' : undefined}
              />
            {:else if near}
              <b>Did you mean #{near.name}?</b> It has {near.posts}
              {near.posts === 1 ? 'post' : 'posts'}.
            {:else if wait}
              <b>{wait[0]}</b> <span>{wait[1]}</span>
            {:else if sent && refusal}
              {#if !isPhone || !isFull}<b>Not posted.</b>{/if}
              {reasonOf(refusal, board.swarm, sent)}
            {:else if isUnsure}
              <b>Not confirmed.</b>
              {#if !isNarrow}It may be there already.{/if}
              {#if isPost && !isPhone}<br />{/if}
              Retrying is safe.
              {#if isPost && !isPhone}It will never be there twice.{/if}
            {:else if isFileRefused}
              This server takes no files.
            {:else if problem}
              {problem}
            {:else if isOffline && board.isCrowded}
              <b>Open ten times.</b> Close one{isNarrow ? '.' : ', it is kept here.'}
            {:else if isOffline}
              <b>No connection.</b>
              <span>{isNarrow ? 'It' : 'Go on writing, it'} is kept here.</span>
            {:else if isOdd}
              <!-- Each part shows if it fits whole. -->
              <span class="fits"><span>{NAME_LETTERS}</span><span>, nothing else.</span></span>
            {:else if unheard}
              <b>{unheard.name} may miss this</b>
            {:else if holds !== null}
              <span class="keeps">
                <span>Words stay for good, so no secrets.</span>
                <span>Files stay while there is room.</span>
              </span>
            {:else if isPost && !shown && !others.length}
              <span class="hint">
                <span>A hello is enough.</span> <span>The next one will find it.</span>
              </span>
            {/if}
          </p>
          {#if unheard}
            <button
              type="button"
              class="tell"
              onmousedown={(event) => event.preventDefault()}
              onclick={() => tell(unheard)}
            >
              Tell {unheard.name}
            </button>
          {/if}
          {#if near}
            <button
              type="button"
              class="send other"
              disabled={board.offlineSince !== null}
              onclick={() => sendIn({ topics: [], new_topics: [topic] })}
            >
              Post in #{topic}
            </button>
            <button
              type="button"
              class="send ready"
              disabled={board.offlineSince !== null}
              onclick={() => sendIn({ topics: [near.name], new_topics: [] })}
            >
              Post in #{near.name}
            </button>
          {:else if isFull}
            <button
              type="button"
              class="send ready"
              disabled={board.offlineSince !== null}
              onclick={retry}
            >
              Retry
            </button>
          {:else if refusal && !isLate}
            <button type="button" class="send ready" onclick={change}> Change it </button>
          {:else if progress === 'queued'}
            <!-- It and Post stand in the same place, one after the other. The second half of a press on
                 one is not meant for the other. -->
            <button
              type="button"
              class="send other"
              onclick={() => {
                if (!isRepeated()) void change();
              }}
              onkeydown={ignoreHeld}
            >
              Take back
            </button>
          {:else if sent && isUnsure}
            <button
              type="button"
              class={{
                send: true,
                ready: progress === 'unconfirmed' && board.offlineSince === null,
              }}
              onclick={retry}
            >
              Retry
            </button>
          {:else}
            {#if canSend && !isPhone && !unheard && !isOdd && !isOutdated && !isHeld}
              <span class="how">{SEND_KEYS}</span>
            {/if}
            <button
              bind:this={button}
              class={{ send: true, ready: canSend || canGoAgain }}
              onmousedown={(event) => event.preventDefault()}
              onclick={onlyFirst}
              onkeydown={ignoreHeld}
            >
              {isPost ? (isLocked ? 'Posting' : 'Post') : isLocked ? 'Replying' : 'Reply'}
            </button>
          {/if}
        </div>
      </div>
    </div>
  </form>
</div>

<style>
  .table {
    /* By night a little lighter than elsewhere: the ground is darker here. */
    --line: light-dark(#00000012, #ffffff14);

    position: absolute;
    right: var(--table-side, calc(50% - 320px));
    bottom: 0;
    left: var(--table-side, calc(50% - 320px));
    border-radius: 36px 36px 0 0;
    transition: 0.25s ease-in-out;
    transition-property: right, left;
    background: var(--ground);
    /* The room's edge ends where the table begins: there it is the page itself. */
    box-shadow: 0 8px var(--ground);

    /* The table grows out of the edge of the page. */
    &::before,
    &::after {
      position: absolute;
      bottom: 0;
      width: 28px;
      height: 28px;
      box-shadow: inherit;
      content: '';
    }

    &::before {
      left: -28px;
      background: radial-gradient(circle at 0 0, transparent 27.5px, var(--ground) 28.5px);
    }

    &::after {
      right: -28px;
      background: radial-gradient(circle at 100% 0, transparent 27.5px, var(--ground) 28.5px);
    }
  }

  form {
    max-width: 640px;
    margin: 0 auto;
    padding: 25px 26px 22px 32px;
  }

  /* He sits at the left, and what he has laid there lies beside it. */
  .left {
    max-width: none;
    margin: 0;
    padding-right: 0;
    padding-left: var(--table-air);
  }

  /* When somebody answers, the head of the table goes up and its foot stays. What she writes has its
   * height at once. */
  .own {
    display: grid;
    align-items: end;
  }

  .head,
  .idle {
    transition: height 0.5s cubic-bezier(0.65, 0, 0.35, 1);
  }

  .said,
  .write {
    display: flow-root;
  }

  b {
    color: var(--text-1);
    font-weight: 650;
  }

  /* As in Said.svelte. */
  .who {
    display: flex;
    flex-wrap: wrap;
    height: 1lh;
    overflow-y: clip;
    font-size: 15px;
    font-weight: 500;
    line-height: 22px;
    white-space: pre;
  }

  .names {
    display: grid;
    flex: auto;
    grid-template-columns: minmax(0, auto) 1fr minmax(0, auto);
    min-width: 0;
  }

  .hello {
    margin: 0 6px 0 -6px;
  }

  .whose {
    display: flex;
    min-width: 0;
  }

  .note {
    display: flex;
    grid-column: 3;
    margin: 0 6px 0 12px;
  }

  .whose > b,
  .note > b {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* For screen readers. */
  .heard {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .line {
    display: grid;
    margin: 4px 6px 0 0;
    font-size: var(--letter-size);
    letter-spacing: var(--letter-track);
    line-height: var(--letter-line);
  }

  .copy,
  .line textarea {
    grid-area: 1 / 1;
    min-height: 54px;
    color: var(--text-1);
    font-weight: 600;
    letter-spacing: inherit;
    line-height: inherit;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  /* It is out of her hands for now. */
  .quiet .line textarea {
    color: var(--text-3);
  }

  .quiet .own :global(.files) {
    --text-body: var(--text-3);
  }

  .copy {
    color: transparent;

    i {
      display: inline-block;
      width: 3px;
      height: 0.92em;
      margin-right: -3px;
      border-radius: 2px;
      background: var(--text-1);
      vertical-align: -0.16em;
      animation: blink 1.06s step-end infinite;
    }
  }

  /* Quieter than her words, which the field itself shows: it lies over the one there. */
  .at {
    position: relative;
    z-index: 1;
    background: var(--ground);
    color: var(--text-3);
    pointer-events: none;
  }

  .invitation {
    margin-left: 7px;
    /* By day the grey of small text would read as already said. */
    color: light-dark(color-mix(in srgb, var(--text-1) 45%, var(--ground)), var(--text-3));

    b {
      font-weight: inherit;
    }
  }

  textarea {
    overflow: hidden;
    resize: none;

    &:focus-visible {
      outline: 0;
    }

    &.end {
      caret-color: transparent;
    }
  }

  .line:not(:focus-within) i {
    visibility: hidden;
  }

  .foot {
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 40px;
    /* Smaller letters stand higher, and the foot keeps clear of them. */
    margin-top: 5px;
  }

  .foot.low {
    margin-top: 13px;
  }

  /* What is said has a line of its own above the topic and the button, with what helps at its right. */
  .wordy .foot {
    flex-wrap: wrap;
    gap: 4px 8px;

    &::before {
      flex-basis: 100%;
      content: '';
    }

    .status {
      flex: 1;
      /* In the middle of the place it keeps, as the button beside it. */
      align-content: center;
      order: -2;
    }

    .tell {
      order: -1;
    }
  }

  .hint {
    display: block;
    margin-bottom: 2px;
    color: var(--text-3);
    font-size: 16px;
    line-height: 24px;
  }

  .status {
    b,
    :global(b) {
      font-weight: 600;
    }

    &.two > * {
      display: block;
      text-wrap: balance;
    }

    /* Breaks between the two sentences if at all. */
    > span,
    .keeps > span {
      display: inline-block;
    }

    &:has(> .fits) {
      flex: 1;
      min-width: 0;
    }

    /* What has no room goes to a second row, and that is not shown. */
    > .fits {
      display: flex;
      flex-wrap: wrap;
      overflow: hidden;
      height: 20px;
      line-height: 20px;
      white-space: nowrap;

      &::before {
        width: 1px;
        height: 20px;
        content: '';
      }
    }

    /* Where only loading the page again helps, that button stands in the place of hers. */
    &:has(:global(button)) {
      display: contents;

      :global(button) {
        margin-left: auto;
      }

      ~ .send {
        display: none;
      }
    }
  }

  .topic {
    display: grid;
    flex: none;
    grid-template-columns: 16px auto;
    gap: 7px;
    padding: 10px 16px 10px 12px;
    border-radius: 10px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    font-weight: 500;
    line-height: 20px;
    cursor: text;

    > :global(svg) {
      margin-top: 2px;
    }

    &.named {
      color: var(--text-1);
    }

    &.sending {
      opacity: 0.6;
    }

    > span,
    textarea {
      grid-area: 1 / 2;
      min-width: 0;
    }

    > span > span {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: pre;
    }

    &:focus-within > span {
      visibility: hidden;
    }

    textarea {
      width: 100%;
      outline: 0;
      caret-color: var(--text-1);
      overflow-wrap: normal;
      text-wrap: balance;

      &::placeholder {
        color: var(--text-2);
        opacity: 1;
      }

      &:not(:focus),
      &:not(:focus)::placeholder {
        color: transparent;
      }
    }
  }

  .tell,
  .status :global(button) {
    flex: none;
    height: 40px;
    padding: 0 14px;
    border-radius: 10px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-weight: 500;

    &:hover {
      background: var(--hover);
    }
  }

  .send {
    flex: none;
    height: 40px;
    margin-left: auto;
    padding: 0 18px;
    border-radius: 10px;
    background: var(--line);
    color: var(--text-3);
    font-weight: 600;

    &.ready {
      background: var(--new);
      color: var(--on-new);
    }

    &:disabled {
      background: var(--line);
      color: var(--text-3);
    }
  }

  .how {
    margin-left: auto;
    color: var(--text-3);
    font-size: 13px;

    + .send {
      margin-left: 0;
    }
  }

  /* Two buttons, and the names of topics can be long. */
  .near {
    flex-wrap: wrap;
    gap: 8px;

    .status {
      flex: 1 1 200px;
    }

    .send {
      overflow: hidden;
      max-width: 100%;
      margin: 0;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .other {
    color: var(--text-1);
  }

  .reply {
    padding-bottom: 19px;

    .write {
      display: grid;
      grid-template-columns: 1fr auto auto;
      align-items: end;
      padding-top: 15px;
      border-top: 1px solid var(--line);
    }

    .said {
      padding-bottom: 20px;

      &:has(:global(:is(.before, .lone))) {
        padding-bottom: 35px;
      }

      &:has(:global(.lies)) {
        padding-bottom: 16px;
      }

      &:has(:global(.aside)) {
        padding-bottom: 0;
      }
    }

    .line {
      overflow-y: auto;
      max-height: 168px;
      margin: 0 6px 0 0;
      font-size: 17px;
      letter-spacing: normal;
      line-height: 24px;
      scrollbar-width: thin;
    }

    .copy,
    textarea {
      min-height: 0;
      padding: 8px 0;
      font-weight: 500;
    }

    .copy i {
      width: 2px;
      height: 20px;
      margin-right: -2px;
      vertical-align: -4px;
    }

    .invitation {
      margin-left: 5px;
      color: var(--text-3);

      b {
        font-weight: 650;
      }
    }

    .foot {
      display: contents;
    }

    .status {
      display: none;
    }

    .send {
      font-size: 17px;
    }

    .how {
      margin-right: 14px;
      line-height: 40px;
    }

    &.holds {
      padding-bottom: 32px;

      .said {
        padding-bottom: 12px;
      }

      .write {
        gap: 0;
        padding-top: 15px;
      }

      .status {
        display: block;
        align-self: center;
        font-size: 13px;
        line-height: 18px;
      }

      .how,
      .tell,
      .send {
        margin: 0 0 0 14px;
      }

      .how {
        display: none;
      }
    }

    /* What she shows lies at the right, and what is said about it below that. */
    &.apart {
      --short: max(0px, var(--warned) - 44px);
      --below-hers: calc(193px - var(--short));

      .how {
        display: none;
      }

      /* After a wait its place in the line is kept, and this stands below the picture all the same. */
      &:not(.held) .status,
      &.held .keeps {
        position: absolute;
        top: var(--below-hers);
        left: var(--hers);
        display: block;
        width: 240px;
        font-size: 13px;
        line-height: 18px;
      }

      /* What lies there is no picture, or one that is gone. */
      &:has(:global([data-front='row'])) {
        --below-hers: 88px;
      }

      &:has(:global([data-front='name'])) {
        --below-hers: 60px;
      }

      /* A remark about one of them has the same place, and goes first. */
      &:has(:global(.files > .remarks > p)) .keeps,
      &:not(.held, :has(.keeps)) :global(.files > .remarks) {
        display: none;
      }
    }

    /* Her line and what is said about it are as high together as the button beside them. */
    &.held {
      .write {
        column-gap: 16px;
        grid-auto-flow: column;
        grid-template-columns: 1fr;
      }

      .line {
        grid-row: 1;
        margin: 0;
        line-height: 22px;
      }

      .copy,
      textarea {
        padding: 0;
      }

      /* The field with what she shows beside the sentence. */
      .write :global(.files) {
        grid-row: 1;
        padding: 0;
        line-height: 22px;
      }

      .status {
        display: block;

        &:has(:global(button)) {
          display: contents;
        }
      }

      .status,
      .status > :global(span) {
        grid-row: 2;
        min-height: 20px;
        margin-bottom: -2px;
      }

      .two > span {
        margin-bottom: 0;
      }

      /* Two sentences keep off her words. */
      .below {
        margin-top: 8px;
      }

      .tell,
      .send,
      .status > :global(button) {
        grid-row: 1 / span 2;
      }
    }
  }

  /* There the sentence and both buttons have no room in one line. */
  @container (max-width: 560px) {
    .near .status {
      flex-basis: 100%;
    }
  }

  /* In a narrow room the table takes all of its width. */
  @container (max-width: 695px) {
    .table {
      right: 0;
      left: 0;

      &::before,
      &::after {
        display: none;
      }
    }
  }

  :global([data-width='phone']) {
    .table {
      border-radius: 30px 30px 0 0;
      box-shadow: none;
    }

    form {
      width: auto;
      padding: 20px 20px 14px;
    }

    /* What is said there lies below it. */
    .invite {
      position: absolute;
      top: 20px;
      right: 20px;
      pointer-events: none;

      > :global(*) {
        pointer-events: auto;
      }
    }

    .away > :global(button) {
      visibility: hidden;
    }

    /* Below the small line whom she answers has a row of its own. That line is inert as it goes. */
    .head:has(:global(.before:not([inert]))) + .beside > :global(button) {
      visibility: visible;
    }

    .who {
      line-height: 21px;

      &:not(:has(.note)) {
        padding-right: 120px;
      }
    }

    .note {
      margin-right: 0;
    }

    .hello {
      margin: 0;
    }

    form:not(.reply) {
      .line {
        margin: 8px 0 0;
      }

      .copy,
      .line textarea {
        min-height: 46px;
      }

      .foot {
        min-height: 44px;
        margin-top: 12px;
      }

      /* Nobody loses his beak to a line more. */
      &.wordy .foot {
        margin-top: 4px;
      }
    }

    .hint {
      margin: 0;
      font-size: 15px;
      line-height: 20px;

      span {
        display: block;
      }
    }

    .topic,
    .send {
      border-radius: 11px;
    }

    .send {
      height: 44px;
    }

    .topic {
      /* Beside it there is always room for the widest button. */
      max-width: calc(100% - 117px);
      padding-block: 12px;
      font-size: 16px;

      /* Beside an empty one there is only Post. */
      &:not(.named) {
        max-width: calc(100% - 85px);
      }
    }

    .send {
      padding: 0 20px;
      font-size: 15px;
    }

    .reply {
      .said,
      .said:has(:global(.before)) {
        padding-bottom: 16px;
      }

      .said:has(:global(.lies)) {
        padding-bottom: 14px;
      }

      .write {
        padding-top: 12px;
      }

      &.holds {
        padding-bottom: 14px;

        .status,
        .tell,
        .send {
          margin-top: 6px;
        }
      }

      &:not(.held) :is(.copy, textarea) {
        padding: 10px 0;
      }

      .send {
        font-size: 17px;
      }

      &.held {
        .write {
          column-gap: 8px;
        }

        .status {
          margin: 2px 0 0;

          :global(svg) {
            display: none;
          }
        }

        .below {
          margin-top: 4px;
        }

        .send,
        .status > :global(button) {
          height: 44px;
          padding: 0 12px;
        }
      }

      &.wordy {
        .write {
          display: block;
        }

        .foot {
          display: flex;
          flex-wrap: nowrap;
          margin-top: 2px;

          &::before {
            content: none;
          }
        }

        .status,
        .tell {
          order: 0;
        }
      }
    }
  }

  /* From the door: the table rises, and then the words come. */
  :global(.arriving) {
    .table {
      animation: rise 0.7s 2s cubic-bezier(0.65, 0, 0.35, 1) backwards;
    }

    form {
      animation: appear 0.3s 2.6s backwards;
    }
  }

  @keyframes rise {
    from {
      transform: translateY(100%);
    }
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }

  @keyframes blink {
    57% {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .table,
    form,
    .head,
    .idle {
      transition: none;
    }
  }
</style>
