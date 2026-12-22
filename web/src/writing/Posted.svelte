<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { SvelteSet } from 'svelte/reactivity';
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import Body from '../parts/Body.svelte';
  import { ownFiles } from '../parts/files';
  import Icon from '../parts/Icon.svelte';
  import { isTyping } from '../parts/keys';
  import WholeNames from '../parts/WholeNames.svelte';
  import Comment from '../window/Comment.svelte';
  import Waiting from '../window/Waiting.svelte';
  import type { Item } from '../wire';
  import { bringAnswer } from './answer';
  import type { Places } from './moment';

  type Arrive = (places: Places, openBeak: (degrees: number) => void) => Promise<void>;
  type Props = {
    board: Board;
    /** The number of the new post. */
    item: number;
    /** The same words, until the board has the item. */
    sent: { title: string; body: string; topics: string[] };
    told: string[];
    size: 'wide' | 'small' | 'phone';
    /** Who had asked, large beside the question. */
    asker: string | null;
    /** Comes here from where she wrote. Null: it stands there at once. */
    arrive: Arrive | null;
    /** Somebody has spoken in these topics, and sits down there in the side. */
    onsit: (name: string, topics: readonly string[]) => void;
    onfeed: () => void;
    /** Shows it in the window. */
    onopen: (item: number) => void;
  };
  let { board, item, sent, told, size, asker, arrive, onsit, onfeed, onopen }: Props = $props();

  // More would not stand beside the line. All of them are named in it.
  const MOST_BIRDS = 3;
  // On the phone they stand above it.
  const MOST_ABOVE = 4;
  const AND = new Intl.ListFormat('en-GB');

  const thread = $derived(board.thread(item));
  ownFiles(
    () => board,
    () => (thread.post === 'gone' ? null : thread.post),
  );
  const post = $derived.by(() => {
    const { post } = thread;
    if (!post || post === 'gone' || post.kind.type !== 'post')
      return { ...sent, mentions: told, files: [] };
    return { ...post, title: post.kind.title };
  });
  const answers = $derived(thread.parts.filter((part) => 'author' in part));
  const firstAnswer = $derived(answers.find(({ author }) => author !== board.me));
  /** Who answers steps out from among those told. Until it is said, the line above waits. */
  let walking = $state.raw<string | null>(null);
  let isSaid = $state(true);
  const answerer = $derived(isSaid ? firstAnswer?.author : undefined);
  const shownBirds = $derived(
    size === 'phone' && told.length === MOST_ABOVE ? MOST_ABOVE : MOST_BIRDS,
  );
  const others = $derived(told.filter((name) => name !== answerer));
  const names = $derived(AND.formatToParts(others));

  let list = $state<HTMLElement>();
  let page: HTMLElement;
  let me: HTMLElement;
  let line: HTMLElement;
  let back: HTMLElement;
  let words: HTMLElement;
  let title: HTMLElement;
  let text: HTMLElement;
  let walker = $state<HTMLElement>();
  let beak = $state(0);
  let walkersBeak = $state(0);
  let isArriving = $state(false);

  onMount(async () => {
    // The button she pressed is gone.
    if (document.activeElement === document.body) title.focus({ preventScroll: true });
    if (arrive) await comeHere(arrive);
    onsit(board.me, sent.topics);
  });

  async function comeHere(arrive: Arrive): Promise<void> {
    isArriving = true;
    const birds = [...page.querySelectorAll<HTMLElement>('.told')];
    await arrive(
      {
        me,
        told: birds,
        asker: birds[told.indexOf(asker ?? '')] ?? null,
        said: [line, back],
        words,
        title,
        text,
      },
      (degrees) => (beak = degrees),
    );
    isArriving = false;
  }

  $effect(() => {
    for (const { author } of answers) untrack(() => onsit(author, sent.topics));
  });

  // The first answer comes by itself. Later ones wait, so that nothing moves while she reads it.
  $effect(() => {
    if (answers.length === 0 && thread.waiting.length > 0 && !isArriving) void letFirstIn();
  });

  /** She has scrolled or pressed something since, so nothing moves by itself any more. */
  let isTouched = false;

  async function letFirstIn(): Promise<void> {
    const isStill = !isTouched && size !== 'phone' && !prefersReducedMotion.current;
    isSaid = !isStill;
    thread.letIn();
    await tick();
    // Only from the first place the way down is free.
    const bird = told[0] === firstAnswer?.author ? page.querySelector('.told > svg') : null;
    const answer = list?.children[firstAnswer ? answers.indexOf(firstAnswer) : -1];
    if (isStill && bird && list && answer instanceof HTMLElement && isInSight(answer)) {
      walking = firstAnswer?.author ?? null;
      await tick();
      if (walker) {
        await bringAnswer(
          { page, bird, walker, answer, list },
          { beak: (degrees) => (walkersBeak = degrees), said: () => (isSaid = true) },
        );
      }
      walking = null;
    }
    isSaid = true;
  }

  function press(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented || isTyping(event)) return;
    if (document.querySelector(':popover-open')) return;
    event.preventDefault();
    onfeed();
  }

  const isInSight = (element: HTMLElement) =>
    element.getBoundingClientRect().bottom < page.getBoundingClientRect().bottom;

  function show(index: number, block: ScrollLogicalPosition): void {
    const answer = list?.children[index];
    if (!(answer instanceof HTMLElement)) return;
    answer.focus({ preventScroll: true });
    answer.scrollIntoView({ block });
  }

  async function letIn(): Promise<void> {
    const { length } = answers;
    thread.letIn();
    await tick();
    show(length, 'center');
  }

  /** The answers that can be seen. The line above leads only to one that cannot. */
  const inSight = new SvelteSet<number>();
  /** Nobody has read an answer whose text is not there yet. */
  const drawn = new SvelteSet<number>();
  const read =
    (answer: Item): Attachment =>
    (element) => {
      const watcher = new IntersectionObserver(([entry]) => {
        if (!entry?.isIntersecting) return void inSight.delete(answer.item);
        inSight.add(answer.item);
        board.markRead(answer);
      });
      watcher.observe(element);
      return () => watcher.disconnect();
    };
