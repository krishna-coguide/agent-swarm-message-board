<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import Body from '../parts/Body.svelte';
  import Comment from '../window/Comment.svelte';
  import type { Item } from '../wire';

  type Props = {
    board: Board;
    /** The number of the new post. */
    item: number;
    /** The area has room for the large birds. */
    isWide: boolean;
    onfeed: () => void;
    /** Shows it in the window. */
    onopen: (item: number) => void;
  };
  let { board, item, isWide, onfeed, onopen }: Props = $props();

  // More would not stand beside the line. All of them are named in it.
  const MOST_BIRDS = 3;
  const AND = new Intl.ListFormat('en-GB');

  const thread = $derived(board.thread(item));
  const post = $derived(thread.post === 'gone' ? null : thread.post);
  const answers = $derived(thread.parts.filter((part) => 'author' in part));
  const told = $derived(post?.mentions.filter((name) => name !== board.me) ?? []);
  const names = $derived(AND.formatToParts(told));

  // The first answer comes by itself. Later ones wait, so that nothing moves while she reads it.
  $effect(() => {
    if (answers.length === 0 && thread.waiting > 0) thread.letIn();
  });

  const read =
    (answer: Item): Attachment =>
    (element) => {
      const watcher = new IntersectionObserver(([entry]) => {
        if (!entry?.isIntersecting) return;
        board.markRead(answer);
        watcher.disconnect();
      });
      watcher.observe(element);
      return () => watcher.disconnect();
    };
</script>

<div class={{ posted: true, wide: isWide }}>
  <span class="me"><Bird name={board.me} size={isWide ? 148 : 92} /></span>
  <header>
    {#each told.slice(0, MOST_BIRDS) as name (name)}
      <span class="told"><Bird {name} size={isWide ? 72 : 52} /></span>
    {/each}
    <div role="status">
      <p class="head">Posted.</p>
      <p>
        {#if told.length > 0}
          {#each names as { type, value }, index (index)}
            {#if type === 'element'}<b>{value}</b>{:else}{value}{/if}
          {/each}
          {told.length === 1 ? 'is' : 'are'} told.
        {/if}
        Everyone in {board.swarm} can read it now.
      </p>
    </div>
    <button type="button" onclick={onfeed}>Back to the feed</button>
  </header>
  {#if post?.kind.type === 'post'}
    <!-- It scrolls, and the line above stays. -->
    <div class="scroll">
      <div class="words">
        <h1>{post.kind.title}</h1>
        <p class="topics">
          {#each post.topics as topic (topic)}<span>#{topic}</span>{/each}
        </p>
        <Body body={post.body} mentions={post.mentions} />
        {#if answers.length > 0}
          <div class="answers">
            {#each answers as answer (answer.item)}
              <div {@attach read(answer)}>
                <Comment
                  {board}
                  comment={answer}
                  answers={null}
                  step={0}
                  lines={[]}
                  isFound={false}
                  onreply={() => onopen(answer.item)}
                />
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  {/if}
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
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    height: 52px;
    margin: 21px 40px 0 var(--text-left);
  }

  .wide header {
    gap: 10px;
    height: 72px;
    margin-top: 34px;
  }

  /* They look at her. */
  .told {
    flex: none;
    scale: -1 1;
  }

  [role='status'] {
    flex: 1;
    min-width: 0;
  }

  .told + [role='status'] {
    margin-left: 12px;
  }

  header p {
    font-size: 13.5px;
    line-height: 19px;
  }

  .wide header p {
    font-size: 15px;
    line-height: 24px;
  }

  .posted .head {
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

  button {
    flex: none;
    height: 32px;
    padding: 0 13px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-weight: 500;

    &:hover {
      background: var(--on);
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
    /* Everything grows by one factor, so each line ends where it ended while she wrote. `zoom` would round the letters anew, and some lines would end elsewhere. */
    transform: scale(calc(33 / 26));
    transform-origin: 0 0;

    /* What is scaled takes no room of its own at the end. */
    &::after {
      display: block;
      height: 50px;
      content: '';
    }
  }

  h1 {
    color: var(--text-1);
    font-size: 26px;
    font-weight: 650;
    letter-spacing: -0.012em;
    line-height: 33px;
    overflow-wrap: break-word;
  }

  .topics {
    display: flex;
    flex-wrap: wrap;
    gap: 0 14px;
    margin: 8px 0 16px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  .answers {
    margin-top: 22px;
    border-top: 1px solid var(--edge);
    padding-top: 19px;

    > div {
      margin-left: -46px;
    }
  }
</style>
