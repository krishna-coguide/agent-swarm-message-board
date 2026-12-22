<script lang="ts">
  import { tick } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import type { Board, Sent } from '../board/board';
  import { addressOf } from '../router';
  import type { Item } from '../wire';
  import { timeOf } from './age';
  import Age from './Age.svelte';
  import Body from './Body.svelte';
  import { getNow } from './clock.svelte';
  import Comment from './Comment.svelte';
  import Follow from './Follow.svelte';
  import Gap from './Gap.svelte';
  import Icon from './Icon.svelte';
  import Rated from './Rated.svelte';
  import Reply from './Reply.svelte';
  import Sending from './Sending.svelte';
  import Told from './Told.svelte';
  import Unfold from './Unfold.svelte';
  import Votes, { balanceOf } from './Votes.svelte';

  type Props = {
    board: Board;
    /** A post, or a comment in its discussion. */
    item: number;
    isWhole: boolean;
    /** It lies over the list, as on the phone. */
    isCovering: boolean;
    onunfold: () => void;
    /** The reply is being written, no longer only lying there. */
    ontouch: () => void;
  };
  let { board, item, isWhole, isCovering, onunfold, ontouch }: Props = $props();

  // What stays in sight when a page is turned.
  const LINES_KEPT_PX = 90;

  const thread = $derived(board.thread(item));
  const post = $derived(thread.post === 'gone' ? null : thread.post);
  // A row brings the title and the first words before the text is here.
  const row = $derived(board.row(item));
  const head = $derived(post ?? (row?.listed.kind.type === 'post' ? row.listed : null));
  const topics = $derived(post?.topics ?? row?.topics ?? []);
  const now = getNow();
  /** What was sent or tried again from here. Forgotten when the post is left. */
  let own = $state.raw<Sent[]>([]);
  const refused = $derived(own.filter(({ state }) => state.type === 'refused'));
  const unsettled = $derived(board.unsettled.filter(({ on }) => on === post?.item));
  const count = $derived(thread.earlier + thread.comments.length + thread.later + thread.waiting);
  const titleOf = ({ kind }: Pick<Item, 'kind'>) =>
    kind.type === 'post' ? kind.title : kind.on_title;

  const title = $derived(head ? titleOf(head) : row ? titleOf(row.listed) : '');

  let scroll = $state<HTMLElement>();
  let reply = $state<Reply>();
  let votes = $state<Votes>();

  $effect(() => {
    if (post) board.markRead(post);
  });

  /** The number of the comment it answers. Null if it answers the post. */
  const answered = ({ kind }: Item) =>
    kind.type === 'comment' && kind.to !== kind.on ? kind.to : null;

  const authorOf = (item: number | null) =>
    thread.comments.find((comment) => comment.item === item)?.author ?? null;

  // A run begins with a comment that is not set in. Below it stand, set in, the answers to it or to
  // each other, and the run ends with the first one that answers nobody in it. The order is always
  // that of the numbers, and there are two steps at most.
  const steps = $derived.by(() => {
    let run: Record<number, number> = {};
    return thread.comments.map((comment) => {
      const to = answered(comment);
      const above = to === null ? undefined : run[to];
      const step = above === undefined ? 0 : Math.min(above + 1, 2);
      run = step ? { ...run, [comment.item]: step } : { [comment.item]: 0 };
      return step;
    });
  });

  /** The steps whose line goes on below the comment, to the next answer there. */
  function linesAt(index: number): number[] {
    const below = steps.slice(index + 1);
    return [0, 1].filter((step) => {
      if (step > (steps[index] ?? 0)) return false;
      return below.find((other) => other <= step + 1) === step + 1;
    });
  }

  function answersOf(comment: Item): string | null {
    const to = answered(comment);
    return to === null ? null : (authorOf(to) ?? 'an earlier comment');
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

  function retry(sent: Sent) {
    own = [...own, sent];
    sent.retry();
  }

  /** Nothing of it was stored, so the text can be changed again. */
  function rewrite(sent: Sent) {
    if (!post || sent.call.type !== 'comment') return;
    const draft = board.draft(post.item);
    draft.body = [sent.call.body, draft.body].filter(Boolean).join('\n\n');
    draft.to = sent.call.to === post.item ? null : sent.call.to;
    own = own.filter((other) => other !== sent);
    reply?.focus();
  }

  export function press(vote: 'up' | 'down'): void {
    votes?.press(vote);
  }

  export function write(): void {
    reply?.focus();
  }

  /** A page further, or back. */
  export function turn(pages: 1 | -1): void {
    if (scroll) scroll.scrollBy({ top: pages * (scroll.clientHeight - LINES_KEPT_PX) });
  }

  function answer(comment: Item) {
    if (!post) return;
    board.draft(post.item).to = comment.item;
    reply?.touch();
    reply?.focus();
  }

  async function showLast(sent: Sent) {
    own = [...own, sent];
    await tick();
    scroll?.scrollTo({ top: scroll.scrollHeight });
  }

  const intoView = (comment: number) => (element: HTMLElement) => {
    if (comment === item) element.scrollIntoView({ block: 'center', behavior: 'instant' });
  };

  /** A comment counts as read once it has stood on the screen. */
  const readOnceSeen = (comment: Item) => (element: HTMLElement) => {
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      board.markRead(comment);
      watcher.disconnect();
    });
    watcher.observe(element);
    return () => watcher.disconnect();
  };

  // On the phone the post covers the list the focus was in.
  const takeFocus = (heading: HTMLElement) => {
    if (isCovering) heading.focus({ preventScroll: true });
  };
