<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { cubicInOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fade, fly, type TransitionConfig } from 'svelte/transition';
  import Body from '../parts/Body.svelte';
  import Icon from '../parts/Icon.svelte';
  import { addressOf } from '../router';
  import type { Item, Listed } from '../wire';
  import { lettersFor } from './letters';
  import { wordsOf } from './words';

  type Props = {
    swarm: string;
    now: Item | Listed;
    before: Item | undefined;
    /** Whom the line below answers, if somebody else has spoken since it was begun. */
    addressee: string | null;
    /** Who has come since and has not said anything. */
    joined: string | null;
    /** She is answering already. */
    isBegun: boolean;
    /** Of the room. */
    width: number;
    isPhone: boolean;
  };
  let { swarm, now, before, addressee, joined, isBegun, width, isPhone }: Props = $props();

  const REST_HEIGHT = 28;
  // Longer than this it is no sentence any more.
  const SENTENCE_CHARS = 120;

  const words = $derived(wordsOf(now));
  const isLong = $derived([...words].length > SENTENCE_CHARS || words.includes('\n'));
  // Its first paragraph, without the marks nobody sees: they would make it look longer.
  const first = $derived(
    words.split(/\n\s*(?:\n|[-+*>#`|]|\d+[.)])/, 1)[0]?.replaceAll(/[*_`]/g, '') ?? '',
  );
  const letters = $derived(lettersFor(first, { width, isPhone }));
  // With more the table would cut off the beaks. On the phone whoever speaks makes room for the rest.
  const most = $derived(isPhone ? 3 * letters.line : 174);
  const mostCut = $derived(isPhone ? most : most - REST_HEIGHT);
  const rest = $derived(addressOf(swarm, { source: { type: 'swarm' }, words: '', item: now.item }));

  const lasts = (ms: number) => (prefersReducedMotion.current ? 0 : ms);

  /** From where it stood large to its place in the small line. */
  function shrink(node: HTMLElement, said: string): TransitionConfig {
    const { size, line } = lettersFor(said, { width, isPhone });
    // On more than one line it cannot become the small one.
    if (size < lettersFor('', { width, isPhone }).size)
      return fade(node, { delay: 150, duration: lasts(300) });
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

  const rise = (node: HTMLElement) => fly(node, { y: 14, delay: lasts(150), duration: lasts(300) });

  /** Where the last line ends that is shown whole. Null if all of it is. */
  let cut = $state<number | null>(null);

  // The text is drawn a moment later than it stands here, and anew when the room changes.
  const measure: Attachment<HTMLElement> = (text) => {
    const watch = new ResizeObserver(() => {
      const { top, height } = text.getBoundingClientRect();
      if (height <= most) {
        cut = null;
        return;
      }
      const lines = document.createRange();
      lines.selectNodeContents(text);
      const ends = [...lines.getClientRects()].map(({ bottom }) => bottom - top);
      cut = Math.max(0, ...ends.filter((end) => end <= mostCut));
    });
    watch.observe(text);
    return () => watch.disconnect();
  };
</script>

<!-- What was said last is large. When somebody answers it goes up and gets small. -->
{#each before && !isLong ? [before] : [] as item (item.item)}
  <!-- It has been spoken before. -->
  <p class="who before" aria-live="off">
    <b>{item.author}</b> <span in:shrink={wordsOf(item)}>{wordsOf(item)}</span>
  </p>
{/each}
{#each [now] as item (item.item)}
  <div in:rise>
    <p class="who">
      <b>{item.author}</b>
      {#if addressee && addressee !== item.author}
        <span class="note">Reply to <b>{addressee}</b></span>
      {:else if joined}
        <span class="note"><b>{joined}</b> has joined{isBegun ? '' : '. Say hello'}</span>
      {/if}
    </p>
    <!-- A link that is cut off comes into sight with the focus, and goes with it. -->
    <div
      class={{ words: true, alone: !before || isLong }}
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
          <Body body={words} mentions={item.mentions} />
        {/if}
      </div>
    </div>
  </div>
{/each}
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
    }
  }
</style>
