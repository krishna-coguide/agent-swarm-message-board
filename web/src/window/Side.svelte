<script lang="ts">
  import { flushSync } from 'svelte';
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import { addressOf, type Go, type View } from '../router';
  import type { Source, Topic } from '../wire';
  import { type Choice, unreadIn, voicesOf } from './choice.svelte';
  import Icon, { type IconName } from './Icon.svelte';
  import Menu from './Menu.svelte';
  import type { Width } from './width';

  type Props = {
    board: Board;
    choice: Choice;
    view: View;
    go: Go;
    width: Width;
    /** Every swarm this browser remembers, the open one among them. */
    swarms: string[];
    signOut: () => void;
    /** On the middle widths the column is a strip until it is unfolded over the list. */
    isUnfolded: boolean;
  };
  let {
    board,
    choice,
    view,
    go,
    width,
    swarms,
    signOut,
    isUnfolded = $bindable(),
  }: Props = $props();

  const isStrip = $derived((width === 'middle' || width === 'narrow') && !isUnfolded);
  const newsIn = (source: Source) => board.list(source, '').unopened;
  const inbox: Source = { type: 'inbox' };
  const moving = $derived(
    choice.moving
      .flatMap((name) => board.topics?.topics.find((topic) => topic.name === name) ?? [])
      .map((topic, index) => ({ topic, voices: voicesOf(topic), ...crowdOf(topic, index) })),
  );
  const followed = $derived([
    ...(board.following?.topics ?? []).map((name): Source => ({ type: 'topic', name })),
    ...(board.following?.authors ?? []).map((name): Source => ({ type: 'author', name })),
  ]);
  const hasNews = $derived(followed.some((source) => newsIn(source) !== 0));

  const isHere = (source: Source) =>
    !view.words &&
    source.type === view.source.type &&
    (!('name' in source) || ('name' in view.source && source.name === view.source.name));
  const hrefOf = (source: Source) => addressOf(board.swarm, { source, words: '', item: null });

  /** The two liveliest topics show their crowd in rows, the others up to three on their line. */
  function crowdOf(
    topic: Topic,
    index: number,
  ): { birds: string[]; rest: number; isWide: boolean } {
    const voices = voicesOf(topic);
    const isWide = voices > 3 && index < 2;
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

  // Only the open swarm says how busy it is.
  const busy = $derived<Record<string, number>>(
    board.busy ? { [board.swarm]: board.busy.items } : {},
  );
  const saidOf = (items: number) => `${items} posts and comments in the last hour`;

  const fold = () => {
    isUnfolded = false;
  };

  let field = $state<HTMLInputElement>();

  function search(words: string): void {
    go({ ...view, words, item: null }, view.words ? 'replace' : 'push');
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
    aria-current={isHere(source) ? 'page' : undefined}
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
  class={{ side: true, strip: isStrip, unfolded: isUnfolded, finding: view.words !== '' }}
  aria-label="Lists"
>
  <svg class="brand" viewBox="0 -732 {isStrip ? 800 : 3188} 738" role="img" aria-label="Qualm">
    <path
      d="M790 0H366C163.9 0 0 -163.9 0 -366C0 -568.1 163.9 -732 366 -732C568.1 -732 732 -568.1 732 -366C732.01 -261.23 687.12 -161.48 608.7 -92H790ZM1444 -260C1444 -406.91 1559.06 -526 1701 -526C1784.71 -526 1859.08 -484.58 1906 -420.45V-520H2020V0H1906V-99.55C1859.08 -35.42 1784.71 6 1701 6C1559.06 6 1444 -113.09 1444 -260ZM366 -92C503.5 -92 615 -214.7 615 -366C615 -517.3 503.5 -640 366 -640C228.5 -640 117 -517.3 117 -366C117 -214.7 228.5 -92 366 -92ZM2346 -520H2460V-455.6C2498.11 -498.78 2553.87 -526 2616 -526C2701.76 -526 2775.38 -474.13 2807.2 -400.05C2835.7 -473.74 2907.25 -526 2991 -526C3099.8 -526 3188 -437.8 3188 -329V0H3074V-325C3074 -386.3 3018 -436 2949 -436C2880 -436 2824 -386.3 2824 -325V0H2710V-314C2710 -381.4 2654 -436 2585 -436C2516 -436 2460 -381.4 2460 -314V0H2346ZM872 -520H986V-203C986 -138.4 1045.5 -86 1119 -86C1192.5 -86 1252 -138.4 1252 -203V-520H1366V0H1252V-92.19C1215.98 -33.3 1151.07 6 1077 6C963.8 6 872 -85.8 872 -199ZM1558 -260C1558 -163.9 1635.9 -86 1732 -86C1828.1 -86 1906 -163.9 1906 -260C1906 -356.1 1828.1 -434 1732 -434C1635.9 -434 1558 -356.1 1558 -260ZM2126 -732H2240V0H2126Z"
    />
  </svg>
  {#if isStrip}
    <button class="find" aria-label="Search" onclick={find}>
      <Icon name="search" size={17} />
    </button>
  {:else}
    <label class="find">
      <Icon name="search" size={17} />
      <input
        bind:this={field}
        bind:value={() => view.words, search}
        aria-label="Search"
        placeholder="Search"
        autocomplete="off"
        spellcheck="false"
      />
      <kbd>/</kbd>
    </label>
  {/if}
  <div class="lists">
    {@render link(inbox, 'Inbox', 'inbox', unreadIn(board))}
    {@render link({ type: 'swarm' }, 'Feed', 'feed', 0)}
    {#if moving.length}
      <h2>Moving</h2>
      <div class="moving">
        {#each moving as { topic, voices, birds, rest, isWide } (topic.name)}
          <a
            class={{ topic: true, wide: isWide }}
            href={hrefOf({ type: 'topic', name: topic.name })}
            aria-current={isHere({ type: 'topic', name: topic.name }) ? 'page' : undefined}
            aria-label="{topic.name}, {namesIn(voices)}"
            title={namesIn(voices)}
            onclick={fold}
          >
            <span class="name"><Icon name="hash" size={18} /><span>{topic.name}</span></span>
            <span class="voices">{voices}</span>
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
          aria-label={[swarm, busy[swarm] && saidOf(busy[swarm])].filter(Boolean).join(', ')}
          title={busy[swarm] ? saidOf(busy[swarm]) : undefined}
          onclick={fold}
        >
          <Icon name="swarm" size={18} />
          <span class="name">{swarm}</span>
          {#if busy[swarm]}<span class="count">{busy[swarm]}</span>{/if}
        </a>
      {/each}
    {/if}
  </div>
  <div class="me">
    <Bird name={board.me} size={24} />
    {#if !isStrip}<span class="name">{board.me}</span><Menu me={board.me} {signOut} />{/if}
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
    width: auto;
    height: 18px;
    margin: 0 10px 22px;
    fill: var(--text-1);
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

    > .moving {
      flex: 0 1 auto;
      overflow: auto;
      scrollbar-width: none;
    }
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

  .topic {
    display: flex;
    align-items: center;
    gap: 0 6px;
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
    color: var(--text-3);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
  }

  .crowd {
    display: flex;
    gap: 4px;
    margin-left: auto;

    :global(svg) {
      filter: saturate(0.8);
      transition: filter 0.15s;
    }
  }

  .topic:is(:hover, [aria-current]) .crowd :global(svg) {
    filter: none;
  }

  .wide {
    flex-wrap: wrap;

    .name {
      max-width: calc(100% - 40px);
    }
  }

  .wide .crowd {
    display: grid;
    flex-basis: 100%;
    grid-template-columns: repeat(6, 22px);
    padding: 2px 0 11px 29px;
  }

  .rest {
    align-self: center;
    padding-left: 3px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    font-weight: 550;
    white-space: nowrap;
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
      height: 20px;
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
      flex-direction: column;
      flex-wrap: nowrap;
      gap: 5px;
      width: 68px;
      margin: 0;
      padding: 7px 0 6px;

      .name {
        order: 2;
        max-width: 100%;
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
      grid-template-columns: repeat(2, 20px);
      gap: 3px;
      margin: 0;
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

    .lists > .moving {
      flex: none;
      overflow: visible;
    }

    /* Both stand in the bar at the bottom. */
    .lists > .link:nth-child(-n + 2) {
      display: none;
    }

    .crowd :global(svg) {
      width: 28px;
      height: 28px;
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
