<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { flushSync, tick, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { SvelteMap } from 'svelte/reactivity';
  import Bird from '../bird/Bird.svelte';
  import type { Board, Gap as Unshown, Sent } from '../board/board';
  import { addressOf } from '../router';
  import type { Item } from '../wire';
  import { timeOf } from '../parts/age';
  import Age from '../parts/Age.svelte';
  import { isPutOff, waitIn } from '../parts/busy';
  import Body from '../parts/Body.svelte';
  import { getNow } from '../parts/clock.svelte';
  import Elsewhere from '../parts/Elsewhere.svelte';
  import { ownFiles } from '../parts/files';
  import { countIn, unturned } from '../markdown/hidden';
  import Opened from '../markdown/Opened.svelte';
  import Comment from './Comment.svelte';
  import Coming from './Coming.svelte';
  import Follow from './Follow.svelte';
  import { onceDrawn } from './drawn';
  import { setLetIn } from '../markdown/around';
  import { fullOf } from './full';
  import FullNote from './FullNote.svelte';
  import Gap from './Gap.svelte';
  import { hold, makeRoom } from './hold';
  import { isRepeated, letThrough } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import { awaitField, isFieldAwaited } from '../parts/keys';
  import Rated from '../parts/Rated.svelte';
  import Reply from './Reply.svelte';
  import ShowHidden from './ShowHidden.svelte';
  import { linesAt, stepsOf, toComment } from './run';
  import { likelyNames } from '../writing/likely';
  import Sending from './Sending.svelte';
  import Somebody from '../parts/Somebody.svelte';
  import { turnPage } from '../parts/turn';
  import { HERS } from './Late.svelte';
  import Told from './Told.svelte';
  import Until from './Until.svelte';
  import Unfold from './Unfold.svelte';
  import Votes, { balanceOf } from '../parts/Votes.svelte';
  import WholeNames from '../parts/WholeNames.svelte';
  import Which from './Which.svelte';

  type Props = {
    board: Board;
    /** A post, or a comment in its discussion. */
    item: number;
    isWhole: boolean;
    /** Its comments that are new to her, the oldest first, if she comes for those. */
    news: readonly number[];
    /** Beside the Inbox the one of them that its row shows. */
    rowItem: number | null;
    /** The list opened it by itself. It counts as read only once she does something with it. */
    isUnasked: boolean;
    /** She has come for it, so it is read also if the list opened it by itself. */
    isInInbox: boolean;
    /** Rows of several swarms stand beside it, so the reply says where it goes. */
    isSeveral: boolean;
    /** Whose page stands beside it, with a button of its own to follow him. */
    besideAuthor: string | null;
    /** It lies over the list, as on the phone. */
    isCovering: boolean;
    /** How much lies under the keyboard of a phone, in px. */
    covered: number;
    onunfold: () => void;
    /** The reply is being written, no longer only lying there. */
    ontouch: () => void;
    /** How far it was scrolled when she left it. */
    top: number;
    onscrolled: (top: number) => void;
  };
  let {
    board,
    item,
    isWhole,
    news,
    rowItem,
    isUnasked,
    isInInbox,
    isSeveral,
    besideAuthor,
    isCovering,
    covered,
    onunfold,
    ontouch,
    top,
    onscrolled,
  }: Props = $props();

  const thread = $derived(board.thread(item));
  const post = $derived(thread.post === 'gone' ? null : thread.post);
  ownFiles(
    () => board,
    () => post,
  );
  // A row brings the title and the first words before the text is here.
  const row = $derived(board.row(item));
  const kind = $derived(row?.listed.kind);
  const isComment = $derived(kind?.type === 'comment' || (post !== null && post.item !== item));
  const title = $derived.by(() => {
    const known = post?.kind ?? kind;
    if (!known) return '';
    return known.type === 'post' ? known.title : known.on_title;
  });
  const topics = $derived(post?.topics ?? row?.listed.topics ?? []);

  // Whoever comes for a comment sees all of it if it has room. That is tried out of sight, and the
  // first that fits stands. Each side is there as a whole or not at all.
  const TRIES = [
    { post: true, earlier: true, later: true },
    { post: false, earlier: true, later: true },
    { post: false, earlier: true, later: false },
    { post: false, earlier: false, later: true },
  ];
  const FOLDED = { post: false, earlier: false, later: false };
  let tried = $state(0);
  const shown = $derived(TRIES[tried] ?? FOLDED);
  let isTried = $state(false);
  // Hers is read first, so the trial begins with her comment and what follows it. If it takes too
  // long, she sees just that, and nothing unfolds by itself afterwards.
  const PATIENCE_MS = 1_000;
  let isJoined = $state(true);
  let isLate = $state(false);
  /** She sees it, and not all texts are there. */
  let isComing = $state(false);
  /** The gaps that have room, until the board has opened them. */
  let opened = $state.raw<string[]>([]);
  const parts = $derived.by(() => {
    const { parts } = thread;
    const at = parts.findIndex((part) => !('type' in part) && part.item === item);
    if (isJoined && at > 0) return [joined(parts.slice(0, at)), ...parts.slice(at)];
    return parts.flatMap((part, index): readonly (Item | Unshown)[] => {
      if (!('type' in part) || !part.items) return [part];
      const isShown = index === parts.length - 1 ? shown.later : shown.earlier;
      const isTrying = isComment && !isTried && !isJoined && isShown;
      return isTrying || opened.includes(part.id) ? part.items : [part];
    });
  });
  const comments = $derived(parts.filter((part): part is Item => !('type' in part)));
  const loaded = $derived(
    thread.parts.flatMap((part) => ('type' in part ? (part.items ?? []) : [part])),
  );
  const unsettled = $derived(board.unsettled.filter(({ on }) => on === post?.item));
  // What was just written stands under what it was written to, before those that are not shown.
  const isOpenEnded = $derived('type' in (parts.at(-1) ?? {}));
  const end = $derived(isOpenEnded ? parts.length - 1 : parts.length);
  const steps = $derived(stepsOf([...parts.slice(0, end), ...unsettled]));
  /** Those already sitting there: a line leads to nobody else. */
  const seated = $derived.by(() => {
    const last = parts.findIndex(
      (part) => !('type' in part) && part.item >= item && !hiddenIn.has(part.item),
    );
    return isComing && last >= 0 ? steps.slice(0, last + 1) : steps;
  });
  const count = $derived(
    parts.reduce((sum, part) => sum + ('type' in part ? part.count : 1), thread.waiting.length),
  );

  const people = () => {
    const recent = (board.topics?.topics ?? [])
      .filter(({ name }) => topics.includes(name))
      .flatMap(({ recent_authors }) => recent_authors);
    const commented = loaded.map(({ author }) => author).reverse();
    const answered = post && authorOf(board.draft(post.item).to);
    return likelyNames(board, [answered, post?.author], [...commented, ...recent]);
  };
  const hasOthers = $derived(
    comments.length < count ||
      comments.some(({ author }) => author !== board.me && author !== post?.author),
  );

  // Somebody came for a comment. If it answers another one, the post is only a line on top; if it
  // answers the post, the post stands above it with its beginning.
  const found = $derived(comments.find((comment) => comment.item === item));
  const answersPost = $derived.by(() => {
    const known = found?.kind ?? kind;
    return known?.type === 'comment' && known.to === known.on;
  });
  let isPostShown = $state(false);
  const isHeld = $derived(isComment && !isPostShown && !isWhole);
  /** Null if there is not more than what is shown. */
  let foldedFiles = $state<number | null>(null);
  const isAllShown = $derived(isWhole || (answersPost && shown.post));
  /** Not even its beginning has room above a comment that answers it, or late not even its head. */
  let isPushedOut = $state(false);
  const isLine = $derived(isComment && !isPostShown && (isPushedOut || !answersPost));
  /** She has asked for the text of the post above her comment. */
  let isAsked = $state(false);
  /** Late the head stays that stood there from the start, and its text waits until she asks. */
  const isBare = $derived(isLate && answersPost && !isAsked && !isPostShown && !isWhole);

  /** The conversation takes longer than a second. Until then her comment stands there as its row
   * knows it, in the place where it stays. */
  const known = $derived(
    isLate && !thread.post && row ? { ...row.listed, body: '', mentions: [], files: [] } : null,
  );
  /** Hers stood there before it was known whether others stand before it. Their place stays. */
  let isUnsure = $state(false);
  $effect(() => {
    const slow = setTimeout(() => {
      if (thread.post || !isComment) return;
      settle();
      isUnsure = true;
      flushSync();
      isPushedOut = answersPost && !isInSight();
    }, PATIENCE_MS);
    return () => clearTimeout(slow);
  });

  const head = $derived.by(() => {
    if (post) return post;
    if (kind?.type === 'post') return row?.listed;
    // All that the row of a comment knows of the post.
    return known && row?.on_author
      ? { author: row.on_author, rating: null, posted_at: null }
      : null;
  });

  const now = getNow();
  /** What was sent or tried again from here. Forgotten when the post is left. */
  let own = $state.raw<Sent[]>([]);

  /** How many characters nobody sees, for each text that is read. */
  const hiddenIn = new SvelteMap<number, number>();
  /** What was folded away and comes back is read anew, and until then nobody sees it. */
  const forget = (item: number) => () => hiddenIn.delete(item);
  // Of a post that is only a line nothing is in front of her.
  const hidden = $derived(
    [...(post && !isLine && !isBare ? [post] : []), ...comments].reduce(
      (sum, { item, body }) => sum + (hiddenIn.get(item) ?? (isLate ? countIn(body, true) : 0)),
      isLine ? 0 : countIn(title),
    ),
  );
  let isOpened = $state(false);

  let scroll = $state<HTMLElement>();
  let room = $state<HTMLElement>();
  let reply = $state<Reply>();
  let votes = $state<Votes>();

  // The button says whom it follows if its name has room beside that of the author. Otherwise only
  // the word stands behind the name, and the button is there to be measured.
  const BIRD_AND_GAPS_PX = 40 + 3 * 12;
  let byWidth = $state(0);
  let nameWidth = $state(0);
  let ratedWidth = $state(0);
  let followWidth = $state(0);
  const canFollow = $derived(
    head?.author !== board.me && (isCovering || head?.author !== besideAuthor),
  );
  const isFollowBehind = $derived(
    isCovering || BIRD_AND_GAPS_PX + nameWidth + ratedWidth + followWidth > byWidth,
  );

  // As it was when it opened: Escape puts the open post into the address, and that is not a wish.
  let isUsed = $state(untrack(() => !isUnasked));
  /** She does something with it. */
  export function use(): void {
    isUsed = true;
  }

  const isWanted = $derived(isInInbox || isUsed);
  const stops: (() => void)[] = [];
  let unread: Item[] = [];
  function read(seen: Item): void {
    if (isWanted) stops.push(board.readOnceActive(seen));
    else unread.push(seen);
  }
  $effect(() => {
    if (isWanted) for (const seen of unread.splice(0)) stops.push(board.readOnceActive(seen));
  });
  $effect(() => () => stops.forEach((stop) => stop()));
  $effect(() => {
    // Whoever came for a comment has read that, and not yet the post it stands under. And nobody has
    // read what is not there yet, or not shown.
    const isSeen = !isComment || (isTried && (isPostShown || isWhole));
    if (post && isSeen && hiddenIn.has(post.item)) read(post);
  });
  $effect(() => {
    // The page begins at the first of what is new, and what the row she has opened says may stand far
    // below. It is read all the same, but a call to her has to be seen.
    const said = comments.find((comment) => comment.item === rowItem);
    const known = said && board.row(said.item);
    if (!known || !hiddenIn.has(said.item)) return;
    const isCall = [...said.mentions, known.on_author, known.to_author].includes(board.me);
    if (!isCall) read(said);
  });

  // What stood above the field goes up with it when the keyboard comes, and down again.
  let scrolled = 0;
  let wasCovered = 0;
  $effect(() => {
    const top = scrolled + covered - wasCovered;
    if (covered !== wasCovered) scroll?.scrollTo({ top, behavior: 'instant' });
    wasCovered = covered;
  });

  // What she answers stays whole above the field, also while that grows, or shows its beginning if it
  // is taller. If she has scrolled it away, it stays away.
  const GAP_PX = 28;
  const ABOVE_PX = 10;
  /** How far the page has to go until `last` is whole above the field, and `first` still begins below
   * the edge. */
  function hiddenOf(box: Element, first: Element, last: Element): number {
    const { top, bottom } = box.getBoundingClientRect();
    return Math.min(
      last.getBoundingClientRect().bottom + GAP_PX - bottom,
      first.getBoundingClientRect().top - ABOVE_PX - top,
    );
  }
  const answered = $derived(post ? board.draft(post.item).to : null);
  $effect(() => {
    if (answered === null || !scroll) return;
    const box = scroll;
    const hidden = () => {
      const comment = box.querySelector(`[data-comment="${answered}"]`);
      return comment ? hiddenOf(box, comment, comment) : 0;
    };
    let isWhole = true;
    let height = box.clientHeight;
    // She scrolled only if the field has not grown since.
    const look = () => {
      // The last comment never has the whole gap below it.
      if (box.clientHeight === height) isWhole = hidden() <= GAP_PX;
    };
    const watcher = new ResizeObserver(() => {
      height = box.clientHeight;
      // Until it is known what has room only she moves the page, or she would seem to have scrolled.
      if (isComment && !isTried) return;
      if (isWhole && hidden() > 0) box.scrollBy({ top: hidden(), behavior: 'instant' });
    });
    watcher.observe(box);
    box.addEventListener('scroll', look, { passive: true });
    return () => {
      watcher.disconnect();
      box.removeEventListener('scroll', look);
    };
  });

  const authorOf = (item: number | null) =>
    loaded.find((comment) => comment.item === item)?.author ?? null;

  function whereIs(index: number): 'earlier' | 'between' | 'later' {
    if (index === parts.length - 1) return 'later';
    return index === 0 ? 'earlier' : 'between';
  }

  /** What the server answered when the comment was sent from here. */
  function answerTo(comment: Item) {
    for (const { state } of own)
      if (state.type === 'stored' && state.answer.item === comment.item) return state.answer;
    return null;
  }

  function noteOn(comment: Item): string | null {
    const answer = answerTo(comment);
    return answer && !answer.new ? `Posted once, at ${timeOf(answer.posted_at, now())}` : null;
  }

  /** After a press the same button of the next text can come under her hand, and the second press of a
   * double one is not for that. The keyboard needs no guard only because the focus goes with the
   * button, and not on to the next text. */
  async function unlessRepeated(act: () => void): Promise<void> {
    if (isRepeated()) return;
    const isByKey = document.activeElement?.matches('button:focus-visible');
    act();
    await tick();
    // The button is gone, and what she types on would be keys, and vote.
    const isWriting = post && board.draft(post.item).body !== '';
    if (isByKey && isWriting && document.activeElement === document.body) reply?.focus();
  }

  function retry(sent: Sent) {
    own = [...own, sent];
    sent.retry();
    followed = sent;
  }

  function takeBack(sent: Sent) {
    sent.takeBack();
    reply?.touch();
    reply?.focus();
  }

  export function press(vote: 'up' | 'down'): void {
    use();
    votes?.press(vote);
  }

  /** What the lit line or the button offers: the post behind a comment, then all of its text. */
  export function unfold(): void {
    // Nothing offers it as long as the post is not here.
    if (isComment && !post) return;
    use();
    if (isLine) void showPost();
    else if (isBare) isAsked = true;
    else onunfold();
  }

  /** Says where they stand, or no longer. What she is reading stays where it is. */
  async function turnOver() {
    use();
    const { top = 0, left = 0, width = 0, height = 0 } = scroll?.getBoundingClientRect() ?? {};
    const line = document
      .elementFromPoint(left + width / 2, top + height * 0.45)
      ?.closest('.markdown > *, article');
    const before = line?.getBoundingClientRect().top ?? 0;
    isOpened = !isOpened;
    await tick();
    const by = (line?.getBoundingClientRect().top ?? 0) - before;
    scroll?.scrollBy({ top: by, behavior: 'instant' });
  }

  /** What `w` does. Nothing where nobody hides anything. */
  export async function look(): Promise<void> {
    if (!hidden) return;
    if (!isLine && !isBare && !isAllShown) onunfold();
    await tick();
    await turnOver();
  }

  /** Whether there was something to close. */
  export function lookAway(): boolean {
    if (!isOpened) return false;
    void turnOver();
    return true;
  }

  let isReplyAwaited = false;
  export function write(): void {
    use();
    if (reply) reply.focus();
    else if (thread.post !== 'gone') {
      isReplyAwaited = true;
      awaitField();
    }
  }
  $effect(() => {
    if (reply && isReplyAwaited && isFieldAwaited()) reply.focus();
    if (reply) isReplyAwaited = false;
  });

  /** A page further, or back. */
  export function turn(pages: 1 | -1): void {
    use();
    const behavior = pages < 0 ? letGo() : 'auto';
    if (scroll) turnPage(scroll, pages, behavior);
  }

  /** The browser does it only for what has the focus. */
  export function turnTo(edge: 'start' | 'end'): void {
    use();
    if (edge === 'end') return goToEnd([], { isAtOnce: true, isPastHers: true });
    letGo();
    scroll?.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function showPost() {
    isPostShown = true;
    await tick();
    scroll?.scrollTo({ top: 0, behavior: 'instant' });
  }

  function answer(comment: Item) {
    if (!post) return;
    board.draft(post.item).to = comment.item;
    reply?.touch();
    reply?.focus();
  }

  function showSent(sent: Sent) {
    // What came before it stands above it.
    if (thread.waiting.length) thread.letIn();
    own = [...own, sent];
    isComing = false;
    followed = sent;
    // The field is lower now, and the second press of a double one would fall on a comment.
    const comments = scroll?.querySelector<HTMLElement>('.comments');
    if (comments) letThrough(comments);
  }

  /** What she has just sent stays in sight until it is stored, also if a refusal makes it longer.
   * That can take minutes, so only until she does anything. */
  let followed = $state.raw<Sent | null>(null);
  $effect(() => {
    if (!followed) return;
    if (followed.state.type === 'stored') followed = null;
    // At once, in the frame it comes in: later, a press meets what has moved under it by then.
    untrack(() => goToEnd([], { isAtOnce: true }));
    const acting = new AbortController();
    const { signal } = acting;
    const act = (event: Event) => {
      if (!('repeat' in event && event.repeat)) followed = null;
    };
    // The press that has sent it is past the window by now, and only its way up is left.
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchmove'])
      addEventListener(type, act, { capture: true, passive: true, signal });
    return () => acting.abort();
  });

  /** What is new waits below what she has not posted yet and below the offer to follow, or it would
   * push them down. It stays there until it is let in, whatever becomes of hers. */
  let wasLast = false;
  const isComingLast = $derived.by(
    () => (wasLast = thread.waiting.length > 0 && (wasLast || unsettled.length > 0)),
  );
  let last = $state<HTMLElement>();

  /** Those that waited come into sight, as far as they have room, and else from the first one on. */
  async function showNew() {
    const waiting = thread.waiting.map(({ item }) => item);
    thread.letIn();
    await tick();
    goToEnd(waiting);
  }

  /** Set while the page is on its way to the end. Says how she can go elsewhere by then: at once as
   * long as texts come in. They stop a glide in WebKit, and during one no browser keeps what she sees
   * in its place. */
  let endWay: (() => ScrollBehavior) | null = null;
  /** She goes back up by then. */
  function letGo(): ScrollBehavior {
    ledTo = undefined;
    if (!endWay) return 'auto';
    const behavior = endWay();
    endWay = null;
    // It glides, and would go on to where the end was.
    scroll?.scrollTo({ top: scroll.scrollTop, behavior: 'instant' });
    return behavior;
  }

  // Its watchers would go on asking when the post is gone.
  $effect(() => () => endWay?.());

  let ledTo: (() => Element | null | undefined | false) | undefined;
  /** Where she was led stays in its place when a text comes in: the browser holds only the top of the
   * page. Not once she has gone on from there. */
  setLetIn(async (draw) => {
    const led = isHeld ? null : ledTo?.();
    if (!led || !scroll) return draw();
    const foot = () => led.getBoundingClientRect().bottom;
    const { top, bottom } = scroll.getBoundingClientRect();
    const place = foot();
    draw();
    if (place <= top || place > bottom + 1) return;
    // It folds, and then gets its button.
    await tick();
    await tick();
    const by = led.isConnected ? foot() - place : 0;
    // Even one by nothing would end a glide.
    if (by) scroll?.scrollBy({ top: by, behavior: 'instant' });
  });

  /** The last comment stands above the field. If those after it are not shown, hers does, or the row
   * that says so. Of new ones the page shows as many as have room, with hers below them, and does not
   * move if all have. */
  function goToEnd(
    news: readonly number[] = [],
    { isAtOnce = false, isPastHers = false } = {},
  ): void {
    // The glide of the way before goes on: stopped and begun anew it would move the talk for longer.
    endWay?.();
    const box = scroll;
    const comments = box?.querySelector<HTMLElement>('.comments');
    if (!box || !comments) return;
    // Read once it is needed: before the watcher asks it would have the whole talk laid out.
    let from: number | null = null;
    /** The page glides a page at most. The whole way counts: while texts come in it is gone in small
     * steps. */
    const goBy = (by: number): ScrollToOptions => {
      const top = box.scrollTop + by;
      from ??= box.scrollTop;
      isAtOnce ||= Math.abs(top - from) > box.clientHeight;
      return { top, behavior: isAtOnce ? 'instant' : 'auto' };
    };
    const [first, newest] = [news.at(0), news.at(-1)].map((item) =>
      comments.querySelector(`[data-comment="${item}"]`),
    );
    const end = newest && unsettled.length ? comments.lastElementChild : newest;
    const hersOnly = () =>
      !isPastHers && isOpenEnded && comments.lastElementChild?.previousElementSibling;
    ledTo = first ? undefined : () => hersOnly() || comments.lastElementChild;
    const toEnd = () => {
      const below = (element: Element) =>
        element.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;
      if (first && end) {
        const by = hiddenOf(box, first, end);
        if (below(end) > 0 && by > 0) box.scrollTo(goBy(by));
        return;
      }
      const hers = hersOnly();
      const rest = (last?.offsetHeight ?? 0) + (room?.offsetHeight ?? 0);
      const by = hers ? below(hers) : box.scrollHeight - rest - box.clientHeight - box.scrollTop;
      // There is more below the end, and she may have gone on to it.
      if (by <= 0) return;
      const way = goBy(by);
      if (hers) hers.scrollIntoView({ block: 'nearest', behavior: way.behavior });
      else box.scrollTo(way);
    };
    let elsewhere: ScrollBehavior = 'instant';
    const watcher = new ResizeObserver(toEnd);
    watcher.observe(comments);
    // The offer to follow can come in below them later, and with the next text the page would jump.
    const others = new MutationObserver(toEnd);
    others.observe(box, { childList: true });
    // The last text may grow below the edge, and of that nobody tells the watcher. What is folded in
    // it gets its button only now.
    const stop = onceDrawn(comments, () => {
      elsewhere = 'auto';
      watcher.disconnect();
      others.disconnect();
      flushSync();
      toEnd();
      ledTo = undefined;
    });
    const leaving = new AbortController();
    const { signal } = leaving;
    endWay = () => {
      leaving.abort();
      watcher.disconnect();
      others.disconnect();
      stop();
      return elsewhere;
    };
    // Whoever goes down wants to the end. That she goes up has to be known before the page moves: with
    // the next text it is taken back, and `scroll` would tell of nothing.
    const passive = { passive: true, signal };
    box.addEventListener('wheel', ({ deltaY }) => deltaY < 0 && letGo(), passive);
    // The highest place of the finger. It trembles.
    let highest = 0;
    const touch = ({ type, touches: [finger] }: TouchEvent) => {
      const y = finger?.clientY ?? 0;
      if (type === 'touchmove' && y > highest + 10) letGo();
      highest = type === 'touchmove' ? Math.min(highest, y) : y;
    };
    box.addEventListener('touchstart', touch, passive);
    box.addEventListener('touchmove', touch, passive);
  }

  /** She has asked for the newest, and they are not there yet. */
  let isGoingToNewest = $state(false);
  $effect(() => {
    const last = thread.parts.at(-1);
    // Still on their way.
    if (!isGoingToNewest || (last && 'type' in last && last.reading)) return;
    isGoingToNewest = false;
    // They did not come.
    if (isOpenEnded) return;
    goToEnd();
    // What she pressed is gone, so the keyboard goes on from there. Not if she writes by now: the
    // next letters would be keys.
    if (document.activeElement !== document.body) return;
    const newest = [...(scroll?.querySelectorAll<HTMLElement>('[data-comment]') ?? [])].at(-1);
    if (!newest) return;
    newest.tabIndex = -1;
    newest.focus({ preventScroll: true });
  });

  /** Before its text is drawn it is too low to be scrolled there. */
  const atItsPlace: Attachment<HTMLElement> = (comments) => {
    const box = comments.parentElement;
    // She came for her own words, which stand at the end.
    if (location.hash === HERS) {
      goToEnd([], { isAtOnce: true });
      return () => letGo();
    }
    const wanted = untrack(() => (isComment || news.length ? 0 : top));
    if (!box || wanted === 0) return;
    return onceDrawn(box, () => {
      // Unless she has scrolled by then.
      if (box.scrollTop === 0) box.scrollTo({ top: wanted, behavior: 'instant' });
    });
  };

  const hasFirstNews = $derived(comments.some(({ item }) => item === news[0]));
  /** She has read the talk before, up to here. Where it goes on stands in sight, and the last one
   * she knows above it. If all of it has room, with the button below, the end of the page does. */
  const atItsNews: Attachment<HTMLElement> = (comments) => {
    const box = comments.parentElement;
    const [first] = untrack(() => news);
    if (!box) return;
    return onceDrawn(box, () => {
      const top = comments.querySelector<HTMLElement>(`[data-comment="${first}"]`)?.offsetTop;
      // Unless she has scrolled by then.
      if (top === undefined || box.scrollTop > 0) return;
      const end = box.scrollHeight - box.clientHeight;
      box.scrollTo({ top: Math.min(top - box.clientHeight / 4, end), behavior: 'instant' });
    });
  };
  // They may wait because she had the post open before.
  $effect(() => {
    if (thread.waiting.some(({ item }) => news.includes(item))) thread.letIn();
  });
  // Or lie behind what was not read yet. Each reading brings only the last of a gap, so it goes on
  // until the first of them is there.
  $effect(() => {
    const [first] = news;
    if (first === undefined || hasFirstNews) return;
    const at = thread.parts.findLastIndex((part) => 'type' in part);
    const [gap, after] = thread.parts.slice(Math.max(at, 0));
    const isPast = after !== undefined && !('type' in after) && after.item < first;
    if (gap && 'type' in gap && !gap.reading && !isPast) gap.readLast();
  });

  const isLit = (part: Item | Unshown | undefined) =>
    part !== undefined && !('type' in part) && news.includes(part.item);
  const lightAt = (index: number) =>
    isLit(parts[index]) ? { above: isLit(parts[index - 1]), below: isLit(parts[index + 1]) } : null;

  /** Once stored it needs no button, so the button goes before: hers would move. What waits or was
   * refused can take long, and others go on. */
  const isOnItsWay = $derived(
    unsettled.some(({ state }) => state.type !== 'refused' && !waitIn(state)),
  );
  /** Whoever wrote the post or a comment hears of every comment anyway. */
  const canFollowPost = $derived.by(() => {
    if (!post || !board.following || isOpenEnded || post.author === board.me) return false;
    return (
      board.following.posts.includes(post.item) ||
      (!isOnItsWay && comments.every(({ author }) => author !== board.me))
    );
  });
  let isRefused = $state(false);
  const full = $derived(isRefused ? fullOf(board) : null);

  /** All that stands before hers, as one gap. */
  function joined(before: readonly (Item | Unshown)[]): Unshown {
    return {
      type: 'gap',
      id: 'before',
      count: before.reduce((sum, part) => sum + ('type' in part ? part.count : 1), 0),
      items: null,
      answers: null,
      reading: null,
      readFirst: () => {},
      readLast: () => {
        isJoined = false;
        before.findLast((part) => 'type' in part)?.readLast();
      },
    };
  }

  /** What stands there stays folded. */
  function settle(): void {
    isJoined = isLate = isTried = isComing = true;
    isPushedOut = false;
    tried = TRIES.length;
  }

  function findHers(): Element | null | undefined {
    return scroll?.querySelector(`[data-comment="${item}"]`);
  }

  /** From the top of the page, with the margin that it has above the field. */
  function isInSight(): boolean {
    const hers = findHers();
    if (!scroll || !hers) return true;
    const bottom = hers.getBoundingClientRect().bottom + scroll.scrollTop;
    return bottom + GAP_PX <= scroll.getBoundingClientRect().bottom;
  }

  /** Where hers stood on the screen until the conversation came, and how high the head was. */
  let stood = 0;
  let headHeight = 0;
  $effect.pre(() => {
    if (!thread.post) return;
    stood = findHers()?.getBoundingClientRect().top ?? 0;
    headHeight = scroll?.querySelector<HTMLElement>('.by')?.offsetHeight ?? 0;
  });

  /** With the conversation the head can take another line or lose one, and again once its names are
   * measured. Hers stays where it stood, before anybody sees it elsewhere. */
  function staysPut(box: Element, room: HTMLElement): () => void {
    const head = box.querySelector<HTMLElement>('.by');
    // At the top of the page nothing can be scrolled down.
    if (head) head.style.minHeight = `${headHeight}px`;
    const putBack = () => {
      const down = (findHers()?.getBoundingClientRect().top ?? 0) - stood;
      if (!stood || !down) return;
      makeRoom(box, room, box.scrollTop + down);
      box.scrollBy({ top: down, behavior: 'instant' });
    };
    putBack();
    const watcher = new MutationObserver(putBack);
    if (head) watcher.observe(head, { childList: true, subtree: true, attributes: true });
    // She may scroll before every text is there.
    const follow = () => (stood = findHers()?.getBoundingClientRect().top ?? 0);
    box.addEventListener('scroll', follow, { passive: true });
    return () => {
      watcher.disconnect();
      box.removeEventListener('scroll', follow);
    };
  }

  /** Until then the conversation is invisible. */
  const triesRoom: Attachment<HTMLElement> = (comments) => {
    const box = comments.parentElement ?? comments;
    if (untrack(() => isLate)) {
      const leave = staysPut(box, box.lastElementChild as HTMLElement);
      const stop = onceDrawn(box, () => {
        leave();
        isComing = false;
      });
      return () => {
        leave();
        stop();
      };
    }
    let stop = onceDrawn(box, () => {
      isJoined = false;
      flushSync();
      // What has no room without its text has none with it, and need not be read.
      fold();
      stop = onceDrawn(box, fit);
    });
    const patience = setTimeout(() => {
      stop();
      settle();
      flushSync();
      isPushedOut = answersPost && !isInSight();
      stop = onceDrawn(box, () => (isComing = false));
    }, PATIENCE_MS);
    function fold() {
      while (tried < TRIES.length && box.scrollHeight > box.clientHeight) {
        tried += 1;
        flushSync();
      }
    }
    function fit() {
      const [before, wasPushedOut] = [tried, isPushedOut];
      fold();
      if (answersPost && !isPushedOut && tried === TRIES.length && !isInSight()) {
        isPushedOut = true;
        tried = 1;
        flushSync();
        fold();
      }
      if (tried !== before || isPushedOut !== wasPushedOut) {
        // Whoever came back by it is read anew.
        stop = onceDrawn(box, fit);
        return;
      }
      clearTimeout(patience);
      const left = parts.map((part) => ('type' in part ? part.id : null));
      const gaps = thread.parts
        .filter((part) => 'type' in part)
        .filter(({ id }) => !left.includes(id));
      opened = gaps.map(({ id }) => id);
      isTried = true;
      for (const gap of gaps) gap.readLast();
    }
    return () => {
      clearTimeout(patience);
      stop();
    };
  };

  /** A comment counts as read once it has stood on the screen. */
  const readOnceSeen = (comment: Item) => (element: HTMLElement) => {
    const watcher = new IntersectionObserver((entries) => {
      if (!entries.at(-1)?.isIntersecting) return;
      read(comment);
      watcher.disconnect();
    });
    watcher.observe(element);
    return () => watcher.disconnect();
  };

  // On the phone the post covers the list the focus was in. Only when it opens: when the window gets
  // narrow or she unfolds it while she writes, her words go on into the field.
  const takeFocus = (heading: HTMLElement) => {
    const isWriting = document.activeElement?.closest('.post form');
    if (!isWriting && untrack(() => isCovering)) heading.focus({ preventScroll: true });
  };
</script>

{#snippet coming()}
  <Coming
    {board}
    comments={thread.waiting}
    box={scroll}
    isBelowHers={isComingLast}
    onletin={() => thread.letIn()}
    onpress={showNew}
  />
{/snippet}

{#snippet sending()}
  {#each unsettled as sent, index (sent)}
    <Sending
      {board}
      {sent}
      answers={authorOf(toComment(sent))}
      step={steps[end + index] ?? 0}
      lines={linesAt(steps, end + index)}
      isJustSent={own.includes(sent)}
      onretry={() => unlessRepeated(() => retry(sent))}
      ontakeback={() => unlessRepeated(() => takeBack(sent))}
      onthrowaway={() => unlessRepeated(() => sent.throwAway())}
    />
  {/each}
{/snippet}

{#if isLine}
  <Which
    title={unturned(title)}
    author={post?.author ?? row?.on_author ?? null}
    {post}
    {count}
    onclick={showPost}
  />
{/if}
<div
  data-key="Space"
  class={{ scroll: true, under: isLine, held: isHeld, trying: isComment && !isTried }}
  bind:this={scroll}
  onscroll={({ currentTarget }) => {
    // It still comes once the page has gone, and then the box says 0.
    if (!currentTarget.isConnected) return;
    scrolled = currentTarget.scrollTop;
    onscrolled(scrolled);
  }}
>
  <!-- Where the list is in sight it stands there. -->
  {#if board.waitsForTab && isCovering}
    <p class="nil"><Elsewhere /></p>
  {/if}
  {#if title && !isLine}
    <h1 tabindex="-1" {@attach takeFocus}>
      {#if isOpened}<Opened text={title} />{:else}<bdi>
          <WholeNames text={unturned(title)} />
        </bdi>{/if}
    </h1>
    {#if head}
      {const author = $derived({ type: 'author', name: head.author } as const)}
      <div class="by" bind:clientWidth={byWidth}>
        <Somebody swarm={board.swarm} name={head.author} isBird>
          <Bird name={head.author} size={40} grey={head.rating?.badly} />
        </Somebody>
        <div>
          <p>
            <b bind:offsetWidth={nameWidth}>
              <Somebody swarm={board.swarm} name={head.author}>{head.author}</Somebody>
            </b>
            {#if isFollowBehind && canFollow}
              <span class="behind">
                <Follow
                  {board}
                  source={author}
                  look="word"
                  onrefused={(isSo) => (isRefused = isSo)}
                />
              </span>
            {/if}
            {#if !isCovering}
              <!-- Made anew with the first rating, it is measured at once, and not after the next frame. -->
              {#key head.rating === null}
                <span bind:offsetWidth={ratedWidth}><Rated rating={head.rating} /></span>
              {/key}
            {/if}
          </p>
          <p>
            {#if isCovering && head.rating?.badly}<Rated rating={head.rating} />{/if}
            {#if head.posted_at !== null}<Age at={head.posted_at} />{/if}
            {#each topics as name (name)}
              <a
                href={addressOf(board.swarm, {
                  source: { type: 'topic', name },
                  words: '',
                  item: null,
                })}
              >
                #{name}
              </a>
            {/each}
            {#if isCovering && !head.rating?.badly}
              <span class="record"><Rated rating={head.rating} /></span>
            {/if}
          </p>
          {#if full && isFollowBehind}
            <p class="full" role="status"><span><FullNote {full} /></span></p>
          {/if}
        </div>
        {#if canFollow && !isCovering}
          <span class={{ follow: true, out: isFollowBehind }} bind:offsetWidth={followWidth}>
            <Follow {board} source={author} look="named" onrefused={(isSo) => (isRefused = isSo)} />
          </span>
        {/if}
      </div>
      {#if full && !isFollowBehind}
        <p class="full below" role="status"><FullNote {full} /></p>
      {/if}
    {/if}
    {#if post}
      {#if !isComment || isTried || !isJoined}{@render text(post)}{/if}
    {:else if isBare}
      <div class="text bare awaited"><div class="acts"><i></i></div></div>
    {:else}
      <p class="opening">{kind?.type === 'post' ? row?.listed.opening : ''}</p>
      {#if board.offlineSince !== null}
        {#if !board.isOutdated}
          <p class="nil">The rest comes when the connection is back.</p>
        {/if}
      {:else}
        <div class="bars"><i></i><i></i><i></i></div>
      {/if}
    {/if}
  {/if}
  {#if post}
    {#if isLine}<div class="above">{@render word()}</div>{/if}
    <div
      class={{ comments: true, coming: isComing }}
      {@attach isTried &&
        ((comments: HTMLElement) =>
          room &&
          hold(
            comments,
            room,
            item,
            () => isHeld,
            () => isLate,
          ))}
      {@attach atItsPlace}
      {@attach isComment && triesRoom}
      {@attach hasFirstNews && atItsNews}
    >
      {#if isUnsure && found && parts[0] === found}<div class="strip"></div>{/if}
      {#each parts as part, index ('type' in part ? part.id : part.item)}
        {#if 'type' in part}
          {#if index === parts.length - 1}{@render sending()}{/if}
          <Gap
            gap={part}
            where={whereIs(index)}
            asker={found?.author}
            lines={index < end ? linesAt(seated, index) : []}
            onfurther={() => {
              letGo();
              const above = parts[index - 1];
              ledTo = () =>
                above && 'item' in above && scroll?.querySelector(`[data-comment="${above.item}"]`);
              part.readFirst();
            }}
            onnewest={() => {
              part.readLast();
              isGoingToNewest = true;
            }}
          />
        {:else}
          <div
            {@attach () => untrack(() => forget(part.item))}
            {@attach (!isComment || isTried) && hiddenIn.has(part.item) && readOnceSeen(part)}
          >
            <Comment
              {board}
              comment={part}
              isAnswer={toComment(part) !== null}
              answers={authorOf(toComment(part))}
              step={steps[index] ?? 0}
              lines={linesAt(seated, index)}
              isFound={part.item === item}
              light={lightAt(index)}
              isJustSent={answerTo(part) !== null}
              opening={isLate && part.item === item
                ? row?.listed.opening || null
                : isComing
                  ? null
                  : ''}
              {isOpened}
              onhidden={(count) => hiddenIn.set(part.item, count)}
              note={noteOn(part)}
              onreply={() => answer(part)}
            />
            <Told answer={answerTo(part)} />
          </div>
        {/if}
      {/each}
      <!-- Asked first: it has to hear also that nothing waits any more. -->
      {#if !isComingLast && thread.waiting.length}{@render coming()}{/if}
      {#if !isOpenEnded}{@render sending()}{/if}
    </div>
    {#if canFollowPost}
      <div class={{ end: true, only: count === 0 && unsettled.length === 0 }}>
        <Follow {board} source={{ type: 'post', item: post.item }} />
      </div>
    {/if}
    {#if isComingLast}
      <div class="last" bind:this={last}>{@render coming()}</div>
    {/if}
    <div bind:this={room} hidden={!isHeld}></div>
  {:else if known}
    <div class="comments">
      <div class="strip"></div>
      <Comment
        {board}
        comment={known}
        isAwaited
        isAnswer={toComment(known) !== null}
        answers={row?.to_author ?? null}
        step={0}
        lines={[]}
        isFound
        opening={known.opening || null}
      />
      {#if board.offlineSince !== null && !board.isOutdated}
        <p class="nil">The rest comes when the connection is back.</p>
      {/if}
    </div>
  {/if}
</div>
{#if known}<div class="field"></div>{/if}
{#if post}
  <Until {board} sents={unsettled} />
  <Reply
    bind:this={reply}
    {board}
    {post}
    {isSeveral}
    {people}
    {hasOthers}
    commented={loaded.map(({ author }) => author)}
    came={isComment ? item : null}
    answers={authorOf(board.draft(post.item).to)}
    isPhone={isCovering}
    isSaid={unsettled.some(({ state }) => isPutOff(state))}
    ontouch={() => {
      use();
      ontouch();
    }}
    onsent={showSent}
  />
{/if}

{#snippet word()}
  {#if hidden}
    <span class="hidden" data-key="w">
      <ShowHidden count={hidden} {isOpened} onclick={turnOver} />
    </span>
  {/if}
{/snippet}

{#snippet text(post: Item)}
  <div
    class={{ text: true, bare: isBare, asked: isAsked }}
    {@attach !isBare && (() => untrack(() => forget(post.item)))}
  >
    {#if !isBare}
      <!-- It can come in above what she sees by then. -->
      <div {@attach isAsked && hiddenIn.has(post.item) && readOnceSeen(post)}>
        <Body
          body={post.body}
          mentions={post.mentions}
          swarm={board.swarm}
          files={post.files}
          opening={isAsked ? null : (row?.listed.kind.type === 'post' && row.listed.opening) || ''}
          folded={isAllShown ? null : isComment && !isPostShown ? 'block' : 'section'}
          {isOpened}
          onhidden={(count) => hiddenIn.set(post.item, count)}
          onfolded={(files) => (foldedFiles = files)}
          onfound={onunfold}
        />
      </div>
    {/if}
    <div class="acts">
      {#if post.author !== board.me || post.votes.up || post.votes.down || count}
        <div class="numbers">
          {#if post.author !== board.me}
            <Votes bind:this={votes} {board} item={post.item} votes={post.votes} />
          {:else if balanceOf(post.votes).count}
            <span class="tally">
              <Icon name={balanceOf(post.votes).side} size={15} />{balanceOf(post.votes).count}
            </span>
          {/if}
          <!-- With it the row can take a second line on the phone, and hers would move. -->
          {#if !isBare && post.votes.up && post.votes.down}
            <span class="split">{post.votes.up} up, {post.votes.down} down</span>
          {/if}
          {#if count}
            <span class="count">
              <Icon name="talk" />{count}
              <span>{count === 1 ? 'comment' : 'comments'}</span>
            </span>
          {/if}
        </div>
      {/if}
      {#if !isAllShown}<span
          class={{ unfold: true, more: isBare || foldedFiles !== null }}
          data-key="Enter"
        >
          {#if isBare}
            <Unfold onclick={() => (isAsked = true)}>Read the post<Icon name="unfold" /></Unfold>
          {:else}
            <Unfold files={foldedFiles ?? 0} onclick={onunfold} />
          {/if}
        </span>{/if}
      {@render word()}
    </div>
  </div>
{/snippet}

<style>
  .scroll {
    flex: 1;
    min-height: 0;
    /* A line is at most 680 long, and the column in the middle. Reply stands on the same axis. */
    padding: 36px max(56px, 50% - 340px) 28px;
    overflow: auto;
    scrollbar-width: none;
  }

  @media (prefers-reduced-motion: no-preference) {
    .scroll {
      scroll-behavior: smooth;
    }
  }

  /* The page does it itself. Both together would move it twice. */
  .held {
    overflow-anchor: none;
  }

  /* The post is a line above it. */
  .under {
    padding-top: 22px;

    .comments {
      padding-top: 0;
    }
  }

  h1 {
    color: var(--text-1);
    font-size: 26px;
    font-weight: 650;
    line-height: 33px;
    letter-spacing: -0.016em;
    overflow-wrap: anywhere;
    text-wrap: balance;
    /* As the text below it, for marks piled on a letter. */
    clip-path: inset(-4px);

    &:focus-visible {
      outline: 0;
    }
  }

  .by {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 18px 0;
    line-height: 19px;

    > div {
      min-width: 0;
    }

    p {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 9px;
      color: var(--text-3);
      font-size: 13px;
      line-height: 20px;
    }

    b {
      color: var(--text-1);
      font-size: 14px;
      font-weight: 600;
    }

    a {
      text-decoration: none;

      &:hover {
        color: var(--text-1);
      }
    }
  }

  .follow {
    margin-left: auto;
  }

  .follow {
    display: grid;
    justify-items: end;
  }

  .out {
    position: absolute;
    right: 0;
    visibility: hidden;
  }

  .behind {
    display: flex;
    flex: 1 1 17px;
    min-width: 17px;
    max-width: max-content;
  }

  .behind :global(button) {
    flex: 0 1 auto;
    min-width: 0;
    margin: 0 0 0 2px;
    color: var(--text-2);
    font-size: 14px;
    line-height: 20px;

    &:global([aria-pressed='true']) {
      color: var(--text-3);
    }
  }

  /* What has no room beside the topics goes to a second row, and that is not shown. */
  .record {
    display: flex;
    flex: 1 1 0;
    flex-wrap: wrap;
    height: 20px;
    overflow: hidden;

    &::before {
      width: 1px;
      height: 20px;
      content: '';
    }
  }

  .hidden {
    margin-left: auto;
  }

  .above {
    display: flex;

    &:not(:empty) {
      margin-bottom: 14px;
    }
  }

  /* Only if there is more than what is shown. */
  .unfold {
    display: none;
  }

  /* It keeps its place until it is known whether there is more. */
  .asked:has(:global(.first)) .unfold {
    display: block;
    visibility: hidden;
  }

  .more {
    display: block;

    /* First the rest, then this. */
    + .hidden {
      display: none;
    }
  }

  /* Until its text is drawn nothing stands below it, or that would fall down. She may see it if she
     has asked for the text. */
  .text:not(.asked):is(:has(:global(.first)), :has(:global(.markdown:empty))) {
    .acts,
    ~ * {
      visibility: hidden;
    }
  }

  /* As far down as the page has air at its end, or its rim would be in sight. */
  .last {
    display: flow-root;
    padding-top: 28px;
  }

  .trying > :is(.text, .comments, .end, .last) {
    visibility: hidden;
  }

  /* From hers on one after the other, so that nothing moves that she sees. */
  .coming
    > div:is(:has(:global(.found)), :has(:global(.found)) ~ div):has(
      :global(:is(.first, .markdown:empty))
    )
    ~ :global(*) {
    visibility: hidden;
  }

  .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    /* What has no room beside the numbers stands 12 below them. */
    gap: 12px 20px;
    min-height: 51px;
    margin-top: 14px;
    padding-bottom: 18px;
    border-bottom: 1px solid var(--edge);
    font-variant-numeric: tabular-nums;

    .bare > & {
      margin-top: 0;
    }

    > .unfold:first-child {
      margin-left: auto;
    }

    /* Her own post, on which nobody has said anything yet. */
    &:not(:has(> :not(.unfold))) {
      min-height: 0;
      margin-top: 20px;
      padding-bottom: 0;

      > .unfold {
        padding-bottom: 18px;
      }
    }
  }

  .numbers {
    display: flex;
    /* The rest of the post stands at the right, and at the left if it has a line of its own. */
    flex: auto;
    align-items: center;
    gap: 20px;
    min-width: 0;

    > :global(*) {
      flex: none;
    }
  }

  .tally,
  .count {
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 500;
  }

  .tally {
    gap: 4px;
    color: var(--text-2);
  }

  /* Where it gets tight first the word gives way: it only takes what is left, or wraps out of
     sight. */
  .numbers > .count {
    flex: 1 1 auto;
    min-width: 0;

    > span {
      display: flex;
      flex: 1;
      flex-wrap: wrap;
      overflow: hidden;
      width: 0;
      max-width: max-content;
      height: 1lh;
      margin-left: -2px;

      &::before {
        width: 1px;
        height: 1lh;
        margin-right: -1px;
        content: '';
      }
    }
  }

  .split {
    margin-left: -8px;
    color: var(--text-3);
    font-size: 13px;
  }

  /* The place of what is not known yet: how many stand before hers, the numbers, the reply. */
  .strip {
    height: 42px;
  }

  .awaited .acts i {
    height: 32px;
  }

  .field {
    flex: none;
    height: 62px;
  }

  .comments {
    /* --edge-strong as it looks on the sheet, but solid: pieces of a line lie on each other. */
    --thread: light-dark(
      color-mix(in srgb, #000 12.55%, var(--sheet)),
      color-mix(in srgb, #fff 12.16%, var(--sheet))
    );

    padding-top: 20px;
  }

  /* A short one of hers comes only once it is drawn: for a frame its source would stand there, at another
   * height. If it is not drawn by then she sees the source. Its head measures itself and needs a box. */
  .comments :global(.sent:has(.first:not([hidden]))) {
    animation: unseen 0.1s;
  }

  @keyframes unseen {
    from,
    to {
      overflow: hidden;
      height: 0;
      padding: 0;
      visibility: hidden;
    }
  }

  /* It ends the talk, and is not in the column of its comments: there it would be about whoever spoke
   * last. */
  .end {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 14px;
    margin-top: 22px;
    padding: 16px 0 10px;
    border-top: 1px solid var(--edge-strong);
  }

  /* The line below the post is right above it. */
  .only {
    margin-top: 0;
    padding-top: 0;
    border-top: 0;
  }

  .full {
    color: var(--text-2);
  }

  /* 8 below the button, which ends 4 above the bird. */
  .below {
    width: max-content;
    max-width: 50%;
    margin: -14px 0 18px auto;
    font-size: 13px;
    line-height: 18px;
    text-align: right;
  }

  .opening {
    color: var(--text-body);
    font-size: 15px;
    line-height: 24px;
    overflow-wrap: anywhere;
  }

  .nil {
    margin-top: 12px;
    color: var(--text-3);
    font-size: 15px;
  }

  .bars {
    padding-top: 15px;
    animation: 0.15s 0.3s both show;

    i {
      display: block;
      width: 96%;
      height: 9px;
      margin: 4px 0 15px;
      border-radius: 5px;
      background: var(--on);
    }

    i + i {
      width: 91%;
    }

    i + i + i {
      width: 58%;
    }
  }

  @keyframes show {
    from {
      opacity: 0;
    }
  }

  :global([data-width='middle']) .scroll {
    padding: 32px max(32px, 50% - 340px) 28px;
  }

  :global([data-width='narrow']) {
    .scroll {
      padding: 28px 28px 24px;
    }

    h1 {
      font-size: 23px;
      line-height: 29px;
    }
  }

  :global([data-width='phone']) {
    .scroll {
      padding: 6px 18px 24px;
    }

    .under {
      padding-top: 18px;
    }

    h1 {
      font-size: 22px;
      line-height: 28px;
      text-wrap: pretty;
    }

    .acts {
      /* At 360 px all three stand in one line with a smaller gap. The other 10 between two lines are
       * in the button, which is higher for the thumb. */
      gap: 2px clamp(8px, 100vw - 350px, 14px);
    }

    .awaited .acts i {
      height: 40px;
    }

    .numbers {
      column-gap: inherit;

      &:has(.split) {
        column-gap: 14px;
      }
    }

    .split {
      margin-inline: -2px;
    }

    .hidden {
      flex-basis: 100%;
      margin-left: 0;
    }

    /* The whole row takes the thumb. */
    .end > :global(button::after) {
      position: absolute;
      inset: 0;
      content: '';
    }
  }
</style>
