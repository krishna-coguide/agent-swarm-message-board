<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { flushSync, onMount, tick, untrack } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import type { Board, Draft, Sent } from '../board/board';
  import { LIMITS } from '../board/contract';
  import { unturned } from '../markdown/hidden';
  import { stoppedAt } from '../parts/age';
  import { waitIn, waitOf } from '../parts/busy';
  import { getNow } from '../parts/clock.svelte';
  import { copyText } from '../parts/copy';
  import { keepWriting } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import { hearPress, intoWords } from '../parts/intoWords';
  import { isForRead } from '../parts/keys';
  import type { Item } from '../wire';
  import { bodyProblem, namesProblem, titleProblem } from '../parts/limits';
  import { reasonOf } from '../parts/refusal';
  import { wordFor } from '../parts/silence';
  import { typedIn } from '../unheard/taken';
  import Asked from './Asked.svelte';
  import type { Desk } from './desk';
  import Text from './Text.svelte';
  import { filesProblem } from './filesProblem';
  import { canPost, footOf } from './foot';
  import Foot from './Foot.svelte';
  import { likelyNames } from './likely';
  import { type Brought, isPost, type Own, type PostSent, sendWith } from './sent';
  import Title from './Title.svelte';
  import { followTold, Names } from './told.svelte';
  import Topics from './Topics.svelte';
  import { comesNext, isBegun } from './returning';
  import Where from './Where.svelte';

  type Props = {
    desk: Desk;
    /** What stands here before the draft: sent, and not stored for certain. */
    first: Own | null;
    /** What was open, a post or a comment. Nothing of it goes with her unasked. */
    about: number | null;
    /** The board of that. */
    askedIn: Board | null;
    /** The topic she stood in. */
    topic: string | null;
    isPhone: boolean;
    /** The outline of the page on a phone. */
    outline: string;
    /** What she brings from the page before, where she has begun it a moment ago, or null. */
    brought: Brought | null;
    /** Null if there is nothing to close: it stands in the empty topic itself. */
    onclose: (() => void) | null;
    /** And who had asked. */
    onsent: (own: Own, asker: string | null) => void;
    /** Where that swarm lets her in again. Null in a swarm: she would not be here. */
    ondoor: ((swarm: string) => void) | null;
  };
  let {
    desk,
    first,
    about,
    askedIn,
    topic,
    isPhone,
    outline,
    brought,
    onclose,
    onsent,
    ondoor,
  }: Props = $props();

  const now = getNow();
  const draft = $derived(desk.draft);

  let title = $state<Title>();
  let field = $state<Text>();
  let topicRow = $state<Topics>();
  let whereRow = $state<Where>();
  let reading = $state(false);
  let isNoteBehind = $state(true);

  let own = $state.raw(untrack(() => first));
  const standing = $derived(own?.board.unsettled.includes(own.sent) ? own : null);
  /** Sent and not stored for certain. It stands here before any draft, also after a crash. */
  const sent = $derived(standing?.sent);
  /** Once it is sent the draft is empty and has no place, so what stands here keeps its own board. */
  const board = $derived(standing?.board ?? desk.board);
  const place = $derived(standing?.board.swarm ?? desk.placeless?.place ?? null);
  /** Nobody hears of that swarm now. */
  const silent = $derived(desk.together?.silent.find(({ swarm }) => swarm === place));
  const word = $derived.by(() => {
    if (silent) return wordFor(silent.silence);
    return board?.isCrowded ? 'too many open' : null;
  });
  const shut = $derived(word === 'no connection' ? null : word);
  const me = $derived(board?.me ?? desk.placeless?.me ?? desk.me);
  /** The empty topic in which this stands. */
  const here = $derived(onclose === null ? topic : null);
  /** The post begins with it. It becomes part of the draft with the first change: she may leave
   * without a word, and the next post is about something else. */
  let carried = $state.raw(untrack(() => (sent ? null : topicToCarry())));
  const text = $derived(
    sent?.call ??
      (carried === null
        ? draft
        : {
            title: draft.title,
            body: draft.body,
            topics: [...new Set([...draft.topics, carried])],
            new_topics: draft.new_topics,
          }),
  );
  /** To a draft from elsewhere only the topic is added under whose name it stands now, and none to one
   * that was begun without a place: it could be meant for another swarm. */
  function topicToCarry(): string | null {
    const chosen = [...draft.topics, ...draft.new_topics];
    if (topic === null || chosen.includes(topic) || chosen.length >= LIMITS.post_max_topics)
      return null;
    if (draft.awaitsPlace) return null;
    // A file that is still being read is hers too, though nothing says so in the text yet.
    return isBegun(draft) || desk.uploads.isAdding ? here : topic;
  }

  /** A refused one that was begun while no swarm was open becomes a text of its own again, in front of
   * the draft. What is still being read for that would have nowhere to go, so this is only shown until
   * then. */
  const isHeld = $derived(sent !== undefined && sent.from !== null && desk.uploads.isAdding);
  const isLocked = $derived((sent !== undefined && sent.state.type !== 'refused') || isHeld);
  const chosen = $derived([...text.topics, ...text.new_topics]);

  // As in Reply.svelte: it lies there pale, and the first press only wakes it.
  let stopped = $state.raw(
    untrack(() =>
      !brought && !sent && draft.changedAt && (draft.title || draft.body)
        ? stoppedAt(draft.changedAt / 1000, now())
        : null,
    ),
  );
  type Words = Pick<Draft, 'title' | 'body' | 'topics' | 'new_topics' | 'about' | 'awaitsPlace'> & {
    /** Of the topics, if the draft can be of more than one swarm. */
    place?: string | null;
  };
  const NOTHING: Words = {
    title: '',
    body: '',
    topics: [],
    new_topics: [],
    about: null,
    awaitsPlace: false,
  };
  let thrown = $state.raw<Words | null>(null);
  let page = $state<HTMLElement>();
  /** The sent post whose words were copied last. */
  let copied = $state<string | null>(null);
  /** Whether only she may choose the topic of the text, also after she has emptied it: undo brings it
   * back. */
  let awaited = false;
  // Another tab may have emptied it since, or written something new.
  const isBlank = $derived(!draft.title && !draft.body);
  const left = $derived(isBlank ? null : stopped);
  const thrownAway = $derived(draft.title.trim() || draft.body.trim() ? null : thrown);
  const aboutNow = $derived(sent ? sent.about : draft.about);
  /** What she writes about is in the swarm that it goes to. */
  const openIn = $derived(aboutNow === null ? askedIn : board);
  const open = $derived(itemOf(aboutNow ?? about));
  let scrolled = $state(0);
  /** The height of the words of whoever has asked. */
  let asking = $state(0);
  /** They keep their colour as long as they are in the window. */
  const fade = $derived(Math.min(1, Math.max(0, (asking + 10 - scrolled) / 20)));

  /** She writes about something else than what was open. */
  let isElse = $state(false);
  /** It goes to another swarm than the one where that is. */
  const isAway = $derived(place !== null && askedIn !== null && place !== askedIn.swarm);
  /** Whom she answers: who has called her by name and has no answer yet, or whom she has chosen. */
  const asked = $derived.by(() => {
    if (!open || aboutNow !== null) return open;
    return !isElse && !isAway && isWaiting(open) ? open : null;
  });

  /** The items of a discussion that are there. */
  function itemsBeside(number: number): Item[] {
    if (!openIn) return [];
    const { post, parts } = openIn.thread(number);
    const comments = parts.filter((part) => 'author' in part);
    return post && post !== 'gone' ? [post, ...comments] : comments;
  }

  function itemOf(number: number | null): Item | null {
    return number === null
      ? null
      : (itemsBeside(number).find(({ item }) => item === number) ?? null);
  }

  function isWaiting({ item, author, mentions }: Item): boolean {
    if (!openIn) return false;
    const { me } = openIn;
    const isAnswered = itemsBeside(item).some(
      ({ author, kind }) => author === me && kind.type === 'comment' && kind.to === item,
    );
    return author !== me && mentions.includes(me) && !isAnswered;
  }

  /** Each board has its own: the same name can be somebody else there, or nobody. Without one nothing
   * is known of any, and what one has said goes once it lets nobody in. */
  const namesThere = $derived(
    board && !shut ? new Names((call, signal) => board.ask(call, signal)) : null,
  );
  const names: Pick<Names, 'exists' | 'askFor' | 'find'> = {
    exists: (name) => namesThere?.exists(name),
    askFor: (name) => namesThere?.askFor(name),
    find: async (start, signal) => {
      if (!namesThere) throw new Error('No swarm is chosen yet.');
      return namesThere.find(start, signal);
    },
  };
  const who = followTold(names, () => ({
    title: text.title,
    named: field?.named() ?? [],
    beside: field?.namedBeside() ?? [],
    unfinished: field?.unfinished() ?? null,
  }));
  /** Nobody hears of her own words. */
  const isOther = (name: string) => name !== me;
  const people = () => {
    if (!board) return [];
    const spoke = (board.topics?.topics ?? []).flatMap(({ recent_authors }) => recent_authors);
    return likelyNames(board, [openIn === board ? open?.author : null], spoke);
  };

  const topicProblem = $derived(
    chosen.length > LIMITS.post_max_topics
      ? `More than ${LIMITS.post_max_topics} topics. Take one away.`
      : null,
  );
  const uploads = $derived(sent?.uploads ?? desk.uploads);
  const isOffline = $derived(typeof board?.offlineSince === 'number' || word === 'no connection');
  const isComing = $derived(
    uploads.list.some(({ state }) => state === 'waiting' || state === 'sending'),
  );
  /** Somebody has put one in all the same. */
  let isFileRefused = $state(false);

  /** What stands at the thumb on a phone, where the page has no room for it. */
  const offer = $derived.by(() => {
    if (!isPhone || isLocked) return null;
    const name = field?.offered();
    if (name) return { bird: name, words: name, take: () => field?.takeOffer() };
    const isAtRest = left === null && thrownAway === null;
    if (asked && aboutNow === null && isAtRest)
      return { bird: null, words: 'Write about this', take };
    return null;
  });
  const reason = $derived.by(() => {
    const refusal = sent && 'refusal' in sent.state ? sent.state.refusal : null;
    return standing && refusal && reasonOf(refusal, standing.board.swarm, standing.sent);
  });
  const wait = $derived.by(() => {
    const wait = standing && waitIn(standing.sent.state);
    return wait && waitOf(wait, { swarm: standing.board.swarm, by: standing.sent.by });
  });
  const foot = $derived(
    footOf({
      sent: sent?.state ?? null,
      isLeft: left !== null,
      isThrownAway: thrownAway !== null,
      shut: shut ?? (board === null && place !== null && !isOffline ? 'unknown' : null),
      // With a board the file says it.
      isOffline: isOffline && (board === null || !isComing),
      problem:
        titleProblem(text.title, 'The title is ') ??
        bodyProblem(text.body) ??
        namesProblem(who.named.length) ??
        topicProblem ??
        // It may only say so when they stand there already.
        (desk.takesFiles === false && uploads.list.length > 0
          ? 'This server takes no files.'
          : null) ??
        // Those of a draft she comes back to are only asked for, which is no way worth a word.
        (left && isComing && !uploads.isCrowdedOut ? null : filesProblem(uploads, board)),
      isFileRefused,
      unfinished: (topicRow ?? whereRow)?.unfinished() ?? null,
      topics: chosen.length,
      where: desk.together !== null && place === null ? (whereRow?.missing() ?? 'topic') : null,
      told: who.told.filter(isOther),
      nobody: who.nobody,
      missed: who.missed.filter(isOther),
      above: aboutNow !== null && open && open.author !== me ? open.author : null,
    }),
  );

  /** The words in which she is called. A title says it only if her name stands there. */
  const question = $derived.by(() => {
    if (!asked || !openIn) return '';
    const { kind, body, item } = asked;
    const isInTitle = kind.type === 'post' && kind.title.includes(`@${openIn.me}`);
    return unturned(isInTitle ? kind.title : (openIn.row(item)?.listed.opening ?? body));
  });

  /** They are names in its swarm only. */
  const topicsOfOpen = $derived(openIn === board ? (open?.topics ?? []) : []);
  /** Nobody has said anything in her topics. */
  const isFirst = $derived.by(() => {
    const all = board?.topics;
    if (!all || all.total > all.topics.length) return false;
    // The list can be a minute old, and what stands above is newer.
    const used = [...all.topics.map(({ name }) => name), ...topicsOfOpen];
    return chosen.length > 0 && chosen.every((name) => !used.includes(name));
  });

  /** Everything she changes goes through here. A refused text becomes the draft again. */
  function change(changed: Partial<Words>): void {
    if (isHeld) return;
    const { body } = changed;
    if (!isBlank) awaited = draft.awaitsPlace;
    // As in Reply.svelte. A topic she has chosen would be gone if the other words came back.
    if (Object.values(changed).some((part) => typeof part !== 'string' || part.trim())) {
      thrown = null;
      if (desk.placeless) comesNext(null);
    }
    if (carried !== null) changed = { topics: [...text.topics], ...changed };
    carried = null;
    stopped = null;
    isFileRefused = false;
    if (sent) {
      isBehind = isTwo;
      const hers = sent.call;
      sent.takeBack();
      draft.look();
      // Another tab has posted it or thrown it away. What stands there now is another text.
      // Sent without the spaces around its title, it can lie there with them.
      if (draft.title.trim() !== hers.title.trim() || !draft.body.startsWith(hers.body)) return;
      // What was written in the draft meanwhile stands below it now.
      if (body !== undefined)
        changed = { ...changed, body: body + draft.body.slice(hers.body.length) };
    }
    put(changed);
    if (awaited && !draft.awaitsPlace) draft.awaitsPlace = true;
  }

  /** No other place writes into the draft. Its topics go with their swarm in one step, and first: without
   * one there are none, and what it is about is a number there. */
  function put({ place, topics, new_topics, ...words }: Partial<Words>): void {
    const { placeless } = desk;
    if (!placeless) Object.assign(draft, topics && { topics }, new_topics && { new_topics });
    else {
      const swarm = place ?? placeless.place;
      const isThere = swarm === placeless.place;
      if (swarm !== null && (topics || new_topics))
        placeless.choose(
          swarm,
          topics ?? (isThere ? placeless.topics : []),
          new_topics ?? (isThere ? placeless.new_topics : []),
        );
      // Then the question stays away, also if she chooses anew. One that comes only now would push what
      // she writes down under her hands.
      if (isAway || !open) isElse = true;
    }
    Object.assign(draft, words);
  }

  async function addFiles(chosen: File[], at?: number): Promise<void> {
    if (isLocked || !chosen.length) return;
    // One that was refused is a draft again.
    flushSync(() => change({}));
    if (desk.takesFiles === false) isFileRefused = true;
    else {
      if (reading) {
        reading = false;
        await tick();
      }
      await field?.enclose(chosen, at);
    }
  }

  function add(name: string): void {
    change({ place: board?.swarm, topics: [...text.topics, name] });
  }

  function remove(name: string): void {
    const others = (list: readonly string[]) => list.filter((other) => other !== name);
    change({ topics: others(text.topics), new_topics: others(text.new_topics) });
  }

  /** There is nothing to choose in that swarm any more. */
  async function chooseAnew(): Promise<void> {
    change({ topics: [], new_topics: [] });
    await tick();
    whereRow?.focus();
  }

  function copy(): void {
    if (sent && page && copyText(typedIn(sent.call), page)) copied = sent.id;
  }

  function take(): void {
    if (!asked) return;
    const { item, author } = asked;
    const topics = [...new Set([...text.topics, ...asked.topics])];
    change({ place: openIn?.swarm, about: item, topics });
    if (!who.named.includes(author)) void tell(author);
    if (text.title === '') title?.focus();
  }

  function leaveIt(): void {
    isElse = true;
    title?.focus();
  }

  // There the keyboard would stand over what the foot says now.
  $effect(() => {
    if (!isPhone || sent?.state.type !== 'queued') return;
    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
  });

  onMount(() => {
    const here = () => window.navigation?.currentEntry?.id;
    const opened = here();
    // Only if she has left it, and not if it is made anew at the same place or cannot be drawn.
    return () => {
      if (here() !== opened) sent?.sheetGone();
    };
  });

  onMount(() => {
    if (brought?.files.length) {
      // In that line she was writing the title, and what she has put in does not fetch her from it.
      title?.focus(brought.line);
      void addFiles(brought.files);
      return;
    }
    // A phone would put its keyboard over a place that she has only opened.
    if (isPhone && (!onclose || isLocked)) return;
    // What has come from the first room is only a title, and there she was writing it.
    if (text.title === '' || (sent && text.body === '')) title?.focus();
    else field?.focus();
  });

  function wake(): void {
    stopped = null;
    field?.focus();
  }

  async function read(): Promise<void> {
    stopped = null;
    if (reading) await write();
    else {
      (topicRow ?? whereRow)?.rest();
      reading = true;
    }
  }

  /** The field is there again only after the text that was read has gone. */
  async function write(): Promise<void> {
    reading = false;
    await tick();
    field?.focus();
  }

  async function tell(name: string): Promise<void> {
    if (reading) await write();
    field?.tell(name);
  }

  function send(): void {
    if (left !== null) wake();
    else if (foot.says === 'late') {
      if (foot.canRetry) sent?.retry();
    }
    // It cannot be added afterwards, so she says first whether it is one.
    else if ((topicRow ?? whereRow)?.leadsBack()) return;
    else if (foot.says === 'no topic' || (foot.says === 'no files' && !foot.canPost))
      (topicRow ?? whereRow)?.focus();
    else if (canPost(foot)) {
      if (draft.title.trim() === '') title?.focus();
      else sendDraft();
    }
  }

  const isSend = ({ key, ctrlKey, metaKey }: KeyboardEvent) =>
    key === 'Enter' && (ctrlKey || metaKey);

  function follow(board: Board, sent: Sent | null): void {
    if (!sent || !isPost(sent)) return;
    const asker = asked?.author ?? null;
    own = { board, sent };
    onsent(own, asker);
  }

  /** The words that were in the draft while a refused one stood before it. They are another text by now. */
  let isBehind = $state(false);
  const isTwo = $derived(
    sent !== undefined &&
      sent.from !== null &&
      isBegun(draft) &&
      (draft.title.trim() !== sent.call.title || draft.body !== sent.call.body),
  );
  /** The swarm of another text that comes after this one. */
  const nextIn = $derived.by(() => {
    if (!board || isTwo || isBehind) return null;
    const other = desk.together ? board.draft(null) : desk.waiting;
    return other && isBegun(other) ? board.swarm : null;
  });
  /** Nothing is thrown away for this one, and what comes after it is said. */
  const next = $derived.by((): readonly string[] | null => {
    if (isTwo || isBehind) return ['What you were writing comes back after this one.'];
    if (nextIn === null) return null;
    return [`You have another draft in ${nextIn}.`, 'It comes back after this one.'];
  });

  function sendDraft(): void {
    if (draft.look()) return;
    // What is carried goes too, though she has changed nothing.
    change({});
    // Asked anew: what was drawn may be older than what has just been read. There is no other one to
    // fall back on.
    const { board, placeless, uploads } = desk;
    if (!board || board.offlineSince !== null) return;
    const { title, body, topics, new_topics, about } = draft;
    reading = false;
    const call: PostSent['call'] = {
      type: 'post',
      title: title.trim(),
      body,
      topics: [...topics],
      new_topics: [...new_topics],
      files: uploads.attached,
    };
    follow(board, board.send(call, null, about, placeless?.id ?? null));
    if (placeless) comesNext(nextIn);
    put(NOTHING);
    uploads.startAnew();
    isBehind = false;
  }

  function postIn(name: string, isNew: boolean): void {
    if (!standing) return;
    const { board, sent } = standing;
    if (sent.state.type !== 'refused' || sent.state.refusal.code !== 'near_topic') return;
    const { topic } = sent.state.refusal;
    const topics = sent.call.topics.filter((other) => other !== topic && other !== name);
    const { new_topics } = sent.call;
    const chosen = isNew
      ? { topics, new_topics: [...new_topics, name] }
      : { topics: [...topics, name] };
    follow(board, sendWith(board, sent, chosen));
  }

  async function throwAway(): Promise<void> {
    const { title: head, body, new_topics, about, awaitsPlace } = draft;
    const place = desk.placeless?.place;
    const { topics } = text;
    const after = desk.placeless && nextIn;
    desk.uploads.drop();
    change(NOTHING);
    isBehind = false;
    comesNext(after);
    // Whatever she writes now is another text.
    awaited = false;
    carried = here;
    thrown = { title: head, body, topics, new_topics, about, awaitsPlace, place };
    await tick();
    title?.focus();
  }

  function bringBack(): void {
    if (thrownAway) change(thrownAway);
    void write();
  }
