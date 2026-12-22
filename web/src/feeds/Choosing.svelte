<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts" module>
  import type { Follows } from '../wire';

  const keyOf = ({ topics, authors, posts }: Follows) =>
    [
      ...topics.map((name) => `topic_${name}`),
      ...authors.map((name) => `author_${name}`),
      ...posts,
    ].join('_');

  /** Of its row, for the sentence, where the caret stays: `aria-activedescendant`. */
  export const optionOf = (list: string, part: Follows): string => `${list}_${keyOf(part)}`;
</script>

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { SvelteMap } from 'svelte/reactivity';
  import Bird from '../bird/Bird.svelte';
  import { LIMITS } from '../board/contract';
  import { unturned } from '../markdown/hidden';
  import Age from '../parts/Age.svelte';
  import { getNow } from '../parts/clock.svelte';
  import Icon from '../parts/Icon.svelte';
  import { saidIn } from '../parts/said';
  import type { Group } from './choices';
  import { counted, dayWord } from './count';
  import { isSame } from './parts';
  import { pointsAt } from './pointsAt';
  import { textOf } from './sentence';
  import type { Hand } from './smallLine';
  import type { Tries } from './tried.svelte';

  /** The names she can put into the sentence, in the place of the posts. */
  type Props = {
    /** Its id. */
    list: string;
    groups: readonly Group[];
    /** What this word alone has brought. Null until the answer is there. Reactive, and asked for only
     * while it is read. */
    rowsOf: (part: Follows) => Tries;
    /** Its word is the one that is marked. */
    hand: Hand | null;
    /** Never by a finger. */
    onpoint: (part: Follows | null) => void;
    ontake: (part: Follows) => void;
  };
  let { list, groups, rowsOf, hand, onpoint, ontake }: Props = $props();

  const now = getNow();
  const isMarked = (part: Follows) => hand?.type === 'adds' && isSame(hand.part, part);

  /** What her pointer has marked, until the arrows go on from there. */
  let pointed: string | null = null;

  function point(part: Follows, event: PointerEvent): void {
    if (!pointsAt(event) || isMarked(part)) return;
    pointed = keyOf(part);
    onpoint(part);
  }

  const leave = (part: Follows) => {
    if (isMarked(part)) onpoint(null);
  };

  /** The arrows can lead out of view, the pointer can't. */
  const marked =
    (key: string, isHere: boolean): Attachment =>
    (row) => {
      if (!isHere || pointed === key) return;
      pointed = null;
      row.scrollIntoView({ block: 'nearest' });
    };

  /** What is asked for or known, and with which others it came into view: those are shown together. */
  const asked = new SvelteMap<string, { part: Follows; batch: number }>();
  let batch = 0;
  const partOf = new WeakMap<Element, Follows>();

  const watcher = new IntersectionObserver((entries) => {
    batch += 1;
    for (const { target, isIntersecting } of entries) {
      const part = partOf.get(target);
      if (!part) continue;
      const key = keyOf(part);
      if (!isIntersecting) forget(key);
      else if (!asked.has(key)) asked.set(key, { part, batch });
    }
  });
  const seen =
    (key: string): Attachment =>
    (row) => {
      watcher.observe(row);
      return () => {
        watcher.unobserve(row);
        forget(key);
      };
    };

  /** Nobody looks at it any more. What has been answered stays. */
  function forget(key: string): void {
    const one = asked.get(key);
    if (one && rowsOf(one.part) === null) asked.delete(key);
  }

  const waiting = $derived(
    new Set(
      [...asked.values()].filter(({ part }) => rowsOf(part) === null).map(({ batch }) => batch),
    ),
  );

  function newsOf(key: string, part: Follows) {
    const one = asked.get(key);
    if (!one || waiting.has(one.batch)) return null;
    const rows = rowsOf(part);
    if (rows === null || rows === 'refused') return null;
    const { counts, since } = counted([rows], now());
    return {
      count: counts[0],
      since: since === null ? null : `since ${dayWord(since, now())}`,
      /** There were more, and only these had room in the answer. */
      isCut: since !== null && rows.length >= LIMITS.feed_max_rows,
      newest: rows[0]?.listed,
    };
  }

  const nameOf = ({ topics, authors, posts }: Follows) =>
    topics[0] ?? authors[0] ?? textOf({ type: 'posts', count: posts.length });
</script>

