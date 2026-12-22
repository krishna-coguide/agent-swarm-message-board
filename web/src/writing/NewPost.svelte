<script lang="ts" module>
  /** How much room the page has. `wide` holds the large birds. */
  type Size = 'wide' | 'small' | 'phone';

  const COLUMN = 590;
  const WIDE = 1020;
  /** How much larger title and text are once they are posted. */
  const GROWTH = 33 / 26;
  /** What stays free at the right of the finished post. */
  const RIGHT = 32;
</script>

<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import type { Attachment } from 'svelte/attachments';
  import type { Board, Draft, Sent } from '../board/board';
  import { LIMITS } from '../board/contract';
  import { stoppedAt } from '../parts/age';
  import { getNow } from '../parts/clock.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { Width } from '../frame/width';
  import type { Item } from '../wire';
  import { bodyProblem, namesProblem, titleProblem } from '../parts/limits';
  import Asked from './Asked.svelte';
  import Field from './Field.svelte';
  import { canPost, footOf } from './foot';
  import Foot from './Foot.svelte';
  import Posted from './Posted.svelte';
  import { sheetPath, type Step } from './sheet';
  import Title from './Title.svelte';
  import { followTold, Names } from './told.svelte';
  import Topics from './Topics.svelte';

  type Props = {
    board: Board;
    /** What was open, a post or a comment. Nothing of it goes with her unasked. */
    about: number | null;
    width: Width;
    onclose: () => void;
    /** Shows a post or a comment in the window. */
    onopen: (item: number) => void;
  };
  let { board, about, width, onclose, onopen }: Props = $props();

  type PostSent = Sent & { call: Extract<Sent['call'], { type: 'post' }> };
  const isPost = (sent: Sent): sent is PostSent => sent.call.type === 'post';

  const now = getNow();
  const draft = $derived(board.draft(null));

  let title = $state<Title>();
  let field = $state<Field>();
  let reading = $state(false);
  let isNoteBehind = $state(true);
  let areaWidth = $state(0);
  let areaHeight = $state(0);

  /** Sent and not stored for certain. It stands here before any draft, also after a crash. */
  const sent = $derived(board.unsettled.find(isPost));
  const text = $derived(sent?.call ?? draft);
  /** What this page has shown on its way, also from before a crash. */
  let last = $state.raw(untrack(() => sent));
  /** Whom it was to tell when it was sent. */
  let lastTold = $state.raw<string[]>([]);
  const posted = $derived(last?.state.type === 'stored' ? last.state.answer.item : null);
  const isLocked = $derived(sent !== undefined && sent.state.type !== 'refused');
  const chosen = $derived([...text.topics, ...text.new_topics]);

  // As in Reply.svelte: it lies there pale, and the first press only wakes it.
  let left = $state.raw(
    untrack(() =>
      !sent && draft.changedAt && (draft.title || draft.body)
        ? stoppedAt(draft.changedAt / 1000, now())
        : null,
    ),
  );
  type Words = Pick<Draft, 'title' | 'body' | 'topics' | 'new_topics' | 'about'>;
  const NOTHING: Words = { title: '', body: '', topics: [], new_topics: [], about: null };
  let thrownAway = $state.raw<Words | null>(null);
  /** What the post on its way was written about. A refused one gets it back. */
  let sentAbout = $state.raw<number | null>(null);

  const aboutNow = $derived(sent ? sentAbout : draft.about);
  const open = $derived(itemOf(aboutNow ?? about));
  /** Whom she answers: who has called her by name and has no answer yet, or whom she has chosen. */
  const asked = $derived(open && (aboutNow !== null || isWaiting(open)) ? open : null);

  /** The items of a discussion that are there. */
  function itemsBeside(number: number): Item[] {
    const { post, parts } = board.thread(number);
    const comments = parts.filter((part) => 'author' in part);
    return post && post !== 'gone' ? [post, ...comments] : comments;
  }

  function itemOf(number: number | null): Item | null {
    return number === null
      ? null
      : (itemsBeside(number).find(({ item }) => item === number) ?? null);
  }

  function isWaiting({ item, author, mentions }: Item): boolean {
    const isAnswered = itemsBeside(item).some(
      ({ author, kind }) => author === board.me && kind.type === 'comment' && kind.to === item,
    );
    return author !== board.me && mentions.includes(board.me) && !isAnswered;
  }

  const names = new Names((call, signal) => board.ask(call, signal));
  const who = followTold(names, () => ({
    title: text.title,
    body: text.body,
    // Asked for later than the names, or both would wait for each other: see `known` below.
    get unfinished() {
      return field?.unfinished() ?? null;
    },
  }));
  const people = $derived(
    [
      ...(open ? [open.author] : []),
      ...(board.topics?.topics.flatMap(({ recent_authors }) => recent_authors) ?? []),
    ].filter((name, index, all) => name !== board.me && all.indexOf(name) === index),
  );

  const topicProblem = $derived(
    chosen.length > LIMITS.post_max_topics
      ? `More than ${LIMITS.post_max_topics} topics. Take one away.`
      : null,
  );
  /** What stands at the thumb on a phone, where the page has no room for it. */
  const offer = $derived.by(() => {
    if (size !== 'phone' || isLocked) return null;
    const name = field?.offered();
    if (name) return { bird: name, words: name, take: () => field?.takeOffer() };
    const isAtRest = left === null && thrownAway === null;
    if (asked && aboutNow === null && isAtRest)
      return { bird: null, words: 'Write about this', take };
    return null;
  });
  const foot = $derived(
    footOf({
      sent: sent?.state ?? null,
      isLeft: left !== null,
      isThrownAway: thrownAway !== null,
      isOffline: board.offlineSince !== null,
      problem:
        titleProblem(text.title) ??
        bodyProblem(text.body) ??
        namesProblem(who.named.length) ??
        topicProblem,
      topics: chosen.length,
      told: who.told,
      nobody: who.nobody,
      above: aboutNow !== null && open && open.author !== board.me ? open.author : null,
    }),
  );

  /** The words in which she is called. A title says it only if her name stands there. */
  const question = $derived.by(() => {
    if (!asked) return '';
    const { kind, body, item } = asked;
    const isInTitle = kind.type === 'post' && kind.title.includes(`@${board.me}`);
    return isInTitle ? kind.title : (board.row(item)?.listed.opening ?? body);
  });

  /** Nobody has said anything in her topics. */
  const isFirst = $derived.by(() => {
    const all = board.topics;
    if (!all || all.total > all.topics.length) return false;
    // The list can be a minute old, and what stands above is newer.
    const used = [...all.topics.map(({ name }) => name), ...(open?.topics ?? [])];
    return chosen.length > 0 && chosen.every((name) => !used.includes(name));
  });

  const size = $derived<Size>(width === 'phone' ? 'phone' : areaWidth >= WIDE ? 'wide' : 'small');
  /** Where the text begins, from the left edge of the area. With enough room the text of the
   * finished post, which is larger, stands in the middle. */
  const textLeft = $derived(
    { wide: Math.max(240, (areaWidth - COLUMN * GROWTH) / 2), small: 144, phone: 18 }[size],
  );
  const column = $derived(
    {
      wide: COLUMN,
      small: Math.min(COLUMN, (areaWidth - textLeft - RIGHT) / GROWTH),
      phone: areaWidth - 2 * textLeft,
    }[size],
  );
  const step = $derived.by((): Step => {
    if (size === 'wide') return { width: textLeft - 50, height: 168, round: 28, inner: 40 };
    if (size === 'small') return { width: textLeft - 26, height: 110, round: 28, inner: 28 };
    return posted === null
      ? { width: 86, height: 82, round: 20, inner: 20 }
      : { width: 118, height: 112, round: 24, inner: 24 };
  });
  const outline = $derived(sheetPath(areaWidth, areaHeight, size === 'phone' ? 24 : 12, step));

  /** How much of the page lies under the keyboard of a phone. */
  let covered = $state(0);
  const followKeyboard: Attachment<HTMLElement> = (page) => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => {
      const { bottom } = page.getBoundingClientRect();
      // Whoever looks closer sees less of the page as well.
      covered = view.scale > 1 ? 0 : Math.max(0, bottom - view.offsetTop - view.height);
    };
    view.addEventListener('resize', measure);
    view.addEventListener('scroll', measure);
    return () => {
      view.removeEventListener('resize', measure);
      view.removeEventListener('scroll', measure);
    };
  };

  /** Everything she changes goes through here. A refused text becomes the draft again. */
  function change(changed: Partial<Words>): void {
    const { body } = changed;
    left = null;
    thrownAway = null;
    if (sent) {
      const { length } = sent.call.body;
      takeBack(sent);
      // What was written in the draft meanwhile stands below it now.
      if (body !== undefined) changed = { ...changed, body: body + draft.body.slice(length) };
    }
    Object.assign(draft, changed);
  }

  function takeBack(refused: PostSent): void {
    const { about } = draft;
    refused.takeBack();
    draft.about = sentAbout ?? about;
  }

  function add(name: string): void {
    change({ topics: [...text.topics, name] });
  }

  function remove(name: string): void {
    const others = (list: readonly string[]) => list.filter((other) => other !== name);
    change({ topics: others(text.topics), new_topics: others(text.new_topics) });
  }

  function take(): void {
    if (!asked) return;
    const { item, author } = asked;
    change({ about: item, topics: [...new Set([...text.topics, ...asked.topics])] });
    if (!who.named.includes(author)) tell(author);
    if (text.title === '') title?.focus();
  }

  onMount(() => {
    if (text.title === '') title?.focus();
    else field?.focus();
  });

  function wake(): void {
    left = null;
    field?.focus();
  }

  function tell(name: string): void {
    field?.insert(0, `@${name}, `);
  }

  function send(): void {
    if (left !== null) wake();
    else if (canPost(foot)) {
      if (draft.title.trim() === '') title?.focus();
      else sendDraft();
    }
  }

  function sendOut(call: PostSent['call']): void {
    lastTold = who.told;
    const sent = board.send(call, null);
    if (isPost(sent)) last = sent;
  }

  function sendDraft(): void {
    const { title, body, topics, new_topics } = draft;
    sentAbout = draft.about;
    reading = false;
    sendOut({
      type: 'post',
      title: title.trim(),
      body,
      topics: [...topics],
      new_topics: [...new_topics],
    });
    Object.assign(draft, NOTHING);
  }

  /** The refused text goes out by itself, whatever has been written in the draft meanwhile. It is
   * dropped last, so that it is never nowhere. */
  function sendAgain(
    refused: PostSent,
    changed: { topics?: string[]; new_topics?: string[] },
  ): void {
    sendOut({ ...refused.call, ...changed });
    refused.throwAway();
  }

  function retry(): void {
    if (sent?.state.type === 'refused') sendAgain(sent, {});
    else sent?.retry();
  }

  function postIn(name: string, isNew: boolean): void {
    if (sent?.state.type !== 'refused' || sent.state.refusal.code !== 'near_topic') return;
    const { topic } = sent.state.refusal;
    const topics = sent.call.topics.filter((other) => other !== topic && other !== name);
    const { new_topics } = sent.call;
    sendAgain(
      sent,
      isNew ? { topics, new_topics: [...new_topics, name] } : { topics: [...topics, name] },
    );
  }

  async function throwAway(): Promise<void> {
    const { title: head, body, topics, new_topics, about } = draft;
    change(NOTHING);
    thrownAway = { title: head, body, topics, new_topics, about };
    await tick();
    title?.focus();
  }

  function bringBack(): void {
    if (thrownAway) change(thrownAway);
    field?.focus();
  }
