<script lang="ts" module>
  /** How Moving gives way when the column is too low: how many topics, and how many of them with
   * their crowd in rows. Only after the last one does the column scroll. */
  const STEPS = [
    [6, 2],
    [5, 2],
    [4, 2],
    [3, 2],
    [3, 1],
    [3, 0],
    [2, 0],
  ] as const;
</script>

<script lang="ts">
  import { flushSync, type Snippet, untrack } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import { addressOf, type Go, topicsOf, type View } from '../router';
  import type { SigningOut } from '../signOut';
  import type * as Wire from '../wire';
  import Icon, { type IconName } from '../parts/Icon.svelte';
  import Word from '../parts/Word.svelte';
  import Find, { type Finding } from './Find.svelte';
  import Menu from './Menu.svelte';
  import type { Moving } from './moving.svelte';
  import Topic from './Topic.svelte';
  import type { Swarm } from './swarm';
  import { voicesOf } from './voices';
  import type { Width } from './width';

  type Props = {
    board: Board;
    moving: Moving;
    /** Null where no row is lit. */
    view: View | null;
    go: Go;
    width: Width;
    /** Every swarm this browser remembers, the open one among them. */
    swarms: Swarm[];
    signOut: SigningOut;
    /** "Keys" in the menu. */
    onkeys: () => void;
    /** On the middle widths the column is a strip until it is unfolded over the list. */
    isUnfolded: boolean;
    /** The row "New post". Only beside the first morning, which has no list to carry the button. */
    onnewpost?: () => void;
    /** "Let others in", above the reader's own name. Beside it the column is never a strip. */
    invite?: Snippet;
    /** The page of all topics is open, and the field belongs to it. On the phone it has its own. */
    finding?: Finding;
  };
  let {
    board,
    moving,
    view,
    go,
    width,
    swarms,
    signOut,
    onkeys,
    isUnfolded = $bindable(),
    onnewpost,
    invite,
    finding,
  }: Props = $props();

  const isStrip = $derived((width === 'middle' || width === 'narrow') && !isUnfolded && !invite);
  const newsIn = (source: Wire.Source) => board.list(source, '').news;
  const inbox: Wire.Source = { type: 'inbox' };
  const followed = $derived([
    ...(board.following?.topics ?? []).map((name): Wire.Source => ({ type: 'topic', name })),
    ...(board.following?.authors ?? []).map((name): Wire.Source => ({ type: 'author', name })),
  ]);

  let lists = $state<HTMLElement>();
  let height = $state(0);
  // Begins anew with each change of what must fit, as a new object even if it was at 0 already. The
  // browser paints only the step that fits.
  let fit = $derived.by(() => {
    void [height, moving.topics, followed, swarms.length, onnewpost];
    return { step: 0 };
  });
  $effect(() => {
    if (isStrip || width === 'phone' || !lists || fit.step === STEPS.length) return;
    if (lists.scrollHeight > lists.clientHeight) fit = { step: fit.step + 1 };
  });
  const topics = $derived.by(() => {
    const [most, crowds] = STEPS[fit.step] ?? [2, 0];
    return moving.topics.slice(0, most).map((topic, index) => ({
      topic,
      ...crowdOf(topic, index < crowds),
    }));
  });

  const open = $derived(view?.source.type === 'topic' && !view.words ? view.source.name : null);
  const isFollowingKnown = $derived(board.following !== null);
  const isFollowed = (name: string) => board.following?.topics.includes(name) ?? false;
  // A topic that is followed and moves has two rows. The one she came by stays lit, also when she
  // follows it now.
  const cameFollowed = $derived.by(() => {
    void isFollowingKnown;
    const name = open;
    return name !== null && untrack(() => isFollowed(name));
  });
  // `cameFollowed` is read first and by every row, or it would not notice that she was elsewhere.
  const isLitInMoving = $derived(
    !(cameFollowed && open && isFollowed(open)) && topics.some(({ topic }) => topic.name === open),
  );
  const isLit = (source: Wire.Source) =>
    !(isLitInMoving && source.type === 'topic') && isHere(source);

  const hasMoreTopics = $derived((moving.answer?.total ?? 0) > topics.length);
  const hasNews = $derived(
    followed.some((source) => newsIn(source) !== 0) || swarms.some(({ news }) => news !== 0),
  );

  const isHere = (source: Wire.Source) =>
    view !== null &&
    !view.words &&
    source.type === view.source.type &&
    (!('name' in source) || ('name' in view.source && source.name === view.source.name));
  const hrefOf = (source: Wire.Source) => addressOf(board.swarm, { source, words: '', item: null });

  type Crowd = {
    birds: string[];
    voices: number;
    /** How many more than the birds spoke. */
    rest: number;
    isWide: boolean;
  };

  /** The liveliest topics show their crowd in rows, the others up to three on their line. */
  function crowdOf(topic: Wire.Topic, hasRows: boolean): Crowd {
    const voices = voicesOf(topic);
    const isWide = voices > 3 && hasRows;
    let shown = Math.min(voices, 3);
    if (isStrip) shown = voices > 12 ? 6 : Math.min(voices, 4);
    else if (isWide && width === 'phone') shown = voices > 18 ? 17 : voices;
    else if (isWide) shown = voices > 12 ? 11 : voices > 6 && voices < 12 ? 5 : voices;
    const birds = topic.recent_authors.slice(0, shown);
    const rest = isWide && !isStrip ? voices - birds.length : 0;
    const known = topic.recent_authors.slice(0, voices);
    return moving
      .joinedIn(topic.name)
      .reduce((crowd, name) => seat(crowd, name, known.includes(name)), {
        birds,
        voices,
        rest,
        isWide,
      });
  }

  /** On a free place at the end of the row, or else on the last one: no row begins for anybody, or
   * all that stands below would move. */
  function seat(crowd: Crowd, name: string, isCounted: boolean): Crowd {
    const { birds, rest, isWide } = crowd;
    if (birds.includes(name)) return crowd;
    const hasRest = isWide && !isStrip;
    const places = isStrip ? 2 : !isWide ? 3 : width === 'phone' ? 9 : 6;
    const isFree = rest === 0 && birds.length % places !== 0;
    // The number of the others needs a place as well.
    const kept = isFree ? birds : birds.slice(0, hasRest && rest === 0 ? -2 : -1);
    const voices = crowd.voices + (isCounted ? 0 : 1);
    const all = [...kept, name];
    return { birds: all, voices, rest: hasRest ? voices - all.length : 0, isWide };
  }

  const amount = (count: number | 'many') => (count === 'many' ? '50+' : count);

  const fold = () => {
    isUnfolded = false;
  };

  let field = $state<Find>();
  const own = $derived(width === 'phone' ? undefined : finding);
  const herself = $derived({ type: 'author', name: board.me } as const);

  const searched = $derived(view?.words ?? '');

  /** Always in the whole swarm, also beside one topic. */
  function search(words: string): void {
    go({ source: { type: 'swarm' }, words, item: null }, searched ? 'replace' : 'push');
  }

  let isPointedAt = $state(false);
  let hasKeyboard = $state(false);

  export function isInUse(): boolean {
    return isUnfolded || isPointedAt || hasKeyboard;
  }

  /** A pressed link keeps the focus too, long after the pointer has left. */
  function hearFocus({ target }: FocusEvent) {
    hasKeyboard = target instanceof Element && target.matches(':focus-visible');
  }

  /** Also what the key `/` does. */
  export function find(): void {
    if (isStrip) isUnfolded = true;
    // The field is only there once the column is unfolded, and the next letter belongs into it.
    flushSync();
    field?.focus();
  }
