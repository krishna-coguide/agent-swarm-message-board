<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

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
  ] as const;
</script>

<script lang="ts">
  import { type Snippet, tick, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import type { View } from '../router';
  import type { Renewing } from '../door/renewal';
  import type { SigningOut } from '../signOut';
  import type * as Wire from '../wire';
  import type { Jump } from '../jump/search.svelte';
  import Icon, { type IconName } from '../parts/Icon.svelte';
  import Word from '../parts/Word.svelte';
  import Find, { type Finding } from './Find.svelte';
  import Both from './Both.svelte';
  import { type Followed, followedIn, hasEnded, isTwice, keyOf, signOf } from './followed';
  import { FOLLOWING, leadsFromAll, leadsIn, leadTo } from './leads';
  import Menu from './Menu.svelte';
  import type { Moving } from './moving.svelte';
  import Topic from './Topic.svelte';
  import type { Swarm } from './swarm';
  import { Seen } from './seen';
  import SwarmName from './SwarmName.svelte';
  import { type PlacedTopic, voicesOf } from './voices';
  import type { Width } from './width';

  type Props = {
    /** Whose topics and people stand here. */
    boards: readonly Board[];
    /** Of the swarm she is in, or was in last. */
    at: Board;
    /** She looks at all swarms together, and is in none of them. */
    isCommon: boolean;
    /** In the Inbox. */
    news: number | 'many';
    moving: Moving;
    /** In the swarm she is in. Null where no row is lit. */
    view: View | null;
    /** Whose page is open among all swarms, once its board is there. */
    person: Followed | null;
    search: (words: string) => void;
    /** On the middle widths one searches elsewhere. */
    onask?: () => void;
    /** On the phone, while the field is empty: it goes, and the list has its head again. */
    onleave?: () => void;
    width: Width;
    /** Every swarm this browser remembers, the open one among them. */
    swarms: Swarm[];
    signOut: SigningOut;
    renewing: Renewing | null;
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
    jump?: Jump;
  };
  let {
    boards,
    at,
    isCommon,
    news,
    moving,
    view,
    person,
    search,
    onask,
    onleave,
    width,
    swarms,
    signOut,
    renewing,
    onkeys,
    isUnfolded = $bindable(),
    onnewpost,
    invite,
    finding,
    jump,
  }: Props = $props();

  const isStrip = $derived((width === 'middle' || width === 'narrow') && !isUnfolded && !invite);
  /** What she is looking at has no number, but what is addressed to her has one until it is read. */
  const newsIn = (board: Board, source: Wire.Source) =>
    isHere(board, source) ? 0 : board.list(source, '').news;
  const openFeed = $derived.by((): Followed | null => {
    if (view?.source.type !== 'subscription' || view.words) return null;
    return { board: at, source: { type: 'subscription', name: view.source.name } };
  });
  const followed = $derived(followedIn(boards, openFeed));
  /** Among these a name can stand twice. */
  const named = $derived(person ? [...followed, person] : followed);
  const seen = new Seen();
  const newsOf = (one: Followed) => (seen.mayAsk(one) ? newsIn(one.board, one.source) : 0);
  const isSeveral = $derived(swarms.length > 1);
  const leads = $derived(isCommon ? leadsFromAll(at.swarm) : leadsIn(at.swarm, isSeveral));
  /** Then the feed is that of all, and the one of the swarm she is in stands in the row of that. */
  const isInOne = $derived(isSeveral && !isCommon);

  let lists = $state<HTMLElement>();
  let height = $state(0);
  /** By itself, or each new number and word would count as a change below. */
  const swarmCount = $derived(swarms.length);
  /** The same way: each answer brings new ones, mostly with the same names. */
  const rows = $derived(named.map(keyOf).join(' '));
  // Begins anew with each change of what must fit, as a new object even if it was at 0 already. The
  // browser paints only the step that fits. What has given way for a word comes back only then too, or
  // a line that breaks for seconds would take topics away and bring them back.
  let fit = $derived.by(() => {
    void [height, moving.topics, rows, swarmCount, onnewpost];
    return { step: 0 };
  });
  $effect(() => {
    void settled;
    const { step } = fit;
    if (isStrip || width === 'phone' || !lists || step === STEPS.length) return;
    let isPast = false;
    // A swarm goes onto a line of its own only once its row is drawn.
    void tick().then(() => {
      if (!isPast && lists && lists.scrollHeight > lists.clientHeight) fit = { step: step + 1 };
    });
    return () => (isPast = true);
  });
  const topics = $derived.by(() => {
    const [most, crowds] = STEPS[fit.step] ?? [3, 0];
    return moving.topics.slice(0, most).map((placed, index) => ({
      ...placed,
      ...crowdOf(placed, index < crowds),
    }));
  });

  /** What she is looking at. */
  const here = $derived.by((): { board: Board; source: Wire.Source } | null => {
    if (!view || view.words) return null;
    // Among all swarms `at` is the one she was in last, and not that of the page.
    if (isCommon && view.source.type === 'author') return person;
    return { board: at, source: view.source };
  });
  const open = $derived(here?.source.type === 'topic' ? here.source.name : null);
  const isFollowingKnown = $derived(at.following !== null);
  const isFollowed = (name: string) => at.following?.topics.includes(name) ?? false;
  // A topic that is followed and moves has two rows. The one she came by stays lit, also when she
  // follows it now.
  const cameFollowed = $derived.by(() => {
    void isFollowingKnown;
    const name = open;
    return name !== null && untrack(() => isFollowed(name));
  });
  // `cameFollowed` is read first and by every row, or it would not notice that she was elsewhere.
  const isLitInMoving = $derived(
    !(cameFollowed && open && isFollowed(open)) &&
      topics.some(({ board, topic }) => board === at && topic.name === open),
  );
  const isLit = (board: Board, source: Wire.Source) =>
    !(isLitInMoving && source.type === 'topic') &&
    !(isInOne && source.type === 'swarm') &&
    !(source.type === 'subscription' && hasEnded({ board, source })) &&
    isHere(board, source);
  const isNewPost = $derived(view === null && !finding);
  /** The swarm she is in is white, and lit while she looks at its feed. Beside a new post no row is. */
  const markOf = (name: string) => {
    if (!isInOne || isNewPost || name !== at.swarm) return undefined;
    return isHere(at, { type: 'swarm' }) ? 'page' : 'true';
  };

  const hasMoreTopics = $derived(
    boards.some((board) => {
      const shown = topics.filter((placed) => placed.board === board);
      return (moving.answerOf(board)?.total ?? 0) > shown.length;
    }),
  );
  /** Its swarm, if its name alone would not say which one it is. All that move count, and not only those
   * that have room now, or it would come and go with the height of the window. */
  const swarmOf = (one: Followed) => (isTwice(one, named, moving.topics) ? one.board.swarm : null);
  /** Nobody hears of that swarm now. What stands here of it is from before. */
  const isUnheard = (swarm: string) => swarms.some(({ name, word }) => word && name === swarm);
  let before: readonly Swarm[] = [];
  /** As the rows have made room for their words. Under her hand none changes its height. */
  const settled = $derived.by(() => {
    // Read in any case: the focus can have gone without a word.
    const now = swarms;
    if (!isInUse()) before = now;
    return before;
  });
  const unheard = $derived(
    swarms.flatMap(({ name, word }) => (word ? `, ${name}: ${word}` : [])).join(''),
  );
  const hasNews = $derived(
    followed.some(({ board, source }) => newsIn(board, source) !== 0) ||
      swarms.some(({ news }) => news !== 0),
  );

  const isHere = (board: Board, source: Wire.Source) =>
    here !== null &&
    board === here.board &&
    source.type === here.source.type &&
    (!('name' in source) || ('name' in here.source && source.name === here.source.name));

  type Crowd = {
    birds: string[];
    voices: number;
    /** How many more than the birds spoke. */
    rest: number;
    isWide: boolean;
  };

  /** The liveliest topics show their crowd in rows, the others up to three on their line. */
  function crowdOf({ board, topic }: PlacedTopic, hasRows: boolean): Crowd {
    const voices = voicesOf(topic);
    const isWide = voices > 3 && hasRows;
    let shown = Math.min(voices, 3);
    if (isStrip) shown = voices > 12 ? 6 : Math.min(voices, 4);
    else if (isWide) shown = voices > 12 ? 11 : voices > 6 && voices < 12 ? 5 : voices;
    const birds = topic.recent_authors.slice(0, shown);
    const rest = isWide && !isStrip ? voices - birds.length : 0;
    const known = topic.recent_authors.slice(0, voices);
    return moving
      .joinedIn(board, topic.name)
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
    const places = isStrip ? 2 : isWide ? 6 : 3;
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
  const herself = $derived({ type: 'author', name: at.me } as const);

  const searched = $derived(view?.words ?? '');

  let nav = $state<HTMLElement>();
  let isPointedAt = $state(false);
  let hasKeyboard = $state(false);

  export function isInUse(): boolean {
    // Firefox and WebKit don't tell when what has the focus goes from the page.
    return (
      isUnfolded || isPointedAt || (hasKeyboard && Boolean(nav?.contains(document.activeElement)))
    );
  }

  /** A pressed link keeps the focus too, long after the pointer has left. */
  function hearFocus({ target }: FocusEvent) {
    hasKeyboard = target instanceof Element && target.matches(':focus-visible');
  }

  export function find(): void {
    field?.focus();
  }
</script>

{#snippet link(
  board: Board,
  source: Wire.Source,
  name: string,
  icon: IconName | null,
  count: number | 'many',
  href: string,
  isQuiet = false,
  swarm: string | null = null,
  watch: Attachment | false = false,
  isEnded = false,
)}
  {const full = $derived(swarm ? `${name} in ${swarm}` : name)}
  <a
    class={{ link: true, quiet: isQuiet, tall: swarm, ended: isEnded }}
    {href}
    aria-current={isLit(board, source) ? 'page' : undefined}
    onclick={fold}
    aria-label={isEnded ? `${full}, ended` : count ? `${full}, ${amount(count)} new` : full}
    {@attach watch}
  >
    {#if icon}<Icon name={icon} size={18} />{:else}<Bird {name} size={18} isMuted={isQuiet} />{/if}
    {#if swarm}<Both {name} {swarm} />{:else}<span class="name">{name}</span>{/if}
    {#if count}
      <span class={{ count: true, you: source.type === 'inbox' }}>{amount(count)}</span>
    {/if}
  </a>
{/snippet}

<nav
  bind:this={nav}
  class={{ side: true, strip: isStrip, unfolded: isUnfolded, finding: searched !== '' }}
  aria-label="Lists"
  onpointerenter={() => (isPointedAt = true)}
  onpointerleave={() => (isPointedAt = false)}
  onfocusin={hearFocus}
  onfocusout={() => (hasKeyboard = false)}
>
  <div class="brand"><Word height={isStrip ? 20 : 18} isShort={isStrip} /></div>
  {#if isStrip}
    <button class="find" data-key="/" aria-label="Search" onclick={onask}>
      <Icon name="search" size={17} />
    </button>
  {:else}
    <Find
      bind:this={field}
      words={own?.words ?? searched}
      hear={own?.hear ?? search}
      press={own?.press}
      onfocus={onask}
      {onleave}
      below={own?.below}
      {jump}
      isPhone={width === 'phone'}
    />
  {/if}
  <div
    class={{ lists: true, scrolls: fit.step === STEPS.length }}
    bind:this={lists}
    bind:clientHeight={height}
  >
    {@render link(at, { type: 'inbox' }, 'Inbox', 'inbox', news, leads.inbox)}
    {@render link(at, { type: 'swarm' }, 'Feed', 'feed', 0, leads.feed)}
    {#if onnewpost}
      <button class="link" onclick={onnewpost}>
        <Icon name="pen" size={18} /><span class="name">New post</span>
      </button>
    {/if}
    {#if topics.length || hasMoreTopics}
      <div class="head">
        {#if topics.length}<h2>Moving</h2>{/if}
        {#if hasMoreTopics}
          <a href={leads.topics} aria-current={finding ? 'page' : undefined} onclick={fold}>
            All topics
          </a>
        {/if}
      </div>
    {/if}
    {#if topics.length}
      <div class="moving">
        {#each topics as { board, topic, birds, voices, rest, isWide } (`${board.swarm} ${topic.name}`)}
          <Topic
            {topic}
            swarm={swarmOf({ board, source: { type: 'topic', name: topic.name } })}
            href={leadTo(board.swarm, { type: 'topic', name: topic.name })}
            isLit={isLitInMoving && board === at && topic.name === open}
            {birds}
            joined={moving.joinedIn(board, topic.name)}
            {voices}
            {rest}
            {isWide}
            isSmall={isStrip}
            isQuiet={isUnheard(board.swarm)}
            onclick={fold}
          />
        {/each}
      </div>
    {/if}
    {#if isStrip}
      <button
        class={{ link: true, news: hasNews }}
        aria-label="Following and swarms{hasNews ? ', something new' : ''}{unheard}"
        aria-expanded="false"
        onclick={() => (isUnfolded = true)}
      >
        <Icon name="more" size={18} />
      </button>
    {:else}
      {#if followed.length}
        <h2>
          <a
            href={leads.following}
            aria-current={isHere(at, FOLLOWING) ? 'page' : undefined}
            onclick={fold}
          >
            Following<Icon name="next" size={12} />
          </a>
        </h2>
        {#each followed as one (keyOf(one))}
          {const { board, source } = $derived(one)}
          {const href = $derived(leadTo(board.swarm, source))}
          {const isQuiet = $derived(isUnheard(board.swarm))}
          {@render link(
            board,
            source,
            source.name,
            signOf(one),
            newsOf(one),
            href,
            isQuiet,
            swarmOf(one),
            seen.watch(one),
            hasEnded(one),
          )}
        {/each}
      {/if}
      {#if swarms.length > 0}<h2>Swarms</h2>{/if}
      {#each swarms as { name, news, word } (name)}
        {const stood = $derived(settled.find((swarm) => swarm.name === name)?.word)}
        <a
          class={{ link: true, quiet: word, tall: true }}
          aria-current={markOf(name)}
          aria-label={word ? `${name}, ${word}` : news ? `${name}, ${amount(news)} new` : name}
          href={leadTo(name, { type: 'swarm' })}
          onclick={fold}
        >
          <Icon name="swarm" size={18} />
          <SwarmName {name} {news} {word} {stood} {isSeveral} />
        </a>
      {/each}
    {/if}
  </div>
  {#if invite}<div class="invite">{@render invite()}</div>{/if}
  <div class="me">
    <a
      class="herself"
      href={leadTo(at.swarm, herself)}
      aria-label={at.me}
      aria-current={isHere(at, herself) ? 'page' : undefined}
      onclick={fold}
    >
      <Bird name={at.me} size={24} grey={at.isBadlyRated} />
      {#if !isStrip}<span class="name">{at.me}</span>{/if}
    </a>
    {#if !isStrip}<Menu me={at.me} {signOut} {renewing} {onkeys} />{/if}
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

  h2 a {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    color: inherit;
  }

  .head a,
  h2 a {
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
    transition: opacity 0.2s;

    > :global(svg:not([viewBox='0 0 40 40'])) {
      color: var(--text-3);
    }

    &[aria-current] > :global(svg) {
      color: var(--text-1);
    }
  }

  /* The ground shows through a bird, and it keeps its colour: grey is whoever is badly rated. */
  .quiet:not(:hover, [aria-current]) {
    --clear: 55%;
    --haze: var(--ground);

    color: var(--text-3);
  }

  /* It can still be brought back, and she can read which one it was. */
  .link.ended {
    background: none;
    opacity: 0.4;
  }

  @media (prefers-reduced-motion: reduce) {
    .link {
      transition: none;
    }
  }

  .link .name,
  .herself .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* It can have two lines. */
  .link.tall {
    align-items: flex-start;
    height: auto;
    min-height: 32px;
    padding-block: 6px;

    > :global(svg) {
      margin-top: 1px;
    }
  }

  .count {
    flex: none;
    margin-left: auto;
    color: var(--text-3);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
  }

  .link:is(:hover, [aria-current]) {
    --said: var(--text-2);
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
      flex: 0 1 auto;
      flex-flow: column wrap;
      gap: 6px;
      align-content: flex-start;
      overflow: hidden;
      width: 72px;
      min-height: 0;
      margin: 12px 0 6px;
    }

    .me {
      padding: 0;
    }
  }

  /* On the phone only the field stands here, above what is found. */
  :global([data-width='phone']) {
    .side {
      flex: none;
      padding: 12px 10px 0;
    }

    .lists,
    .me {
      display: none;
    }

    .brand {
      margin: 4px 10px 20px;
    }
  }
</style>