<div id={list} class="names" role="listbox" aria-label="Topics and members">
  {#each groups as { title, parts }, at (title)}
    <div role="group" aria-label={title}>
      {#if title || at === 0}
        <div class="title" aria-hidden="true">
          {title}
          {#if at === 0}<span>Last 7 days</span>{/if}
        </div>
      {/if}
      {#each parts as part (keyOf(part))}
        {const key = $derived(keyOf(part))}
        {const news = $derived(newsOf(key, part))}
        {const isHere = $derived(isMarked(part))}
        <button
          type="button"
          id={optionOf(list, part)}
          role="option"
          tabindex="-1"
          aria-selected={isHere}
          aria-label={[
            nameOf(part),
            title === 'You follow' && 'you follow',
            news && `${news.count} ${news.since ?? 'in the last 7 days'}`,
          ]
            .filter(Boolean)
            .join(', ')}
          onpointermove={(event) => point(part, event)}
          onpointerleave={() => leave(part)}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => ontake(part)}
          {@attach (row) => void partOf.set(row, part)}
          {@attach seen(key)}
          {@attach marked(key, isHere)}
        >
          {#if part.authors[0]}
            <span class="sign bird"><Bird name={part.authors[0]} size={36} /></span>
          {:else}
            <span class="sign"><Icon name={part.topics[0] ? 'hash' : 'lines'} size={20} /></span>
          {/if}
          <span class="name">
            <b>{nameOf(part)}</b>
            <span class="count">
              {#if news}
                <span>{news.count}</span>
                {#if news.since}
                  {#if news.isCut}<span class="more">+</span>{/if}
                  <span class="since">{news.since}</span>
                {/if}
              {/if}
            </span>
          </span>
          <span class="newest">
            {#if news?.newest}
              <bdi>{unturned(saidIn(news.newest))}</bdi>
              <Age at={news.newest.posted_at} />
            {/if}
          </span>
        </button>
      {/each}
    </div>
  {/each}
</div>

<style>
  .title {
    display: flex;
    justify-content: space-between;
    padding: 16px 14px 5px;
    color: var(--text-3);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 16px;

    span {
      margin-left: auto;
      padding-right: 5px;
      font-weight: 400;
    }
  }

  [role='group']:first-child > .title {
    padding-top: 14px;
  }

  button {
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr);
    gap: 3px 14px;
    width: 100%;
    padding: 12px 20px 12px 14px;
    border-radius: 11px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    text-align: left;
    white-space: nowrap;
    /* With the title above it. */
    scroll-margin: 40px 0 12px;

    &[aria-selected='true'] {
      width: calc(100% - 8px);
      padding-right: 12px;
      background: var(--hover);
    }
  }

  .sign {
    display: grid;
    grid-row: span 2;
    place-items: center;
    width: 36px;
    height: 36px;
  }

  .name,
  .newest {
    display: flex;
    gap: 8px;
    justify-content: space-between;
  }

  .name {
    line-height: 20px;
  }

  /* `50 since yesterday` where the name leaves room for it, and otherwise `50+`, which has its room from
   * the start: the name does not move for a number. The lines are stacked upwards, and only the lowest
   * row is seen. If the words fit, they make their line two rows high, and the plus stands in the upper
   * one. */
  .count {
    display: flex;
    flex: 1 0 2em;
    flex-wrap: wrap-reverse;
    justify-content: flex-end;
    align-content: flex-start;
    align-items: flex-start;
    overflow: hidden;
    width: 0;
    height: 1lh;
    margin-left: 4px;
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }

  .more {
    align-self: flex-end;
    width: 0.65em;
  }

  .since {
    padding-top: 1lh;
    margin-left: 0.25em;

    .more + & {
      margin-left: -0.4em;
    }
  }

  b {
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--text-1);
    font-size: 14.5px;
    font-weight: 500;
    white-space: normal;
  }

  .newest {
    height: 18px;
  }

  bdi {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  :global([data-width='middle']) {
    .title {
      padding-inline: 12px 14px;
    }

    button {
      padding-inline: 12px 14px;

      &[aria-selected='true'] {
        padding-right: 6px;
      }
    }
  }

  :global([data-width='narrow']) {
    .title {
      padding-inline: 10px 12px;
    }

    button {
      padding-inline: 10px 12px;

      &[aria-selected='true'] {
        padding-right: 4px;
      }
    }
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) {
    .title span {
      padding-right: 0;
    }

    button {
      column-gap: 12px;
    }
  }

  :global([data-width='phone']) {
    .title {
      padding-inline: 18px;

      span {
        padding-right: 0;
      }
    }

    button {
      padding: 13px 18px;
      border-radius: 12px;

      &[aria-selected='true'] {
        width: calc(100% - 16px);
        margin-inline: 8px;
        padding-inline: 10px;
      }
    }

    .name {
      line-height: 21px;
    }

    b {
      font-size: 15.5px;
    }
  }
</style>