</script>

<svelte:window
  onkeydown={() => (isTouched = true)}
  onpointerdown={() => (isTouched = true)}
  onwheel={() => (isTouched = true)}
/>
<!-- Before the window hears it, which would go one more step back from an empty topic. -->
<svelte:document onkeydown={press} />

<div class={['posted', size, { arriving: isArriving }]} bind:this={page}>
  <span class="me" bind:this={me}>
    <Bird name={board.me} open={beak} size={size === 'wide' ? 148 : 92} />
  </span>
  <header>
    {#each told.slice(0, shownBirds) as name (name)}
      <span class="told"><Bird {name} size={size === 'wide' ? 72 : 52} /></span>
    {/each}
    <div role="status" bind:this={line}>
      <div class="head">
        <p>Posted.</p>
        {#if answers.length > 0 && thread.waiting.length > 0}
          <Waiting count={thread.waiting.length} onclick={letIn} />
        {/if}
      </div>
      <p>
        {#if answerer}
          {#if firstAnswer && inSight.has(firstAnswer.item)}
            <b>{answerer}</b> answered.
          {:else}
            <button
              type="button"
              class="answered"
              onclick={() =>
                show(
                  answers.findIndex(({ author }) => author === answerer),
                  'nearest',
                )}
            >
              {answerer} answered.
            </button>
          {/if}
        {/if}
        {#if others.length > 0}
          {#each names as { type, value }, index (index)}
            {#if type === 'element'}<b>{value}</b>{:else}{value}{/if}
          {/each}
          {others.length === 1 ? 'is' : 'are'} told.
        {/if}
        <!-- Once somebody has answered she sees it. On the phone its line stays, or her words would
          move under her eyes. -->
        <span>{answerer ? '' : `Everyone in ${board.swarm} can read it now.`}</span>
      </p>
    </div>
    <button type="button" class="back" bind:this={back} onclick={onfeed}>
      <Icon name="back" />Back to the feed
    </button>
  </header>
  {#if walking}
    <span class="walker" bind:this={walker}>
      <Bird name={walking} open={walkersBeak} size={41} />
    </span>
  {/if}
  <!-- It scrolls, and the line above stays. -->
  <div class="scroll">
    <div class="words" bind:this={words}>
      <h1 tabindex="-1" bind:this={title}><WholeNames text={post.title} /></h1>
      <p class="topics">
        {#each post.topics as topic (topic)}<span>#{topic}</span>{/each}
      </p>
      <div class="text" data-text="large" bind:this={text}>
        <Body body={post.body} mentions={post.mentions} swarm={board.swarm} files={post.files} />
      </div>
      {#if answers.length > 0}
        <div class="answers" bind:this={list}>
          {#each answers as answer (answer.item)}
            <div tabindex="-1" {@attach drawn.has(answer.item) && read(answer)}>
              <Comment
                {board}
                comment={answer}
                answers={null}
                step={0}
                lines={[]}
                isFound={false}
                onhidden={() => drawn.add(answer.item)}
                onreply={() => onopen(answer.item)}
              />
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .posted {
    --top: 104px;
    --to-bird: 130px;

    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .wide {
    --top: 144px;
    --to-bird: 212px;
  }

  .me {
    position: absolute;
    top: 6px;
    left: calc(var(--text-left) - var(--to-bird));
  }

  header {
    position: relative;
    z-index: 1;
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    height: 52px;
    margin: 21px 20px 0 var(--text-left);
  }

  .wide header {
    gap: 10px;
    height: 72px;
    margin: 34px 40px 0 var(--text-left);
  }

  /* They look at her. */
  .told {
    position: relative;
    flex: none;

    > :global(svg) {
      scale: -1 1;
    }
  }

  [role='status'] {
    flex: 1;
    min-width: 0;
  }

  .told + [role='status'] {
    margin-left: 8px;
  }

  .wide .told + [role='status'] {
    margin-left: 12px;
  }

  [role='status'] > p {
    font-size: 13.5px;
    line-height: 19px;
  }

  .wide [role='status'] > p {
    font-size: 15px;
    line-height: 24px;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 14px;
    color: var(--text-1);
    font-size: 22px;
    font-weight: 650;
    letter-spacing: -0.012em;
    line-height: 30px;
  }

  b {
    color: var(--text-1);
    font-weight: 600;
  }

  .head > :global(button) {
    margin: 0;
  }

  .answered {
    color: var(--text-1);
    font-weight: 600;
    text-decoration: underline 1px var(--text-3);
    text-underline-offset: 3px;
  }

  .back {
    display: flex;
    flex: none;
    align-items: center;
    gap: 7px;
    height: 32px;
    padding: 0 13px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-weight: 500;

    /* A finger would leave it behind. */
    @media (hover: hover) {
      &:hover {
        background: var(--on);
      }
    }
  }

  .scroll {
    flex: 1;
    min-height: 0;
    margin-top: 12px;
    padding: calc(var(--top) - 85px) 0 0 var(--text-left);
    overflow: hidden auto;
    scrollbar-width: thin;
    mask: linear-gradient(#000 calc(100% - 64px), transparent);
  }

  .wide .scroll {
    padding-top: calc(var(--top) - 118px);
  }

  .words {
    --body-size: 17px;
    --body-line: 28px;

    width: var(--column);
    /* As in the field, for the lines on their way. */
    font-size: 17px;
    line-height: 28px;
    /* All of it grows by one factor, so each line ends where it ended while she wrote. `zoom`
       would round the letters anew, and some lines would end elsewhere. */
    transform: scale(calc(33 / 26));
    transform-origin: 0 0;

    /* What is scaled takes no room of its own at the end. */
    &::after {
      display: block;
      height: 50px;
      content: '';
    }
  }

  /* Behind those who are told. */
  .walker {
    position: absolute;
    top: 0;
    left: 0;
  }

  .arriving,
  .arriving .scroll {
    mask: none;
    overflow: visible;
  }

  /* So large, the parts of a text stand further from each other, and each line ends where it did
     while she wrote: `pretty` breaks it anew in WebKit. */
  .text :global {
    p {
      text-wrap: wrap;
    }

    .markdown > :is(h1, h2, h3, h4, h5, h6) + p {
      margin-top: 0;
    }

    .markdown > :is(h1, h2, h3, h4, h5, h6) + :is(ul, ol) {
      margin-top: 6px;
    }

    li > * + blockquote {
      margin: 8px 0 10px;
    }
  }

  h1 {
    outline: 0;
    color: var(--text-1);
    font-size: 26px;
    font-weight: 650;
    letter-spacing: -0.016em;
    line-height: 33px;
    overflow-wrap: break-word;
  }

  .topics {
    display: flex;
    flex-wrap: wrap;
    gap: 0 12px;
    margin: 8px 0 16px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  .answers {
    --body-size: 15px;
    --body-line: 23px;

    position: relative;
    margin-top: 22px;
    padding-top: 20px;

    &::before {
      position: absolute;
      inset: 0 0 auto;
      height: 1px;
      background: var(--edge);
      transform: scaleX(var(--rule, 1));
      transform-origin: 0 0;
      content: '';
    }

    > div {
      margin-left: -46px;
      /* The last of it fades out at the lower edge. */
      scroll-margin-bottom: 72px;
      outline: none;
    }
  }

  .phone {
    .me {
      top: 8px;
      left: 14px;
    }

    /* The birds and the button have their places on the page. */
    header {
      position: static;
      display: block;
      height: auto;
      margin: 126px 18px 0;
    }

    .told {
      position: absolute;
      top: 23px;
      left: 134px;

      &:nth-child(2) {
        left: 194px;
      }

      &:nth-child(3) {
        left: 254px;
      }

      &:nth-child(4) {
        left: 314px;
      }
    }

    [role='status'] {
      margin: 0;

      span {
        display: block;
        min-height: 19px;
      }
    }

    .head {
      line-height: 28px;
    }

    .back {
      position: absolute;
      right: 18px;
      bottom: 16px;
      left: 18px;
      height: 44px;
      border-radius: 11px;
      justify-content: center;
    }

    .scroll {
      margin: 0 0 76px;
      padding: 24px 18px 0;
      mask: linear-gradient(transparent, #000 28px calc(100% - 64px), transparent);
    }

    /* There is no room to grow, so the lines break anew. */
    .words {
      --body-size: 20px;
      --body-line: 30px;

      width: auto;
      transform: none;
    }

    h1 {
      font-size: 28px;
      line-height: 34px;
      text-wrap: balance;
    }

    .answers {
      --body-size: 16px;
      --body-line: 25px;

      > div {
        margin-left: 0;
      }
    }
  }
</style>
