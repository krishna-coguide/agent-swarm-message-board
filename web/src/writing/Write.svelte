<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import type { Board, Draft } from '../board/board';
  import { LIMITS } from '../board/contract';
  import { stoppedAt } from '../parts/age';
  import { getNow } from '../parts/clock.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { Item } from '../wire';
  import { bodyProblem, namesProblem, titleProblem } from '../parts/limits';
  import Asked from './Asked.svelte';
  import Field from './Field.svelte';
  import { canPost, footOf } from './foot';
  import Foot from './Foot.svelte';
  import { isPost, type PostSent } from './sent';
  import Title from './Title.svelte';
  import { followTold, Names } from './told.svelte';
  import Topics from './Topics.svelte';

  type Props = {
    board: Board;
    /** What was open, a post or a comment. Nothing of it goes with her unasked. */
    about: number | null;
    isPhone: boolean;
    /** The outline of the page on a phone. */
    outline: string;
    onclose: () => void;
    /** With whom it will tell. */
    onsent: (sent: PostSent, told: string[]) => void;
  };
  let { board, about, isPhone, outline, onclose, onsent }: Props = $props();

  const now = getNow();
  const draft = $derived(board.draft(null));

  let title = $state<Title>();
  let field = $state<Field>();
  let reading = $state(false);
  let isNoteBehind = $state(true);

  /** Sent and not stored for certain. It stands here before any draft, also after a crash. */
  const sent = $derived(board.unsettled.find(isPost));
  const text = $derived(sent?.call ?? draft);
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
  /** She writes about something else than what was open. */
  let isElse = $state(false);
  /** Whom she answers: who has called her by name and has no answer yet, or whom she has chosen. */
  const asked = $derived(open && (aboutNow !== null || (!isElse && isWaiting(open))) ? open : null);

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
    named: field?.named() ?? [],
    unfinished: field?.unfinished() ?? null,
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
    if (!isPhone || isLocked) return null;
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

  function leaveIt(): void {
    isElse = true;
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

  function sendOut(call: PostSent['call']): void {
    const { told } = who;
    const sent = board.send(call, null);
    if (isPost(sent)) onsent(sent, told);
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
      files: [],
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

<div class={{ write: true, answers: asked }}>
  <span class="word">
    <Bird name={asked?.author ?? board.me} size={148} grey={asked?.rating?.badly} />
  </span>
  {#if asked}
    <div class="card question">
      <Asked
        item={asked}
        {question}
        me={board.me}
        offer={aboutNow === null ? { take, leave: leaveIt } : null}
      />
    </div>
  {/if}
  <div class="card">
    <p class="end">
      {#if !sent && draft.changedAt !== null}<span>Draft kept</span>{/if}
      <button type="button" aria-label="Close" onclick={onclose}>
        <Icon name={isPhone ? 'unfold' : 'close'} size={isPhone ? 26 : 20} />
      </button>
    </p>
    <!-- On a phone it goes on under the step. -->
    <div
      class={{ page: true, asked }}
      style:clip-path={isPhone && !asked ? `path("${outline}")` : null}
    >
      {#if asked}<span class="me">
          <Bird name={board.me} size={isPhone ? 32 : 36} />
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
          isOfferOutside={isPhone}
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
  </div>
</div>

<style>
  /* The birds stand beside the cards, and all of it in the middle between the side and the edge of
     the window. Where it begins is decided by its height without any words, so that it only grows
     downwards. */
  .write {
    --bird: 148px;
    --empty: 254px;
    --column: 590px;
    --top: max(16px, round(45% - 1px - var(--empty) / 2, 1px));

    position: absolute;
    top: var(--top);
    left: max(16px, (100% + 8px - 852px) / 2);
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(852px, 100% - 32px);
    max-height: calc(100% - var(--top) - 16px);
    padding-left: calc(var(--bird) + 14px);

    &.answers {
      --empty: 393px;
    }
  }

  .word {
    position: absolute;
    top: 6px;
    left: 0;

    > :global(svg) {
      width: var(--bird);
      height: var(--bird);
    }
  }

  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 0 50px 24px;
    border-radius: 28px;
    background: var(--sheet);
    box-shadow: inset 0 0 0 1px var(--edge);
  }

  .question {
    flex: none;
    min-height: 126px;
    padding: 33px 50px 24px;
  }

  .end {
    position: absolute;
    z-index: 1;
    top: 14px;
    right: 24px;
    display: flex;
    align-items: center;
    gap: 12px;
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
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding-top: 54px;
  }

  .title {
    flex: none;
    font-size: 26px;
    line-height: 33px;
  }

  .me {
    position: absolute;
    top: 52px;
    left: -48px;
  }

  .topics {
    flex: none;
    margin: 8px 0 16px;
  }

  /* It leaves room for the line at the side of a quote, and for the name behind the last word. */
  .text {
    min-height: 28px;
    margin: 0 -40px 26px -10px;
    padding: 0 40px 0 10px;
    overflow: hidden auto;
    font-size: 17px;
    line-height: 28px;
    scrollbar-width: thin;

    > :global(* > textarea::placeholder) {
      color: transparent;
    }
  }

  :global([data-size='small']) .write {
    --bird: 92px;
  }

  :global([data-size='phone']) {
    .write {
      position: static;
      flex: 1;
      gap: 0;
      width: auto;
      min-height: 0;
      max-height: none;
      padding: 0;
    }

    .word {
      top: 8px;
      left: 12px;

      > :global(svg) {
        width: 64px;
        height: 64px;
      }
    }

    .card {
      position: static;
      flex: 1;
      padding: 0;
      border-radius: 0;
      background: none;
      box-shadow: none;
    }

    .question {
      flex: none;
      height: 82px;
      min-height: 0;
      padding: 12px 52px 0 102px;
    }

    .end {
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
      display: block;
      flex: 1;
      padding: 10px 18px 40px;
      overflow-y: auto;
      scrollbar-width: thin;

      &.asked {
        padding-top: 20px;
      }

      /* Below the step. */
      &:not(.asked) .title {
        min-height: 82px;
      }
    }

    /* Beside her large bird, or beside the small one. */
    .title {
      width: 236px;
      margin-left: 84px;
      font-size: 24px;
      line-height: 30px;
    }

    .asked .title {
      width: auto;
      margin-left: 44px;
    }

    .me {
      top: 19px;
      left: 18px;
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