</script>

{#snippet link(source: Wire.Source, name: string, icon: IconName | null, count: number | 'many')}
  <a
    class="link"
    href={hrefOf(source)}
    aria-current={isLit(source) ? 'page' : undefined}
    onclick={fold}
    aria-label={count ? `${name}, ${amount(count)} new` : name}
  >
    {#if icon}<Icon name={icon} size={18} />{:else}<Bird {name} size={18} />{/if}
    <span class="name">{name}</span>
    {#if count}
      <span class={{ count: true, you: source.type === 'inbox' }}>{amount(count)}</span>
    {/if}
  </a>
{/snippet}

<nav
  class={{ side: true, strip: isStrip, unfolded: isUnfolded, finding: searched !== '' }}
  aria-label="Lists"
  onpointerenter={() => (isPointedAt = true)}
  onpointerleave={() => (isPointedAt = false)}
  onfocusin={hearFocus}
  onfocusout={() => (hasKeyboard = false)}
>
  <div class="brand"><Word height={isStrip ? 20 : 18} isShort={isStrip} /></div>
  {#if isStrip}
    <button class="find" data-key="/" aria-label="Search" onclick={find}>
      <Icon name="search" size={17} />
    </button>
  {:else}
    <Find
      bind:this={field}
      words={own?.words ?? searched}
      hear={own?.hear ?? search}
      press={own?.press}
      below={own?.below}
    />
  {/if}
  <div
    class={{ lists: true, scrolls: fit.step === STEPS.length }}
    bind:this={lists}
    bind:clientHeight={height}
  >
    {@render link(inbox, 'Inbox', 'inbox', newsIn(inbox))}
    {@render link({ type: 'swarm' }, 'Feed', 'feed', 0)}
    {#if onnewpost && width !== 'phone'}
      <button class="link" onclick={onnewpost}>
        <Icon name="pen" size={18} /><span class="name">New post</span>
      </button>
    {/if}
    {#if topics.length || hasMoreTopics}
      <div class="head">
        {#if topics.length}<h2>Moving</h2>{/if}
        {#if hasMoreTopics}
          <a
            href={topicsOf(board.swarm)}
            aria-current={finding ? 'page' : undefined}
            onclick={fold}
          >
            All topics
          </a>
        {/if}
      </div>
    {/if}
    {#if topics.length}
      <div class="moving">
        {#each topics as { topic, birds, voices, rest, isWide } (topic.name)}
          <Topic
            {topic}
            href={hrefOf({ type: 'topic', name: topic.name })}
            isLit={isLitInMoving && topic.name === open}
            {birds}
            joined={moving.joinedIn(topic.name)}
            {voices}
            {rest}
            {isWide}
            isSmall={isStrip}
            onclick={fold}
          />
        {/each}
      </div>
    {/if}
    {#if isStrip}
      <button
        class={{ link: true, news: hasNews }}
        aria-label="Following and swarms{hasNews ? ', something new' : ''}"
        aria-expanded="false"
        onclick={() => (isUnfolded = true)}
      >
        <Icon name="more" size={18} />
      </button>
    {:else}
      {#if followed.length}
        <h2>Following</h2>
        {#each followed as source (`${source.type} ${'name' in source ? source.name : ''}`)}
          {#if source.type === 'topic'}
            {@render link(source, source.name, 'hash', newsIn(source))}
          {:else if source.type === 'author'}
            {@render link(source, source.name, null, newsIn(source))}
          {/if}
        {/each}
      {/if}
      <h2>Swarms</h2>
      {#each swarms as { name, news } (name)}
        <a
          class="link"
          aria-current={name === board.swarm && swarms.length > 1 ? 'true' : undefined}
          aria-label={news ? `${name}, ${amount(news)} new` : name}
          href={addressOf(name, { source: { type: 'swarm' }, words: '', item: null })}
          onclick={fold}
        >
          <Icon name="swarm" size={18} />
          <span class="name">{name}</span>
          {#if news}<span class="count">{amount(news)}</span>{/if}
        </a>
      {/each}
    {/if}
  </div>
  {#if invite && width !== 'phone'}<div class="invite">{@render invite()}</div>{/if}
  <div class="me">
    <a
      class="herself"
      href={hrefOf(herself)}
      aria-label={board.me}
      aria-current={isHere(herself) ? 'page' : undefined}
      onclick={fold}
    >
      <Bird name={board.me} size={24} />
      {#if !isStrip}<span class="name">{board.me}</span>{/if}
    </a>
    {#if !isStrip}<Menu me={board.me} {signOut} {onkeys} />{/if}
  </div>
</nav>

<style>
  .side {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 18px 12px 14px;
  }

  .brand {
    flex: none;
    align-self: flex-start;
    margin: 0 10px 22px;
    color: var(--text-1);
  }

  .lists {
    /* As the rows of the list. */
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: auto;
    margin: 0 -4px;
    padding: 0 4px 12px;
    scrollbar-width: none;

    > * {
      flex: none;
    }
  }

  /* The soft edge lies over the last row until one has scrolled to the end. */
  .scrolls {
    padding-bottom: 40px;
    mask: linear-gradient(#000 calc(100% - 40px), transparent);
  }

  .head {
    display: flex;
    justify-content: space-between;
    padding-right: 10px;
  }

  h2,
  .head a {
    margin: 20px 0 5px;
    padding: 0 10px;
    color: var(--text-3);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 16px;
  }

  .head a {
    border-radius: 4px;
    text-decoration: none;

    &:is(:hover, [aria-current]) {
      color: var(--text-1);
    }
  }

  .link {
    border-radius: 8px;
    color: var(--text-2);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      background: var(--hover);
      color: var(--text-1);
    }

    &:active {
      background: var(--press);
    }

    &[aria-current] {
      color: var(--text-1);
    }

    /* The open swarm is where she is, not what she looks at. */
    &[aria-current='page'] {
      background: var(--on);
    }

    &:focus-visible {
      outline-offset: -2px;
    }
  }

  .link {
    display: flex;
    align-items: center;
    gap: 11px;
    height: 32px;
    padding: 0 20px 0 10px;

    > :global(svg:not([viewBox='0 0 40 40'])) {
      color: var(--text-3);
    }

    &[aria-current] > :global(svg) {
      color: var(--text-1);
    }
  }

  .link .name,
  .herself .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .count {
    margin-left: auto;
    color: var(--text-3);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
  }

  .link:is(:hover, [aria-current]) .count {
    color: var(--text-2);
  }

  .link .count.you {
    color: var(--you-text);
    font-weight: 650;
  }

  .invite {
    flex: none;
  }

  .me {
    display: flex;
    flex: none;
    align-items: center;
    gap: 11px;
    padding: 12px 4px 0 8px;
    color: var(--text-1);
    font-weight: 500;
  }

  .herself {
    display: flex;
    align-items: center;
    gap: 11px;
    min-width: 0;
    border-radius: 8px;
    text-decoration: none;
  }

  /* Over the list. The post stays as it is. */
  :global(:is([data-width='middle'], [data-width='narrow'])) .unfolded {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 3;
    width: 252px;
    background: var(--ground);
    box-shadow:
      1px 0 var(--edge-strong),
      18px 0 40px #0006;
  }

  .strip {
    align-items: center;
    padding: 18px 0 14px;

    .brand {
      align-self: center;
      margin: 0 0 18px;
    }

    .find {
      display: grid;
      flex: none;
      place-items: center;
      width: 40px;
      height: 36px;
      margin-bottom: 4px;
      border-radius: 9px;
      background: var(--field);
      box-shadow: var(--lift);
      color: var(--text-3);
    }

    .lists {
      align-items: center;
      overflow: hidden;
      width: 76px;
      margin: 0;
      padding: 0 0 12px;
    }

    h2,
    .head {
      display: none;
    }

    .link {
      position: relative;
      justify-content: center;
      width: 40px;
      height: 36px;
      margin-bottom: 4px;
      padding: 0;

      .name {
        display: none;
      }
    }

    .count {
      position: absolute;
      top: 1px;
      right: -1px;
      min-width: 16px;
      height: 16px;
      border-radius: 8px;
      background: var(--ground);
      font-size: 12px;
      line-height: 16px;
      text-align: center;
    }

    .news::after {
      position: absolute;
      top: 9px;
      right: 5px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--text-2);
      content: '';
    }

    /* Only as many topics as fit whole: the rest wraps into a second column that is not shown. */
    .lists > .moving {
      display: flex;
      flex-flow: column wrap;
      gap: 6px;
      align-content: flex-start;
      overflow: hidden;
      width: 68px;
      min-height: 0;
      margin: 12px 0 6px;
    }

    .me {
      padding: 0;
    }
  }

  :global([data-width='phone']) {
    .side {
      flex: 1;
      padding: 12px 10px 0;
    }

    /* What is found stands below the field. */
    .finding {
      flex: none;

      .lists,
      .me {
        display: none;
      }
    }

    .brand {
      margin: 4px 10px 20px;
    }

    .link {
      height: 44px;
      font-size: 16px;
    }

    .count {
      font-size: 14px;
    }

    h2,
    .head a {
      margin-top: 16px;
      font-size: 13.5px;
    }

    /* Both stand in the bar at the bottom. */
    .lists > .link:nth-child(-n + 2) {
      display: none;
    }

    .me {
      padding: 10px 4px 12px 8px;
      border-top: 1px solid var(--edge);
    }
  }
</style>
