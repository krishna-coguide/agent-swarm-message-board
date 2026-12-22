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
  import { addressOf, type Go, type View } from '../router';
  import type { Source, Topic } from '../wire';
  import Icon, { type IconName } from '../parts/Icon.svelte';
  import Word from '../parts/Word.svelte';
  import Menu from './Menu.svelte';
  import type { Moving } from './moving.svelte';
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
    swarms: string[];
    signOut: () => Promise<boolean>;
    /** On the middle widths the column is a strip until it is unfolded over the list. */
    isUnfolded: boolean;
    /** The row "New post". Only beside the first morning, which has no list to carry the button. */
    onnewpost?: () => void;
    /** "Let others in", above the reader's own name. Beside it the column is never a strip. */
    invite?: Snippet;
  };
  let {
    board,
    moving,
    view,
    go,
    width,
    swarms,
    signOut,
    isUnfolded = $bindable(),
    onnewpost,
    invite,
  }: Props = $props();

  const isStrip = $derived((width === 'middle' || width === 'narrow') && !isUnfolded && !invite);
  const newsIn = (source: Source) => board.list(source, '').news;
  const inbox: Source = { type: 'inbox' };
  const followed = $derived([
    ...(board.following?.topics ?? []).map((name): Source => ({ type: 'topic', name })),
    ...(board.following?.authors ?? []).map((name): Source => ({ type: 'author', name })),
  ]);

  let lists = $state<HTMLElement>();
  let height = $state(0);
  // Begins anew with each change of what must fit, as a new object even if it was at 0 already. The
  // browser paints only the step that fits.
  let fit = $derived.by(() => {
    void [height, moving.topics, followed, swarms, onnewpost];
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
      voices: voicesOf(topic),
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
  const isLit = (source: Source) => !(isLitInMoving && source.type === 'topic') && isHere(source);

  const hasNews = $derived(followed.some((source) => newsIn(source) !== 0));

  const isHere = (source: Source) =>
    view !== null &&
    !view.words &&
    source.type === view.source.type &&
    (!('name' in source) || ('name' in view.source && source.name === view.source.name));
  const hrefOf = (source: Source) => addressOf(board.swarm, { source, words: '', item: null });

  /** The liveliest topics show their crowd in rows, the others up to three on their line. */
  function crowdOf(
    topic: Topic,
    hasRows: boolean,
  ): { birds: string[]; rest: number; isWide: boolean } {
    const voices = voicesOf(topic);
    const isWide = voices > 3 && hasRows;
    let shown = Math.min(voices, 3);
    if (isStrip) shown = voices > 12 ? 6 : Math.min(voices, 4);
    else if (isWide && width === 'phone') shown = voices > 18 ? 17 : voices;
    else if (isWide) shown = voices > 12 ? 11 : voices > 6 && voices < 12 ? 5 : voices;
    const birds = topic.recent_authors.slice(0, shown);
    return { birds, rest: isWide && !isStrip ? voices - birds.length : 0, isWide };
  }

  const amount = (count: number | 'many') => (count === 'many' ? '50+' : count);
  const namesIn = (voices: number) =>
    `${voices} ${voices === 1 ? 'name' : 'names'} in the last hour`;
  const lastIn = (topic: Topic) =>
    topic.recent_authors.slice(0, Math.min(voicesOf(topic), 3)).join(', ');

  const fold = () => {
    isUnfolded = false;
  };

  let field = $state<HTMLInputElement>();

  const searched = $derived(view?.words ?? '');

  /** Always in the whole swarm, also beside one topic. */
  function search(words: string): void {
    go({ source: { type: 'swarm' }, words, item: null }, searched ? 'replace' : 'push');
  }

  /** Also what the key `/` does. */
  export function find(): void {
    if (isStrip) isUnfolded = true;
    // The field is only there once the column is unfolded, and the next letter belongs into it.
    flushSync();
    field?.focus();
  }
</script>

{#snippet link(source: Source, name: string, icon: IconName | null, count: number | 'many')}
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
>
  <div class="brand"><Word height={isStrip ? 20 : 18} isShort={isStrip} /></div>
  {#if isStrip}
    <button class="find" aria-label="Search" onclick={find}>
      <Icon name="search" size={17} />
    </button>
  {:else}
    <label class="find">
      <Icon name="search" size={17} />
      <input
        bind:this={field}
        bind:value={() => searched, search}
        aria-label="Search"
        placeholder="Search"
        autocomplete="off"
        spellcheck="false"
      />
      <kbd>/</kbd>
    </label>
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
    {#if topics.length}
      <h2>Moving</h2>
      <div class="moving">
        {#each topics as { topic, voices, birds, rest, isWide } (topic.name)}
          <a
            class={{ topic: true, wide: isWide }}
            href={hrefOf({ type: 'topic', name: topic.name })}
            aria-current={isLitInMoving && topic.name === open ? 'page' : undefined}
            aria-label="{topic.name}, {namesIn(voices)}, last {lastIn(topic)}"
            title={namesIn(voices)}
            onclick={fold}
          >
            <span class="line">
              <span class="name"><Icon name="hash" size={18} /><span>{topic.name}</span></span>
              <span class="voices">{voices}</span>
            </span>
            <span class={{ crowd: true, single: birds.length === 1 }}>
              {#each birds as name (name)}<Bird {name} size={isStrip ? 20 : 22} />{/each}
              {#if rest}<span class="rest">+{rest}</span>{/if}
            </span>
          </a>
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
      {#each swarms as swarm (swarm)}
        <a
          class="link"
          href={addressOf(swarm, { source: { type: 'swarm' }, words: '', item: null })}
          onclick={fold}
        >
          <Icon name="swarm" size={18} />
          <span class="name">{swarm}</span>
        </a>
      {/each}
    {/if}
  </div>
  {#if invite && width !== 'phone'}<div class="invite">{@render invite()}</div>{/if}
  <div class="me">
    <Bird name={board.me} size={24} />
    {#if !isStrip}<span class="name">{board.me}</span><Menu
        swarm={board.swarm}
        me={board.me}
        {signOut}
      />{/if}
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

  .find {
    display: flex;
    flex: none;
    align-items: center;
    gap: 11px;
    height: 34px;
    margin-bottom: 12px;
    padding: 0 20px 0 10px;
    border-radius: 9px;
    background: var(--field);
    box-shadow: var(--lift);
    color: var(--text-3);
    cursor: text;
  }

  .find:focus-within {
    box-shadow: inset 0 0 0 1px var(--text-3);
  }

  input {
    flex: 1;
    min-width: 0;
    outline: 0;
    color: var(--text-1);
  }

  input::placeholder {
    color: var(--text-3);
    opacity: 1;
  }

  kbd {
    font: inherit;
    font-size: 12px;
    font-weight: 500;
  }

  .find:focus-within kbd {
    opacity: 0;
  }

  .lists {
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

  h2 {
    margin: 20px 0 5px;
    padding: 0 10px;
    color: var(--text-3);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 16px;
  }

  .link,
  .topic {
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
      background: var(--on);
      color: var(--text-1);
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
  .me .name {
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

  .link:is(:hover, [aria-current]) .count,
  .topic:is(:hover, [aria-current]) .voices {
    color: var(--text-2);
  }

  .link .count.you {
    color: var(--you-text);
    font-weight: 650;
  }

  .line {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .topic {
    --face: 22px;

    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 1px;
    padding: 0 20px 0 10px;

    .name {
      display: flex;
      align-items: center;
      gap: 11px;
      min-width: 0;
      height: 30px;
      white-space: nowrap;

      > span {
        overflow: hidden;
        text-overflow: ellipsis;
      }

      :global(svg) {
        color: var(--text-3);
      }
    }
  }

  .voices {
    flex: none;
    color: var(--text-3);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
  }

  /* A long name takes the room of the faces first, down to one: those that find none wrap into a
    second line, which is not shown. Only then does the name end in dots. */
  .crowd {
    display: flex;
    flex: 1 1 var(--face);
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 4px;
    overflow: hidden;
    min-width: var(--face);
    height: var(--face);

    :global(svg) {
      filter: saturate(0.8);
      transition: filter 0.15s;
    }
  }

  .topic:is(:hover, [aria-current]) .crowd :global(svg) {
    filter: none;
  }

  .wide {
    display: block;

    /* The number stops where the crowd below it stops. */
    .line {
      padding-right: 17px;
    }

    .crowd {
      display: grid;
      grid-template-columns: repeat(6, 22px);
      justify-content: start;
      overflow: visible;
      height: auto;
      padding: 2px 0 11px 29px;
    }
  }

  .rest {
    align-self: center;
    padding-left: 3px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;
    white-space: nowrap;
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
      justify-content: center;
      width: 40px;
      height: 36px;
      margin-bottom: 4px;
      padding: 0;
      cursor: pointer;
    }

    .lists {
      align-items: center;
      overflow: hidden;
      width: 76px;
      margin: 0;
      padding: 0 0 12px;
    }

    h2 {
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

    .topic {
      display: flex;
      flex-direction: column;
      gap: 5px;
      width: 68px;
      margin: 0;
      padding: 7px 0 6px;

      .line {
        order: 2;
        max-width: 100%;
        padding: 0;
      }

      .name {
        height: auto;
        font-size: 11.5px;
        line-height: 14px;

        :global(svg) {
          display: none;
        }
      }
    }

    .voices {
      display: none;
    }

    .crowd {
      display: grid;
      flex: none;
      grid-template-columns: repeat(2, 20px);
      gap: 3px;
      min-width: 0;
      height: auto;
      padding: 0;
    }

    .crowd.single {
      grid-template-columns: 20px;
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

    .find {
      height: 44px;
      font-size: 16px;
    }

    kbd {
      display: none;
    }

    .link {
      height: 44px;
      font-size: 16px;
    }

    .topic {
      --face: 28px;

      font-size: 16px;

      .name {
        height: 42px;
      }
    }

    .count,
    .voices {
      font-size: 14px;
    }

    h2 {
      margin-top: 16px;
      font-size: 13.5px;
    }

    /* Both stand in the bar at the bottom. */
    .lists > .link:nth-child(-n + 2) {
      display: none;
    }

    .crowd :global(svg) {
      width: 28px;
      height: 28px;
    }

    .wide .line {
      padding-right: 0;
    }

    .wide .crowd {
      grid-template-columns: repeat(9, 28px);
      gap: 5px;
      padding-bottom: 14px;
    }

    .rest {
      font-size: 13px;
    }

    .me {
      padding: 10px 4px 12px 8px;
      border-top: 1px solid var(--edge);
    }
  }
</style>