</script>

{#snippet small()}
  <span class="me" data-part="me"><Bird name={me} size={isPhone ? 32 : 36} /></span>
{/snippet}

{#snippet large(name: string, grey = false)}
  <span class="word" data-part={asked ? 'asker' : 'me'}><Bird {name} size={148} {grey} /></span>
{/snippet}

<!-- While she reads there is no field that hears it. A key that is held down is one press: the first
  one may only take a topic. -->
<svelte:window
  onbeforeunload={(event) => {
    // Its swarm asks no more, and nothing else has her words.
    if (foot.says === 'unconfirmed' && foot.isSignedOut) event.preventDefault();
  }}
  onkeydowncapture={(event) => {
    if (!isSend(event) || !event.repeat) return;
    event.preventDefault();
    event.stopPropagation();
  }}
  onkeydown={(event) => {
    if (!isSend(event) || event.defaultPrevented || !isForRead(event, '.write')) return;
    // Firefox would press the button that has the focus.
    event.preventDefault();
    send();
  }}
/>

<div
  class={{ write: true, answers: asked, quiet: isHeld || sent?.state.type === 'queued' }}
  data-drop
  data-part="sight"
  onscroll={(event) => (scrolled = event.currentTarget.scrollTop)}
  {@attach keepWriting}
>
  {#if asked}
    <div
      class="question"
      data-part="question"
      style:min-height="{asking + 38}px"
      style:opacity={isPhone ? null : fade}
    >
      {@render large(asked.author, asked.rating?.badly)}
      <div bind:clientHeight={asking}>
        <Asked
          item={asked}
          {question}
          me={openIn?.me ?? me}
          offer={aboutNow === null ? { take, leave: leaveIt } : null}
        />
      </div>
    </div>
  {/if}
  <div
    class="card"
    data-part="card"
    {@attach !reading && intoWords(() => field?.focus())}
    {@attach hearPress(() => (stopped = null))}
  >
    <div class="top"></div>
    {#if !asked}
      {@render large(me)}
    {:else if !isPhone}
      {@render small()}
    {/if}
    <p class="end" data-part="leaves">
      {#if sent ? sent.state.type === 'refused' : draft.changedAt !== null}<span>
          Draft kept
        </span>{/if}
      {#if onclose}
        <button type="button" aria-label="Close" onclick={onclose}>
          <Icon name={isPhone ? 'unfold' : 'close'} size={isPhone ? 26 : 20} />
        </button>
      {/if}
    </p>
    <!-- On a phone it goes on under the step. -->
    <div
      class={{ page: true, asked }}
      bind:this={page}
      style:clip-path={isPhone && !asked ? `path("${outline}")` : null}
    >
      <!-- There she goes up with her words. -->
      {#if asked && isPhone}{@render small()}{/if}
      <div class="title" data-part="title" {@attach intoWords(() => title?.focus())}>
        <Title
          bind:this={title}
          bind:text={() => text.title, (title) => change({ title })}
          {isLocked}
          isFirst={isFirst && chosen.length === 1}
          isPale={left !== null}
          onenter={() => field?.focus()}
          onsend={send}
        />
      </div>
      <div class="text" data-text="large">
        <Text
          bind:this={field}
          bind:text={() => text.body, (body) => change({ body })}
          {uploads}
          swarm={board?.swarm ?? null}
          homeOf={standing ? undefined : desk.homeOf}
          onfiles={addFiles}
          isStuck={isOffline || uploads.isCrowdedOut}
          label="Text"
          placeholder={text.title.trim() && !isLocked && left === null ? 'Write the rest' : ''}
          note={left}
          bind:isNoteBehind
          {people}
          find={names.find}
          known={(name) => names.exists(name) === true}
          isTooMany={(name) => who.named.indexOf(name) >= LIMITS.item_max_mentions}
          {reading}
          {isLocked}
          isOfferOutside={isPhone}
          ontouch={() => (stopped = null)}
          onsend={send}
        />
      </div>
      {#snippet after()}
        <span class="next">
          {#each next as words, at (words)}<span>{words}</span>{at ? '' : ' '}{/each}
        </span>
      {/snippet}
      <!-- Above the text, but Tab leads from the title into the text first. -->
      <div class="topics">
        {#if desk.together && place === null}
          <Where
            bind:this={whereRow}
            together={desk.together}
            isOfferOutside={isPhone}
            onchoose={({ swarm, topic }) => change({ place: swarm, topics: [topic] })}
            onfiles={desk.takesFiles ? addFiles : undefined}
            onenter={() => field?.focus()}
            onsend={send}
            after={next && after}
          />
        {:else}
          <Topics
            bind:this={topicRow}
            {chosen}
            {board}
            place={desk.together && place !== null
              ? { swarm: place, word: shut, as: me === desk.me ? null : me }
              : null}
            isOfferOutside={isPhone}
            offeredFirst={[...(here ? [here] : []), ...topicsOfOpen]}
            isFirst={isFirst && onclose !== null}
            {isLocked}
            onadd={add}
            onfiles={desk.takesFiles ? addFiles : undefined}
            onremove={remove}
            onenter={() => field?.focus()}
            onsend={send}
            after={next && after}
          />
        {/if}
      </div>
    </div>
    <div class="bottom">
      <Foot
        {foot}
        reason={reason ?? null}
        isOdd={(topicRow ?? whereRow)?.hasOdd() ?? false}
        {offer}
        topics={isPhone ? topicRow?.offers() : null}
        places={isPhone ? whereRow?.offers() : null}
        swarm={board?.swarm ?? place}
        isSwarmSaid={desk.together !== null}
        {wait}
        who={me}
        note={isNoteBehind ? null : left}
        hasText={text.title !== '' || text.body !== ''}
        hasFiles={uploads.list.length > 0}
        isCopied={sent?.id === copied}
        isOutdated={desk.isOutdated}
        unkept={desk.unkeptByUpdate}
        {reading}
        {isPhone}
        canRead={uploads.adding.length === 0}
        onread={read}
        ontell={tell}
        onpost={send}
        onretry={() => sent?.retry()}
        canTakeBack={!isHeld}
        ontakeback={() => change({})}
        onpostin={postIn}
        onthrowaway={throwAway}
        onbringback={bringBack}
        ondoor={() => place !== null && ondoor?.(place)}
        onelsewhere={chooseAnew}
        oncopy={copy}
      />
    </div>
  </div>
</div>

<style>
  /* It stands in the middle, by its height without any words, and grows downwards. At the lower edge
     everything above goes up instead: first the room above, then the sheet of the question gets
     lower, then all of it scrolls. */
  .write {
    --bird: 148px;
    --empty: 254px;

    position: absolute;
    inset: -8px -8px 8px 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    overflow: hidden auto;
    scroll-padding: 66px 0 98px;
    scrollbar-gutter: stable both-edges;
    scrollbar-width: thin;

    &.answers {
      --empty: 392px;
    }

    &::before {
      flex: 0 1000000 calc(50% - 37px - var(--empty) / 2);
      min-height: 8px;
      content: '';
    }
  }

  .question,
  .card {
    --pad: 50px;

    position: relative;
    display: grid;
    width: min(690px, 100cqw - var(--bird) - 54px);
    margin-left: calc(var(--bird) + 14px);
    background: var(--sheet);
    box-shadow: inset 0 0 0 1px var(--edge);
  }

  .question {
    flex: 0 1 auto;
    grid-template-rows: minmax(19px, 34px) auto minmax(19px, 34px);
    margin-bottom: 12px;
    padding: 0 var(--pad);
    border-radius: 28px;

    > div {
      grid-row: 2;
      align-self: start;
    }
  }

  .card {
    flex: none;

    > :not(.bottom) {
      grid-area: 1 / 1;
      align-self: start;
    }
  }

  .word > :global(svg) {
    width: var(--bird);
    height: var(--bird);
  }

  .question .word {
    position: absolute;
    top: 6px;
    left: calc(-14px - var(--bird));
  }

  .card .word {
    position: sticky;
    top: 14px;
    justify-self: start;
    height: var(--bird);
    margin: 6px 0 0 calc(-14px - var(--bird));
  }

  /* It is out of her hands for now. */
  .quiet {
    --faded: light-dark(
      color-mix(in srgb, var(--text-1) 62%, var(--sheet)),
      color-mix(in srgb, var(--text-1) 55%, var(--sheet))
    );

    .title {
      --text-1: var(--text-3);
    }

    .text {
      --text-1: var(--faded);
      --text-2: var(--faded);
      --text-body: var(--faded);
      --text-3: color-mix(in srgb, currentColor 55%, var(--sheet));

      color: var(--faded);
    }
  }

  /* It goes onto a line of its own as a whole, always on a phone, and breaks only between its sentences. */
  .next {
    order: 1;

    > span {
      display: inline-block;
    }
  }

  :global([data-size='phone']) .next {
    flex-basis: 100%;
  }

  .me {
    position: sticky;
    top: 24px;
    justify-self: start;
    margin: 52px 0 0 -48px;
  }

  /* The ends of the sheet stay in the window, and the words run out under them. Outside their round
     corners they have the colour of the page. */
  .top,
  .bottom {
    position: sticky;
    z-index: 1;
    overflow: clip;

    &::before {
      position: absolute;
      z-index: -1;
      inset: 8px 0 -40px;
      border-radius: 28px;
      background: var(--sheet);
      box-shadow:
        inset 0 0 0 1px var(--edge),
        0 0 0 40px var(--ground);
      content: '';
    }
  }

  .top {
    top: 0;
    height: 66px;
    margin-top: -8px;
    mask-image: linear-gradient(#000 38px, transparent);
    pointer-events: none;
  }

  .bottom {
    bottom: 0;
    padding: 8px var(--pad) 24px;

    &::before {
      inset: -40px 0 0;
    }
  }

  .end {
    position: sticky;
    z-index: 1;
    top: 22px;
    display: flex;
    justify-self: end;
    align-items: center;
    gap: 16px;
    margin: 14px 24px 0 0;
    color: var(--text-3);
    font-size: 13px;

    button {
      color: var(--text-2);

      &:hover {
        color: var(--text-1);
      }
    }
  }

  .page {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    min-width: 0;
    padding: 54px var(--pad) 18px;
  }

  .title {
    font-size: 26px;
    line-height: 33px;
  }

  .topics {
    margin: 8px 0 16px;
  }

  /* It leaves room for the line at the side of a quote, and for the name behind the last word. */
  .text {
    order: 1;
    min-height: 28px;
    margin: 0 calc(10px - var(--pad)) 0 -10px;
    padding: 0 calc(var(--pad) - 10px) 0 10px;
    overflow-x: clip;
    font-size: 17px;
    line-height: 28px;
  }

  @container writing (width < 836px) {
    .question,
    .card {
      --pad: 32px;
    }
  }

  :global([data-size='small']) .write {
    --bird: 92px;
  }

  :global([data-size='phone']) {
    .quiet {
      --faded: light-dark(
        color-mix(in srgb, var(--text-1) 68%, var(--sheet)),
        color-mix(in srgb, var(--text-1) 55%, var(--sheet))
      );
    }

    .write {
      position: static;
      flex: 1;
      align-items: stretch;
      min-height: 0;
      overflow: visible;

      &::before {
        display: none;
      }
    }

    :is(.question, .card) {
      position: static;
      width: auto;
      margin: 0;
      background: none;
      box-shadow: none;
    }

    .card {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
    }

    .word {
      position: absolute;
      top: 8px;
      left: 12px;
      margin: 0;

      > :global(svg) {
        width: 64px;
        height: 64px;
      }
    }

    .question {
      display: block;
      flex: none;
      height: 82px;
      padding: 12px 52px 0 102px;
    }

    .top {
      display: none;
    }

    .bottom {
      position: static;
      padding: 0;

      &::before {
        display: none;
      }
    }

    .end {
      position: absolute;
      top: 6px;
      right: 4px;
      margin: 0;

      span {
        display: none;
      }

      button {
        display: grid;
        place-items: center;
        width: 44px;
        height: 44px;
        border-radius: 50%;
        background: var(--sheet);
      }
    }

    .page {
      position: relative;
      flex: 1;
      align-self: stretch;
      min-height: 0;
      padding: 10px 18px 40px;
      overflow-y: auto;
      scrollbar-width: thin;

      &.asked {
        padding-top: 20px;

        /* What scrolls up fades out below the question. */
        &::before {
          position: sticky;
          z-index: 1;
          top: -20px;
          height: 28px;
          margin: -20px -18px -8px;
          background: linear-gradient(var(--sheet), transparent);
          pointer-events: none;
          content: '';
        }
      }

      /* Below the step. */
      &:not(.asked) .title {
        min-height: 82px;
      }
    }

    /* Beside her large bird, or beside the small one. */
    .title {
      margin-right: 34px;
      margin-left: 84px;
      font-size: 24px;
      line-height: 30px;
    }

    .asked .title {
      margin-right: 0;
      margin-left: 44px;
    }

    .me {
      position: absolute;
      top: 19px;
      left: 18px;
      margin: 0;
    }

    .topics {
      margin: 10px 0;
    }

    .text {
      margin: 0;
      padding: 0;
      overflow: visible;
      line-height: 26px;
    }
  }
</style>