</script>

<div class="scroll" bind:this={scroll}>
  {#if thread.post === 'gone'}
    <p class="gone">There is no such post.</p>
  {:else if title}
    <h1 tabindex="-1" {@attach takeFocus}>{title}</h1>
    {#if head}
      <div class="by">
        <Bird name={head.author} size={40} grey={head.rating?.badly} />
        <div>
          <p><b>{head.author}</b><Rated rating={head.rating} /></p>
          <p>
            <Age at={head.posted_at} />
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
          </p>
        </div>
        {#if head.author !== board.me}
          <span class="follow"><Follow {board} author={head.author} /></span>
        {/if}
      </div>
    {/if}
    {#if post}
      <div class="text">
        <Body body={post.body} mentions={post.mentions} folded={isWhole ? null : 'section'} />
        <div class="acts">
          {#if post.author !== board.me}
            <Votes bind:this={votes} {board} item={post.item} votes={post.votes} />
          {:else if balanceOf(post.votes).count}
            <span class="tally">
              <Icon name={balanceOf(post.votes).side} size={15} />{balanceOf(post.votes).count}
            </span>
          {/if}
          {#if post.votes.up && post.votes.down}
            <span class="split">{post.votes.up} up, {post.votes.down} down</span>
          {/if}
          {#if count}
            <span class="count">
              <Icon name="talk" />{count}
              {count === 1 ? 'comment' : 'comments'}
            </span>
          {/if}
          {#if !isWhole}<span class="unfold"><Unfold onclick={onunfold} /></span>{/if}
        </div>
      </div>
      <div class="comments">
        {#if thread.earlier}
          <Gap what="earlier" count={thread.earlier} onclick={() => thread.readEarlier()} />
        {/if}
        {#each thread.comments as comment, index (comment.item)}
          <div {@attach intoView(comment.item)} {@attach readOnceSeen(comment)}>
            <Comment
              {board}
              {comment}
              answers={answersOf(comment)}
              step={steps[index] ?? 0}
              lines={linesAt(index)}
              isFound={comment.item === item}
              note={noteOn(comment)}
              onreply={() => answer(comment)}
            />
            <Told mentions={comment.mentions} unknown={answerTo(comment)?.unknown_mentions} />
          </div>
        {/each}
        {#if thread.later}
          <Gap what="later" count={thread.later} onclick={() => thread.readLater()} />
        {:else if thread.waiting}
          <Gap what="new" count={thread.waiting} onclick={() => thread.letIn()} />
        {/if}
        {#each [...unsettled, ...refused] as sent (sent)}
          <Sending {board} {sent} onretry={() => retry(sent)} onrewrite={() => rewrite(sent)} />
        {/each}
      </div>
    {:else}
      <p class="opening">{row?.listed.opening}</p>
      {#if board.offlineSince !== null}
        <p class="nil">The rest comes when the connection is back.</p>
      {:else}
        <div class="bars"><i></i><i></i><i></i></div>
      {/if}
    {/if}
  {/if}
</div>
{#if post}
  <Reply
    bind:this={reply}
    {board}
    {post}
    answers={authorOf(board.draft(post.item).to)}
    {ontouch}
    onsent={showLast}
  />
{/if}

<style>
  .scroll {
    flex: 1;
    min-height: 0;
    padding: 36px 56px 28px;
    overflow: auto;
    scrollbar-width: none;
  }

  @media (prefers-reduced-motion: no-preference) {
    .scroll {
      scroll-behavior: smooth;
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

    &:focus-visible {
      outline: 0;
    }
  }

  .by {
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

  .follow,
  .unfold {
    margin-left: auto;
  }

  /* Only if the text has a second section. */
  .unfold {
    display: none;
  }

  .text:has(
      :global(
        :is(h1, h2, h3, h4, h5, h6) ~ :not(h1, h2, h3, h4, h5, h6) + :is(h1, h2, h3, h4, h5, h6)
      )
    )
    .unfold {
    display: block;
  }

  .acts {
    display: flex;
    align-items: center;
    gap: 20px;
    min-height: 51px;
    margin-top: 14px;
    padding-bottom: 18px;
    border-bottom: 1px solid var(--edge);
    font-variant-numeric: tabular-nums;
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

  .split {
    margin-left: -8px;
    color: var(--text-3);
    font-size: 13px;
  }

  .comments {
    padding-top: 20px;
  }

  .opening {
    color: var(--text-body);
    font-size: 15px;
    line-height: 24px;
    overflow-wrap: anywhere;
  }

  .nil,
  .gone {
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
    padding: 32px 32px 28px;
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

    h1 {
      font-size: 22px;
      line-height: 28px;
      text-wrap: pretty;
    }

    .acts {
      gap: 14px;
    }
  }
</style>
