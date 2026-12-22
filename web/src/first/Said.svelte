<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { cubicInOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fade, fly, type TransitionConfig } from 'svelte/transition';
  import type { Board } from '../board/board';
  import Body from '../parts/Body.svelte';
  import { ownFiles } from '../parts/files';
  import Icon from '../parts/Icon.svelte';
  import { addressOf } from '../router';
  import type { Item, Listed } from '../wire';
  import { isOneLine, lettersFor } from './letters';
  import { spokenIn, wordsOf } from './words';

  type Props = {
    board: Board;
    now: Item | Listed;
    before: Item | undefined;
    /** Whom the line below answers, if somebody else has spoken since it was begun. */
    addressee: string | null;
    /** Who has answered since. It waits until her line is empty, or she asks for it. */
    waiting: string | null;
    onhear: () => void;
    /** Who has come since. */
    joined: string | null;
    /** He has not said anything, and neither has she to him. */
    isUngreeted: boolean;
    /** Somebody else stands up with each sentence. */
    isSeated: boolean;
    /** Only the sentence, because a picture of hers has the room below it. */
    isBrief: boolean;
    /** Of the room. */
    width: number;
    isPhone: boolean;
  };
  let {
    board,
    now,
    before,
    addressee,
    waiting,
    onhear,
    joined,
    isUngreeted,
    isSeated,
    isBrief,
    width,
    isPhone,
  }: Props = $props();

  const REST_HEIGHT = 28;
  // The highest one.
  const PICTURE = 112;
  const PICTURE_PHONE = 72;
  // Longer than this it is no sentence any more.
  const SENTENCE_CHARS = 120;

  const words = $derived(wordsOf(now));
  const pictures = $derived('mentions' in now ? now.files.length : 0);
  const isLong = $derived(
    isBrief || [...words].length > SENTENCE_CHARS || words.includes('\n') || pictures > 0,
  );
  // Its first paragraph, without the marks nobody sees: they would make it look longer.
  const first = $derived(
    words.split(/\n\s*(?:\n|[-+*>#`|]|\d+[.)])/, 1)[0]?.replaceAll(/[*_`]/g, '') ?? '',
  );
  const roomFor = ({ kind }: Item | Listed) => ({
    width,
    isPhone,
    isAnswer: kind.type === 'comment',
  });
  const letters = $derived(lettersFor(first, roomFor(now)));
  // With more the table would cut off the beaks. On the phone whoever speaks makes room for the rest.
  const most = $derived.by(() => {
    if (isBrief) return 2 * letters.line;
    if (isPhone) return 3 * letters.line + (pictures ? PICTURE_PHONE + 10 : 0);
    return pictures ? 178 : 174;
  });
  const mostCut = $derived(isPhone || isBrief ? most : most - REST_HEIGHT);
  const rest = $derived(
    addressOf(board.swarm, { source: { type: 'swarm' }, words: '', item: now.item }),
  );

  const lasts = (ms: number) => (prefersReducedMotion.current ? 0 : ms);

  ownFiles(
    () => board,
    () => ('mentions' in now ? now : null),
  );

  /** From where it stood large to its place in the small line. */
  function shrink(node: HTMLElement, item: Item): TransitionConfig {
    if (isSeated) return appear(node);
    const said = spokenIn(item);
    const { size, line } = lettersFor(said, roomFor(item));
    // On more than one line it cannot become the small one.
    if (!isOneLine(said, roomFor(item))) return fade(node, { delay: 150, duration: lasts(300) });
    const by = size / parseFloat(getComputedStyle(node).fontSize) - 1;
    const high = node.offsetHeight;
    const x = node.offsetLeft - (node.parentElement?.offsetLeft ?? 0);
    const y = high + 4 + line / 2 - (high / 2) * (by + 1);
    return {
      duration: lasts(500),
      easing: cubicInOut,
      css: (_, left) => `
        transform: translate(${-x * left}px, ${y * left}px) scale(${1 + by * left});
        font-weight: ${500 + 100 * left};
        color: color-mix(in srgb, var(--text-1) ${72 + 28 * left}%, var(--ground))`,
    };
  }

  // The one who has spoken sits down with his sentence, and it is there with the next one.
  const appear = (node: HTMLElement) =>
    fade(node, { delay: lasts(200), duration: isSeated ? lasts(250) : 0 });
  const rise = (node: HTMLElement) =>
    isSeated ? appear(node) : fly(node, { y: 14, delay: lasts(150), duration: lasts(300) });
  const sink = (node: HTMLElement): TransitionConfig => ({
    duration: isSeated ? lasts(170) : 0,
    css: (left) => `position: absolute; top: 0; width: ${node.offsetWidth}px; opacity: ${left}`,
  });

  /** Where the last line ends that is shown whole. Null if all of it is. */
  let cut = $state<number | null>(null);

  // The text is drawn a moment later than it stands here, and anew when the room changes.
  const measure: Attachment<HTMLElement> = (text) => {
    const watch = new ResizeObserver(() => {
      // On the wide table the birds stay, and a picture gets smaller for what is around it.
      const sentence = text.querySelector('p:first-child:not(.files *)')?.clientHeight ?? 0;
      const rest = text.querySelector('.files ~ *') ? REST_HEIGHT : 0;
      const left = Math.max(48, Math.min(PICTURE, most - sentence - 12 - rest));
      text.style.setProperty('--picture-height', `${isPhone ? PICTURE_PHONE : left}px`);
      text.style.setProperty('--caption-lines', `${isPhone ? 2 : Math.floor((left - 17) / 28)}`);
      const { top, height } = text.getBoundingClientRect();
      if (height <= most) {
        cut = null;
        return;
      }
      const lines = document.createRange();
      lines.selectNodeContents(text);
      const figure = text.querySelector('figure')?.getBoundingClientRect();
      const ends = [...lines.getClientRects(), figure ?? []]
        .flat()
        .map(({ bottom }) => bottom - top);
      cut = Math.max(0, ...ends.filter((end) => end <= mostCut + 1));
    });
    watch.observe(text);
    return () => watch.disconnect();
  };
</script>

<!-- What was said last is large. When somebody answers it goes up and gets small. -->
<div class="now">
  {#each before && !isLong ? [before] : [] as item (item.item)}
    <!-- It has been spoken before. -->
    <p class="who before" aria-live="off" out:sink>
      <b in:appear>{item.author}</b>
      <span in:shrink={item}>{spokenIn(item)}</span>
    </p>
  {/each}
</div>
<div class="now">
  {#each [now] as item (item.item)}
    <div in:rise out:sink>
      <p class="who">
        <b>{item.author}</b>
        {#if waiting}
          <button
            type="button"
            class="note"
            in:fade={{ duration: lasts(300) }}
            onmousedown={(event) => event.preventDefault()}
            onclick={onhear}
          >
            <b>{waiting}</b> has answered
          </button>
        {:else if addressee && addressee !== item.author}
          <span class="note">Reply to <b>{addressee}</b></span>
        {:else if joined && joined !== item.author}
          <span class="note" in:fade={{ duration: lasts(300) }}>
            <b>{joined}</b> has joined{isUngreeted ? '. Say hello' : ''}
          </span>
        {/if}
      </p>
      <!-- A link that is cut off comes into sight with the focus, and goes with it. -->
      <div
        class={{ words: true, alone: !before || isLong, brief: isBrief }}
        style:max-height={cut && `${cut}px`}
        onfocusout={({ currentTarget }) => (currentTarget.scrollTop = 0)}
      >
        <div
          style:--letter-size="{letters.size}px"
          style:--letter-line="{letters.line}px"
          style:--letter-track="{letters.track}em"
          {@attach measure}
        >
          {#if item.kind.type === 'post'}
            <p>{words}</p>
          {:else if 'mentions' in item}
            <Body
              body={words}
              mentions={item.mentions}
              swarm={item.files.length ? board.swarm : null}
              files={item.files}
            />
          {/if}
        </div>
      </div>
    </div>
  {/each}
</div>
{#if cut !== null}<a href={rest}>Read the rest<Icon name="unfold" /></a>{/if}

<style>
  .who {
    display: flex;
    font-size: 15px;
    font-weight: 500;
    line-height: 22px;
    white-space: pre;
  }

  b {
    color: var(--text-1);
    font-weight: 650;
  }

  .note {
    margin: 0 6px 0 auto;
  }

  .before {
    margin-bottom: 14px;
    padding-right: 6px;

    b {
      margin-right: 9px;
    }

    /* The large sentence itself, only smaller. */
    span {
      color: color-mix(in srgb, var(--text-1) 72%, var(--ground));
      letter-spacing: -0.03em;
      overflow: hidden;
      text-overflow: ellipsis;
      transform-origin: 0 0;
    }
  }

  .now {
    position: relative;
  }

  .words {
    overflow: hidden;
    min-height: 54px;
    margin-top: 1px;
    overflow-wrap: anywhere;
    --body-size: 17px;
    --body-line: 28px;
    --text-body: var(--text-1);

    &.alone {
      margin-top: 4px;
    }

    &.brief {
      margin-top: 0;

      :global(.markdown > p:first-child ~ *) {
        display: none;
      }
    }

    > div > p,
    :global(.markdown > :is(p:first-child, .source)) {
      color: var(--text-1);
      font-family: inherit;
      font-size: var(--letter-size);
      font-weight: 600;
      letter-spacing: var(--letter-track);
      line-height: var(--letter-line);
      text-wrap: wrap;
    }

    /* Here words are only words, whatever becomes of them. */
    :global(.markdown > .undrawn) {
      display: none;
    }

    :global(.markdown > * + *) {
      margin-top: 10px;
    }

    :global(.markdown > p:first-child + *) {
      margin-top: 8px;
    }

    :global(.markdown > p.undrawn + *) {
      margin-top: 0;
    }

    :global(.markdown li + li) {
      margin-top: 0;
    }

    /* Only the first one, and large it leads to the others. */
    :global(.files > * ~ :not(dialog)) {
      display: none;
    }

    :global(.markdown > p + .files) {
      margin-top: 12px;
    }

    :global(.files > figure:first-child) {
      display: flex;
      gap: 20px;
      align-items: flex-start;
      margin: 0;
    }

    :global(figure .print) {
      flex: none;
      float: none;
      width: min(
        var(--wide) * 1px,
        var(--picture-width, 214px),
        var(--picture-height) * var(--wide) / var(--high)
      );
      max-width: none;
      margin: 0;
    }

    :global(figcaption) {
      margin-top: -5px;
      color: var(--text-1);
    }

    :global(figcaption p:not(.small)) {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: var(--caption-lines);
      line-clamp: var(--caption-lines);
      overflow: hidden;
      text-wrap: pretty;
    }
  }

  a {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    color: var(--text-1);
    font-weight: 550;
    text-decoration: none;

    &:hover {
      color: var(--text-2);
    }
  }

  :global([data-width='phone']) {
    .who {
      line-height: 21px;
    }

    .before {
      margin-bottom: 9px;
      padding-right: 130px;
    }

    .note {
      margin-right: 0;
    }

    .words {
      min-height: 37px;
      margin-top: -3px;

      > div > p,
      :global(.markdown > p:first-child) {
        text-wrap: balance;
      }

      &.alone {
        margin-top: 4px;
      }

      &:has(:global(figure)) {
        margin-top: 5px;
      }

      --picture-width: 138px;

      :global(.markdown > p + .files) {
        margin-top: 10px;
      }

      :global(.files > figure:first-child) {
        gap: 14px;
      }

      :global(figure:not(.few) .print) {
        width: min(
          var(--wide) * 1px,
          var(--picture-width),
          var(--picture-height) * var(--wide) / var(--high)
        );
        margin: 0;
        border-radius: 7px;
      }

      :global(figcaption p:not(.small)) {
        line-height: 24px;
      }

      :global(figcaption .small) {
        margin-top: 2px;
        line-height: 20px;
      }
    }
  }
</style>
