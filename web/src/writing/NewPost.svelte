<script lang="ts" module>
  const COLUMN = 590;
  /** From here on the area has room for the large birds of the finished post. */
  const WIDE = 1020;
  /** How much larger title and text are once they are posted. */
  const GROWTH = 33 / 26;
  /** What stays free at the right of the finished post. */
  const RIGHT = 32;
</script>

<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { prefersReducedMotion, Tween } from 'svelte/motion';
  import Bird from '../bird/Bird.svelte';
  import type { Board, Draft, Sent } from '../board/board';
  import { LIMITS } from '../board/contract';
  import { stoppedAt } from '../parts/age';
  import { getNow } from '../parts/clock.svelte';
  import { bodyProblem, namesProblem, titleProblem } from '../parts/limits';
  import Field from './Field.svelte';
  import { canPost, footOf } from './foot';
  import Foot from './Foot.svelte';
  import Posted from './Posted.svelte';
  import { sheetPath, type Step } from './sheet';
  import Strip, { type Above } from './Strip.svelte';
  import Title from './Title.svelte';
  import { followTold, Names } from './told.svelte';
  import Topics from './Topics.svelte';

  type Props = {
    board: Board;
    /** The post that was open. It is only offered: nothing goes with her unasked. */
    about: number | null;
    onclose: () => void;
    /** Shows a post or a comment in the window. */
    onopen: (item: number) => void;
  };
  let { board, about, onclose, onopen }: Props = $props();

  const now = getNow();
  const draft = $derived(board.draft(null));

  let title = $state<Title>();
  let field = $state<Field>();
  let reading = $state(false);
  let isNoteBehind = $state(true);
  let areaWidth = $state(0);
  let areaHeight = $state(0);

  /** Sent and not stored for certain. It stands here before any draft, also after a crash. */
  const sent = $derived(
    board.unsettled.find(({ call }) => call.type === 'post') as PostSent | undefined,
  );
  type PostSent = Sent & { call: { type: 'post' } };
  const text = $derived(sent?.call ?? draft);
  /** What this page has shown on its way, also from before a crash. */
  let last = $state.raw(untrack(() => sent as Sent | undefined));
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
  const offered = $derived(aboutNow === null && chosen.length === 0 ? about : null);
  const shown = $derived(aboutNow ?? offered);
  const post = $derived.by(() => {
    const found = shown === null ? null : board.thread(shown).post;
    return found === 'gone' ? null : found;
  });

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
      ...(post ? [post.author] : []),
      ...(board.topics?.topics.flatMap(({ recent_authors }) => recent_authors) ?? []),
    ].filter((name, index, all) => name !== board.me && all.indexOf(name) === index),
  );

  const topicProblem = $derived(
    chosen.length > LIMITS.post_max_topics
      ? `More than ${LIMITS.post_max_topics} topics. Take one away.`
      : null,
  );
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
      above: post && aboutNow !== null && post.author !== board.me ? post.author : null,
    }),
  );

  const above = $derived.by((): Above | null => {
    if (post?.kind.type === 'post') {
      const { author, kind } = post;
      return {
        type: 'post',
        author,
        title: kind.title,
        isOffer: offered !== null,
        isTold: who.told.includes(author),
      };
    }
    const all = board.topics;
    if (!all || all.total > all.topics.length) return null;
    const topic = chosen.find((name) => !all.topics.some((known) => known.name === name));
    return topic === undefined ? null : { type: 'first', topic };
  });

  /** Where the text begins, from the left edge of the area. Beside it stand the birds. With enough
   * room the text of the finished post, which is larger, stands in the middle. */
  const isWide = $derived(areaWidth >= WIDE);
  const textLeft = $derived(isWide ? Math.max(240, (areaWidth - COLUMN * GROWTH) / 2) : 144);
  const column = $derived(
    isWide ? COLUMN : Math.min(COLUMN, (areaWidth - textLeft - RIGHT) / GROWTH),
  );
  const step = Tween.of(
    (): Step => {
      if (posted !== null) {
        return isWide
          ? { width: textLeft - 50, height: 168, corner: 28, inner: 40 }
          : { width: textLeft - 26, height: 110, corner: 28, inner: 40 };
      }
      const height = above ? 48 : 0;
      return { width: textLeft - 24, height, corner: 18, inner: 18 };
    },
    {
      duration: () => (prefersReducedMotion.current ? 0 : 240),
      easing: cubicOut,
    },
  );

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
    if (!post) return;
    change({ about: post.item, topics: post.topics });
    title?.focus();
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

  function sendDraft(): void {
    const { title, body, topics, new_topics } = draft;
    sentAbout = draft.about;
    reading = false;
    last = board.send(
      { type: 'post', title: title.trim(), body, topics: [...topics], new_topics: [...new_topics] },
      null,
    );
    Object.assign(draft, NOTHING);
  }

  /** The refused text goes out by itself, whatever has been written in the draft meanwhile. It is
   * dropped last, so that it is never nowhere. */
  function sendAgain(
    refused: PostSent,
    changed: { topics?: string[]; new_topics?: string[] },
  ): void {
    last = board.send({ ...refused.call, ...changed }, null);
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
  style:--text-left="{textLeft}px"
  style:--column="{column}px"
  bind:clientWidth={areaWidth}
  bind:clientHeight={areaHeight}
>
  {#if areaWidth > 0}
    <svg width={areaWidth} height={areaHeight} aria-hidden="true">
      <path d={sheetPath(areaWidth, areaHeight, step.current)} />
    </svg>
  {/if}
  {#if posted !== null}
    <Posted {board} item={posted} {isWide} onfeed={onclose} {onopen} />
  {:else}
    <Strip {above} isKept={!sent && draft.changedAt !== null} ontake={take} {onclose} />
    <div class="page">
      <span class="me"><Bird name={board.me} size={36} /></span>
      <Title
        bind:this={title}
        bind:text={() => text.title, (title) => change({ title })}
        {isLocked}
        isPale={left !== null}
        onenter={() => field?.focus()}
        onsend={send}
      />
      <div class="topics">
        <Topics
          {chosen}
          topics={board.topics?.topics ?? []}
          offeredFirst={post?.topics ?? []}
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
          ontouch={() => (left = null)}
          onsend={send}
        />
      </div>
    </div>
    <Foot
      {foot}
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
  section {
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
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

  .page {
    position: relative;
    flex: 1;
    min-height: 0;
    padding: 56px 0 40px var(--text-left);
    overflow-y: auto;
    scrollbar-width: thin;

    > :global(:not(.me)) {
      width: var(--column);
    }
  }

  .me {
    position: absolute;
    top: 54px;
    left: calc(var(--text-left) - 72px);
  }

  .topics {
    margin: 8px 0 16px;
  }

  .text {
    font-size: 17px;
    line-height: 28px;

    > :global(* > textarea::placeholder) {
      color: transparent;
    }
  }
</style>
