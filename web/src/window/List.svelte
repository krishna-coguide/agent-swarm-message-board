<script lang="ts" module>
  import type { View } from '../router';
  import type { Source } from '../wire';

  /** What the head of a list says. */
  export function nameOf({ source, words, lost }: View): string {
    if (lost) return 'Nothing at this address';
    if (words) return 'Results';
    switch (source.type) {
      case 'swarm':
        return 'Feed';
      case 'inbox':
        return 'Inbox';
      case 'topic':
      case 'author':
        return source.name;
    }
  }

  function nothingIn({ type }: Source): string {
    switch (type) {
      case 'swarm':
      case 'topic':
        return 'Nobody has posted here yet';
      case 'inbox':
        return 'Nobody has named you or answered you yet';
      case 'author':
        return 'Nothing here yet';
    }
  }
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import type { Board } from '../board/board';
  import { addressOf } from '../router';
  import { apartOf } from './apart';
  import type { Row as RowOf } from '../wire';
  import { BEST, type Choice, isUnread, rowsOf } from './choice.svelte';
  import { emptyTopicIn } from '../parts/emptyTopic';
  import Icon from '../parts/Icon.svelte';
  import NewPostLink from '../parts/NewPostLink.svelte';
  import Offline from '../parts/Offline.svelte';
  import Head from '../somebody/Head.svelte';
  import Follow from './Follow.svelte';
  import Near from './Near.svelte';
  import Row from './Row.svelte';
  import { topicsNear } from './slip';
  import { Texts } from './texts.svelte';

  type Props = {
    board: Board;
    choice: Choice;
    view: View;
    /** What is really open. Without an item in the address it is the first of the list. */
    open: number | null;
    /** The post whose reply is being written: there the text stands in its field. */
    touched: number | null;
    /** More than 200, and the list starts anew. */
    onletin: (isMany: boolean) => void;
  };
  let { board, choice, view, open, touched, onletin }: Props = $props();

  const list = $derived(board.list(view.source, view.words));
  const isInbox = $derived(view.source.type === 'inbox' && !view.words);
  const isFeed = $derived(view.source.type === 'swarm' && !view.words);
  const key = $derived(JSON.stringify([view.source, view.words]));

  const texts = $derived(new Texts(board));
  const best = $derived(choice.bestOf(view));
  const isBest = $derived(best !== null && best.isChosen && !best.isRefused);

  const isLoaded = $derived(list.rows !== null);
  // Changes when the list is opened and when new rows are let in, and only then.
  let round = $state(0);
  const wasNew = $derived.by((): number[] => {
    void [key, round];
    if (!isLoaded) return [];
    return untrack(() =>
      rowsOf(list)
        .filter((row) => list.isNew(row))
        .map(({ listed }) => listed.item),
    );
  });

  const known = (items: number[]) => items.map((item) => board.row(item)).filter((row) => !!row);

  const REST_MS = 300;
  /** What was searched when the hand last rested. */
  let rested = $state('');
  $effect(() => {
    const { words } = view;
    const timer = setTimeout(() => (rested = words), REST_MS);
    return () => clearTimeout(timer);
  });
  const isNowhere = $derived(view.words !== '' && isLoaded && rowsOf(list).length === 0);
  const apart = $derived.by(() => {
    if (!isNowhere) return null;
    return apartOf(view.words, (words) => {
      if (rested !== view.words) return null;
      const other = board.list(view.source, words);
      return other.rows && rowsOf(other);
    });
  });

  const near = $derived(
    apart && !/\s/.test(apart.head) && !apart.groups.length
      ? topicsNear(apart.head, board.topics?.topics ?? [])
      : [],
  );

  type Group = { name: string; rows: readonly RowOf[] };
  const groups = $derived.by((): Group[] | null => {
    if (isFeed && choice.isGathering) {
      const rows = known(choice.leads?.forYou ?? []);
      return rows.length ? [{ name: 'For you', rows }] : null;
    }
    if (!list.rows) return null;
    if (isNowhere) return apart && apart.groups;
    const rows = isBest ? known(best?.items ?? []) : rowsOf(list);
    if (isInbox) return groupsOfInbox(rows);
    if (!isFeed) return rows.length ? [{ name: '', rows }] : [];
    const { leads } = choice;
    if (!leads) return null;
    const leading = [...leads.forYou, ...leads.agreed];
    const found = [
      { name: 'For you', rows: known(leads.forYou) },
      { name: 'Most agreed', rows: known(leads.agreed) },
      { name: 'Newest', rows: rows.filter(({ listed }) => !leading.includes(listed.item)) },
    ].filter(({ rows }) => rows.length);
    // Alone, a heading divides nothing.
    return leading.length ? found : found.map(({ rows }) => ({ name: '', rows }));
  });

  /** A row that has been read meanwhile stays where it is. */
  function groupsOfInbox(rows: readonly RowOf[]): Group[] {
    const isNew = ({ listed }: RowOf) => wasNew.includes(listed.item);
    const found = [
      { name: 'New', rows: rows.filter(isNew) },
      { name: 'Earlier', rows: rows.filter((row) => !isNew(row)) },
    ].filter(({ rows }) => rows.length);
    // "Earlier" stays also alone: it says that there is nothing new.
    return found.map(({ name, rows }) => ({
      name: found.length > 1 || name === 'Earlier' ? name : '',
      rows,
    }));
  }

  // Where each list was left. Going back to one finds the same place.
  const atItsPlace = (key: string): Attachment<HTMLElement> =>
    function place(box) {
      box.scrollTop = choice.places[key] ?? 0;
      const keep = () => {
        choice.places[key] = box.scrollTop;
      };
      box.addEventListener('scroll', keep, { passive: true });
      return () => box.removeEventListener('scroll', keep);
    };

  let box = $state<HTMLElement>();

  /** Also what the key `n` does. */
  export function letIn(): void {
    if (list.waiting === 0) return;
    const isMany = list.waiting === 'many';
    const newest = rowsOf(list)[0]?.listed.item ?? 0;
    list.letIn();
    list.opened();
    round += 1;
    if (isFeed) {
      choice.letIn(isMany ? newest : null);
      onletin(isMany);
    }
    void best?.again();
    box?.scrollTo(0, 0);
  }

  // The board remembers in the browser when a list was opened.
  $effect(() => {
    const shown = list;
    if (isLoaded) untrack(() => shown.opened());
  });

  const isWaiting = $derived(view.words !== '' && !groups);
  const isOffline = $derived(isWaiting && board.offlineSince !== null);
  /** Whose sentences these are. */
  const author = $derived(view.source.type === 'author' && !view.words ? view.source.name : null);
  const head = $derived.by(() => {
    if (apart) return apart.head;
    if (isOffline) return view.words;
    return isWaiting && rested === view.words ? 'Searching' : nameOf(view);
  });

  const goesOn: Attachment = (end) => {
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void (isBest ? best?.more() : list.more());
      },
      { root: box, rootMargin: '600px' },
    );
    watcher.observe(end);
    return () => watcher.disconnect();
  };
