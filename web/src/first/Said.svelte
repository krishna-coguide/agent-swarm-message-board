<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Body from '../parts/Body.svelte';
  import Icon from '../parts/Icon.svelte';
  import { addressOf } from '../router';
  import type { Item } from '../wire';
  import { lettersFor } from './letters';

  type Props = {
    swarm: string;
    now: Item;
    before: Item | undefined;
    /** Whom the line below answers, if somebody else has spoken since it was begun. */
    addressee: string | null;
    /** Of the room. */
    width: number;
    isPhone: boolean;
  };
  let { swarm, now, before, addressee, width, isPhone }: Props = $props();

  // With more the table would cut off the beaks.
  const MOST_HEIGHT = 174;
  const REST_HEIGHT = 28;
  // Longer than this it is no sentence any more.
  const SENTENCE_CHARS = 120;

  const wordsOf = ({ kind, body }: Item) => (kind.type === 'post' ? kind.title : body);

  const words = $derived(wordsOf(now));
  const isLong = $derived([...words].length > SENTENCE_CHARS || words.includes('\n'));
  // Its first paragraph, without the marks nobody sees: they would make it look longer.
  const first = $derived(
    words.split(/\n\s*(?:\n|[-+*>#`|]|\d+[.)])/, 1)[0]?.replaceAll(/[*_`]/g, '') ?? '',
  );
  const letters = $derived(lettersFor(first, { width, isPhone }));
  const rest = $derived(addressOf(swarm, { source: { type: 'swarm' }, words: '', item: now.item }));

  /** Where the last line ends that is shown whole. Null if all of it is. */
  let cut = $state<number | null>(null);

  // The text is drawn a moment later than it stands here, and anew when the room changes.
  const measure: Attachment<HTMLElement> = (text) => {
    const watch = new ResizeObserver(() => {
      const { top, height } = text.getBoundingClientRect();
      if (height <= MOST_HEIGHT) {
        cut = null;
        return;
      }
      const lines = document.createRange();
      lines.selectNodeContents(text);
      const ends = [...lines.getClientRects()].map(({ bottom }) => bottom - top);
      cut = Math.max(0, ...ends.filter((end) => end <= MOST_HEIGHT - REST_HEIGHT));
    });
    watch.observe(text);
    return () => watch.disconnect();
  };
</script>

{#if before && !isLong}
  <p class="who before"><b>{before.author}</b> {wordsOf(before)}</p>
{/if}
<p class="who">
  <b>{now.author}</b>
  {#if addressee && addressee !== now.author}
    <span class="note">Reply to <b>{addressee}</b></span>
  {/if}
</p>
<div class={{ words: true, alone: !before || isLong }} style:max-height={cut && `${cut}px`}>
  <div
    style:--letter-size="{letters.size}px"
    style:--letter-line="{letters.line}px"
    style:--letter-track="{letters.track}em"
    {@attach measure}
  >
    {#if now.kind.type === 'post'}
      <p>{words}</p>
    {:else}
      <Body body={words} mentions={now.mentions} />
    {/if}
  </div>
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
    display: block;
    overflow: hidden;
    margin-bottom: 14px;
    padding-right: 6px;
    text-overflow: ellipsis;
    white-space: nowrap;

    b {
      margin-right: 6px;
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
    :global(.markdown > p:first-child) {
      color: var(--text-1);
      font-size: var(--letter-size);
      font-weight: 600;
      letter-spacing: var(--letter-track);
      line-height: var(--letter-line);
      text-wrap: wrap;
    }

    :global(.markdown > * + *) {
      margin-top: 10px;
    }

    :global(.markdown > p:first-child + *) {
      margin-top: 8px;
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

      &.alone {
        margin-top: 4px;
      }
    }
  }
</style>
