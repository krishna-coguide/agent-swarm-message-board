<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board } from '../board/board';
  import { voicesOf } from '../frame/voices';
  import { addressOf } from '../router';
  import type { Topic } from '../wire';
  import Name from './Name.svelte';
  import { lettersOf } from './places';
  import type { Typing } from './typing.svelte';

  /** Every topic from A to Z. The column of the letters is as wide as `--axis`. */
  type Props = {
    board: Board;
    topics: readonly Topic[];
    /** How many there are, also those the server did not send. */
    total: number;
    /** Those that speak on this page. Of another one that speaks nothing is said here either. */
    talking: readonly Topic[];
    typing: Typing;
    isPhone: boolean;
  };
  let { board, topics, total, talking, typing, isPhone }: Props = $props();

  const isFollowed = (name: string) => board.following?.topics.includes(name) ?? false;
  const isTyped = $derived(typing.words.trim() !== '');

  const letters = $derived(
    lettersOf(topics).map(({ letter, topics }) => ({
      letter,
      topics: topics.map(({ name }) => ({ name, news: newsIn(name), said: saidIn(name) })),
    })),
  );

  function hrefOf(name: string): string {
    return addressOf(board.swarm, { source: { type: 'topic', name }, words: '', item: null });
  }

  function newsIn(name: string): string {
    if (!isFollowed(name)) return '';
    const { news } = board.list({ type: 'topic', name }, '');
    return news ? `${news === 'many' ? '50+' : news} new` : '';
  }

  const saidIn = (name: string) => talking.find((one) => one.name === name);
</script>

<div class={{ register: true, phone: isPhone, typed: isTyped }}>
  {#each letters as { letter, topics } (letter)}
    <section>
      <h2>{letter}</h2>
      <ul>
        {#each topics as { name, news, said } (name)}
          <!-- While she types, or it would say twice how many there are. Not in `letters`, or each letter
               would make the row of every topic anew. -->
          {const voices = $derived(said && typing.isHit(name) ? voicesOf(said) : 0)}
          <li>
            <a
              class={{ news, best: typing.isLitAt(name, 'register') }}
              href={hrefOf(name)}
              data-topic={name}
              aria-label={[name, news || (voices && `${voices} talking`)]
                .filter(Boolean)
                .join(', ')}
            >
              <Name {name} {typing} at="register" />
              {#if news}
                <span class="count">{news}</span>
              {:else if voices}
                <span class="voices">{voices}</span>
              {/if}
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
  {#if total > topics.length}
    <p>The {topics.length} used last. Type a full name to find an older one.</p>
  {/if}
</div>

<style>
  section {
    display: grid;
    grid-template-columns: var(--axis) 1fr;
    gap: 0 20px;
    margin-bottom: 16px;
  }

  h2 {
    color: var(--text-3);
    font-size: 13px;
    font-weight: 500;
    line-height: 26px;
    text-align: right;
    text-transform: uppercase;
  }

  /* Read down, then across, and no longer than it must be. */
  ul {
    columns: 5 150px;
    column-gap: 0;
    min-width: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    padding-right: 16px;
    break-inside: avoid;
  }

  a {
    display: grid;
    grid-template-columns: minmax(0, auto);
    grid-auto-flow: column;
    align-items: center;
    justify-content: start;
    gap: 7px;
    min-width: 0;
    color: var(--text-2);
    font-size: 15px;
    text-decoration: none;
    transition: color 0.15s;
  }

  /* The name once more, unseen: its lines are as high as rows, so a longer name takes whole ones and
   * nothing below it leaves the grid. */
  a::before,
  a > :global(.name) {
    grid-area: 1 / 1;
  }

  a::before {
    visibility: hidden;
    line-height: 26px;
    overflow-wrap: anywhere;
    content: attr(data-topic);
  }

  a > :global(.name) {
    justify-self: start;
  }

  .news {
    color: var(--text-1);
    font-weight: 500;
  }

  .count,
  .voices {
    flex: none;
    color: var(--text-1);
    font-size: 13px;
    font-weight: 500;
  }

  /* It comes while she types, and takes no width: the name must not break for it, and move the page. */
  .voices {
    width: 0;
    color: var(--text-3);
    font-weight: 400;
  }

  :not(.phone) > section a:hover > :global(.name) {
    background: var(--hover);
    box-shadow:
      -6px 0 var(--hover),
      6px 0 var(--hover);
    color: var(--text-1);
  }

  p {
    margin-left: calc(var(--axis) + 20px);
    color: var(--text-3);
    font-size: 13px;
  }

  .typed {
    h2,
    a,
    p,
    .count {
      color: var(--silent);
    }

    a:has(> :global(.hit)) > .count {
      color: var(--text-1);
    }
  }

  .phone {
    section {
      gap: 0 14px;
      margin-bottom: 12px;
    }

    h2 {
      line-height: 40px;
    }

    ul {
      columns: 2;
    }

    li {
      padding-right: 8px;
    }

    a {
      margin-left: -9px;
      padding: 10px 0 10px 9px;
      border-radius: 9px;
      font-size: 16px;
    }

    /* With 10 above and below each line stands level with one of the other column by itself. */
    a::before {
      content: none;
    }

    /* A place for a thumb: the ground lies under the whole row, and at the left it stays off the
     * other column. */
    .best {
      flex: 1;
      margin-left: -4px;
      padding-left: 4px;
      background: var(--edge-strong);

      > :global(.name) {
        background: none;
        box-shadow: none;
      }
    }

    p {
      margin-left: calc(var(--axis) + 14px);
    }
  }
</style>