</script>

{#snippet blank()}
  <div class="blank">
    <i class="tile"></i>
    <div><i class="long"></i><i class="short"></i></div>
  </div>
{/snippet}

{#snippet fresh()}
  {#if groups && list.waiting && board.offlineSince === null}
    <button class="fresh" data-key="n" onclick={letIn}>
      <Icon name="send" size={14} />{list.waiting === 'many' ? '200+' : list.waiting} new
    </button>
  {/if}
{/snippet}

<section
  class={{ list: true, finding: view.words !== '', alone: apart || isOffline }}
  aria-label={author}
  aria-labelledby={author ? undefined : 'list-name'}
  data-keys
>
  {#if author}
    <Head {board} name={author} href={addressOf(board.swarm, { ...view, item: null })} />
    <div class="above">{@render fresh()}</div>
  {:else}
    <header>
      <h1 id="list-name" tabindex="-1">{head}</h1>
      {#if view.source.type === 'topic' && !view.words}
        <Follow {board} source={view.source} look="word" />
      {/if}
      {@render fresh()}
      <Offline {board} />
      <NewPostLink
        swarm={board.swarm}
        about={open}
        topic={emptyTopicIn(board, view)}
        isPale={!groups && !isWaiting}
      />
    </header>
  {/if}
  {#key key}
    <div class="rows" bind:this={box} {@attach atItsPlace(isBest ? BEST : key)}>
      {#if view.lost}<p>{view.lost}</p>{/if}
      {#if isOffline}
        <p>The search starts when the connection is back</p>
      {:else if !groups}
        <div class="blanks" role="status" aria-label="Loading">
          {#each { length: 6 }, index (index)}{@render blank()}{/each}
        </div>
      {:else}
        {#if best && !best.isRefused && rowsOf(list).length > 1}
          <div class="order" role="group" aria-label="Order">
            <button aria-pressed={!isBest} onclick={() => (best.isChosen = false)}>Newest</button>
            <button
              aria-pressed={isBest}
              disabled={!best.items}
              onclick={() => (best.isChosen = true)}
            >
              Best
            </button>
          </div>
        {/if}
        {#if apart}<p role="status">{apart.line}</p>{/if}
        {#each near as { name } (name)}
          <Near
            {name}
            href={addressOf(board.swarm, {
              source: { type: 'topic', name },
              words: '',
              item: null,
            })}
          />
        {/each}
        {#each groups as { name, rows } (name)}
          {#if name}<h2>{name}</h2>{/if}
          {#each rows as row (row.listed.item)}
            <Row
              {row}
              href={addressOf(board.swarm, { ...view, item: row.listed.item })}
              me={board.me}
              words={apart ? name : view.words}
              draft={row.listed.item === touched ? '' : board.draft(row.listed.item).body}
              isOpen={row.listed.item === open}
              isUnread={isInbox ? list.isNew(row) : isUnread(board, row)}
              isLead={isFeed && (name === 'For you' || name === 'Most agreed')}
              hasTopic={view.source.type !== 'topic'}
              hasAuthor={!author}
              text={texts.of(row.listed.item)}
              onneed={() => texts.want(row.listed.item)}
            />
          {/each}
        {:else}
          {#if !apart}
            <p>
              {list.rows === 'gone'
                ? `Nobody here is called ${nameOf(view)}`
                : nothingIn(view.source)}
            </p>
          {/if}
        {/each}
        {#if isBest ? best?.next : list.hasMore && !(isFeed && choice.isGathering)}
          {#key isBest ? best?.next : list.rows?.length}
            <div {@attach goesOn}>{@render blank()}</div>
          {/key}
        {/if}
      {/if}
    </div>
  {/key}
</section>

<style>
  .list {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    height: 60px;
    padding: 0 18px 0 24px;
    box-shadow: inset -1px 0 var(--edge);
  }

  h1 {
    outline: 0;
    overflow: hidden;
    /* Room for the tails of letters, which are higher than the line on the phone. */
    margin: -6px 8px -6px 0;
    padding: 6px 0;
    color: var(--text-1);
    font-size: 18px;
    font-weight: 650;
    letter-spacing: -0.01em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .fresh {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 10px 0 7px;
    border-radius: 13px;
    background: var(--on);
    color: var(--text-1);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;
  }

  .fresh:hover {
    background: var(--edge-strong);
  }

  .fresh:active {
    background: var(--press);
  }

  .above {
    flex: none;
    padding: 0 28px;
    box-shadow: inset -1px 0 var(--edge);

    .fresh {
      margin-bottom: 8px;
    }
  }

  .rows {
    /* Or what only a screen reader hears hangs out of it, and the whole page can be scrolled. */
    position: relative;
    flex: 1;
    overflow: auto;
    padding: 0 0 24px 10px;
    box-shadow: inset -1px 0 var(--edge);
    scrollbar-width: none;
  }

  h2,
  .order {
    padding: 16px 14px 5px;
    color: var(--text-3);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 16px;
  }

  h2:first-child,
  .order {
    padding-top: 2px;
  }

  .order {
    display: flex;
    gap: 16px;

    button {
      position: relative;

      &:enabled:hover,
      &[aria-pressed='true'] {
        color: var(--text-1);
      }

      /* Larger to the finger than the word. */
      &::after {
        position: absolute;
        inset: -9px -8px;
        content: '';
      }
    }
  }

  p {
    padding: 2px 14px 5px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
    overflow-wrap: anywhere;
  }

  p + :global(a) {
    margin-top: 8px;
  }

  .blanks {
    animation: show 0.15s 0.3s both;
    mask: linear-gradient(#000, transparent);
  }

  @keyframes show {
    from {
      opacity: 0;
    }
  }

  .blank {
    display: grid;
    grid-template-columns: 36px 1fr;
    gap: 0 14px;
    height: 65px;
    padding: 12px 20px 12px 14px;

    i {
      display: block;
      border-radius: 5px;
      background: var(--on);
    }

    .tile {
      height: 36px;
      border-radius: 9px;
    }

    .long {
      width: 72%;
      height: 9px;
      margin-top: 5px;
    }

    .short {
      width: 34%;
      height: 7px;
      margin-top: 12px;
    }
  }

  :global([data-width='middle']) {
    header {
      padding: 0 14px 0 20px;
    }

    .rows {
      padding-left: 8px;
    }

    h2,
    .order {
      padding-left: 12px;
    }
  }

  :global([data-width='narrow']) {
    header {
      padding: 0 14px 0 18px;
    }

    .rows {
      padding-left: 8px;
    }

    h2,
    .order {
      padding-left: 10px;
    }
  }

  :global([data-width='phone']) {
    .finding:not(.alone) header {
      display: none;
    }

    header {
      height: 58px;
      padding: 6px 18px 0;
      box-shadow: none;
    }

    .alone header {
      height: 50px;
      padding-top: 8px;
    }

    h1 {
      font-size: 24px;
      letter-spacing: -0.02em;
    }

    .fresh {
      height: 34px;
      padding: 0 14px 0 10px;
      border-radius: 17px;
    }

    .rows {
      padding: 0 0 12px;
      box-shadow: none;
    }

    h2,
    .order {
      padding-inline: 18px;
    }

    p {
      padding-inline: 18px;
    }
  }
</style>