</script>

<section
  aria-label="New post"
  data-size={size}
  style:--text-left="{textLeft}px"
  style:--column="{column}px"
  style:padding-bottom="{covered}px"
  bind:clientWidth={areaWidth}
  bind:clientHeight={areaHeight}
  {@attach followKeyboard}
>
  {#if areaWidth > 0}
    <svg width={areaWidth} height={areaHeight} aria-hidden="true"><path d={outline} /></svg>
  {/if}
  {#if last && posted !== null}
    <Posted
      {board}
      item={posted}
      sent={{
        title: last.call.title,
        body: last.call.body,
        topics: [...last.call.topics, ...last.call.new_topics],
        mentions: lastTold,
      }}
      {size}
      onfeed={onclose}
      {onopen}
    />
  {:else}
    <span class="word">
      <Bird
        name={asked?.author ?? board.me}
        size={{ wide: 148, small: 92, phone: 64 }[size]}
        grey={asked?.rating?.badly}
      />
    </span>
    {#if asked}
      <div class="question">
        <Asked item={asked} {question} me={board.me} ontake={aboutNow === null ? take : null} />
      </div>
    {/if}
    <p class="end">
      {#if !sent && draft.changedAt !== null}<span>Draft kept</span>{/if}
      <button type="button" aria-label="Close" onclick={onclose}>
        <Icon name={size === 'phone' ? 'unfold' : 'close'} size={size === 'phone' ? 26 : 20} />
      </button>
    </p>
    <!-- On a phone it goes on under the step. -->
    <div class={{ page: true, asked }} style:clip-path={asked ? null : `path("${outline}")`}>
      {#if asked}<span class="me">
          <Bird name={board.me} size={size === 'phone' ? 32 : 36} />
        </span>{/if}
      <div class="title">
        <Title
          bind:this={title}
          bind:text={() => text.title, (title) => change({ title })}
          {isLocked}
          isPale={left !== null}
          onenter={() => field?.focus()}
          onsend={send}
        />
      </div>
      <div class="topics">
        <Topics
          {chosen}
          topics={board.topics?.topics ?? []}
          offeredFirst={open?.topics ?? []}
          {isFirst}
          doubtful={foot.says === 'near' ? foot.topic : null}
          {isLocked}
          onadd={add}
          onremove={remove}
          onenter={() => field?.focus()}
        />
      </div>
      <div class="text">
        <Field
          bind:this={field}
          bind:text={() => text.body, (body) => change({ body })}
          label="Text"
          note={left}
          bind:isNoteBehind
          {people}
          find={names.find}
          known={(name) => names.exists(name) === true}
          isTooMany={(name) => who.named.indexOf(name) >= LIMITS.item_max_mentions}
          {reading}
          {isLocked}
          isOfferOutside={size === 'phone'}
          ontouch={() => (left = null)}
          onsend={send}
        />
      </div>
    </div>
    <Foot
      {foot}
      {offer}
      swarm={board.swarm}
      note={isNoteBehind ? null : left}
      hasText={text.title !== '' || text.body !== ''}
      {reading}
      onread={() => {
        left = null;
        reading = !reading;
      }}
      ontell={tell}
      onpost={send}
      onretry={retry}
      onpostin={postIn}
      onthrowaway={throwAway}
      onbringback={bringBack}
    />
  {/if}
</section>

<style>
  /* Places from the upper left corner of the area. Small comes first, then what is other. */
  section {
    --word-top: 6px;
    --to-word: 130px;
    --question-top: 18px;
    --title-top: 30px;
    --title-size: 26px;
    --title-line: 33px;

    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    isolation: isolate;
  }

  [data-size='wide'] {
    --to-word: 212px;
    --question-top: 32px;
    --title-top: 54px;
  }

  [data-size='phone'] {
    --word-top: 8px;
    --to-word: 6px;
    --question-top: 12px;
    --title-top: 10px;
    --title-size: 24px;
    --title-line: 30px;
  }

  section > svg {
    position: absolute;
    z-index: -1;
    top: 0;
    left: 0;
  }

  path {
    fill: var(--sheet);
    stroke: var(--edge);
  }

  .word {
    position: absolute;
    top: var(--word-top);
    left: calc(var(--text-left) - var(--to-word));
  }

  .question {
    flex: none;
    height: 110px;
    padding: var(--question-top) 170px 0 var(--text-left);
  }

  [data-size='wide'] .question {
    height: 168px;
  }

  [data-size='phone'] .question {
    height: 82px;
    padding: var(--question-top) 52px 0 102px;
  }

  .end {
    position: absolute;
    z-index: 1;
    top: 14px;
    right: 24px;
    display: flex;
    align-items: center;
    gap: 16px;
    color: var(--text-3);
    font-size: 13px;

    button {
      color: var(--text-2);

      &:hover {
        color: var(--text-1);
      }
    }
  }

  [data-size='phone'] .end {
    top: 6px;
    right: 4px;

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
    min-height: 0;
    padding: var(--title-top) 0 40px var(--text-left);
    overflow-y: auto;
    scrollbar-width: thin;

    &.asked {
      padding-top: 24px;
    }
  }

  [data-size='small'] .asked {
    padding-top: 30px;
  }

  [data-size='phone'] .asked {
    padding-top: 20px;
  }

  .title,
  .topics,
  .text {
    width: var(--column);
  }

  .title {
    font-size: var(--title-size);
    line-height: var(--title-line);
  }

  /* Beside her large bird, or beside the small one. */
  [data-size='phone'] .title {
    width: 236px;
    margin-left: 84px;
  }

  [data-size='phone'] .asked .title {
    width: calc(100% - 62px);
    margin-left: 44px;
  }

  .me {
    position: absolute;
    top: 22px;
    left: calc(var(--text-left) - 72px);
  }

  [data-size='small'] .me {
    top: 28px;
  }

  [data-size='phone'] .me {
    top: 19px;
    left: var(--text-left);
  }

  .topics {
    margin: 8px 0 16px;
  }

  [data-size='phone'] .topics {
    margin: 10px 0;
  }

  /* Below the step. */
  [data-size='phone'] .page:not(.asked) .title {
    min-height: 82px;
  }

  .text {
    font-size: 17px;
    line-height: 28px;

    > :global(* > textarea::placeholder) {
      color: transparent;
    }
  }

  [data-size='phone'] .text {
    line-height: 26px;
  }
</style>
