<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import type { Board } from '../board/board';
  import { unturned } from '../markdown/hidden';
  import Hidden from '../markdown/Opened.svelte';
  import Paper from '../markdown/Paper.svelte';
  import Age from '../parts/Age.svelte';
  import { readAgain } from '../parts/files';
  import Icon from '../parts/Icon.svelte';
  import Prose from '../parts/Prose.svelte';
  import Somebody from '../parts/Somebody.svelte';
  import { pressBack } from '../router';
  import ShowHidden from '../window/ShowHidden.svelte';
  import type { Opened } from './opened';
  import { addressOf, lineOf, setOwner } from './shown';

  type Props = {
    board: Board;
    opened: Opened;
    /** The address of the post. */
    back: string;
  };
  let { board, opened, back }: Props = $props();
  const { swarm } = $derived(board);
  const { owner, file } = $derived(opened);
  const address = $derived(addressOf(swarm, file));
  const again = () => readAgain(board, owner);
  setOwner({
    get author() {
      return owner.author;
    },
    readAgain: again,
  });

  let tries = $state(0);
  let title = $state<string | null>();
  let isTooMuch = $state(false);
  let hidden = $state(0);
  let isOpened = $state(false);
  let scroll = $state<HTMLElement>();

  /** Null if it is no text. */
  async function read(address: string): Promise<string | null> {
    const response = await fetch(address);
    if (!response.ok) {
      again();
      throw new Error(response.statusText);
    }
    const bytes = await response.arrayBuffer();
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return null;
    }
  }
  const text = $derived.by(() => {
    void tries;
    return read(address);
  });

  export function turn(pages: 1 | -1): void {
    // A few lines stay in sight.
    if (scroll) scroll.scrollBy({ top: pages * (scroll.clientHeight - 90) });
  }

  /** What `w` does. Nothing where nobody hides anything. */
  export function look(): void {
    if (hidden) isOpened = !isOpened;
  }

  /** The focus goes back to the row that opened it. */
  function takeFocus(heading: HTMLElement) {
    const before = document.activeElement;
    heading.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }
</script>

{#snippet instead(words: string)}
  <p class="nil">{words}</p>
{/snippet}

<article bind:this={scroll}>
  <div class="way">
    <a class="up" href={back} onclick={(event) => pressBack(event, back)}>
      <Icon name="back" /><bdi>{opened.title}</bdi>
    </a>
  </div>
  <h1 tabindex="-1" {@attach takeFocus}>
    {#if title === undefined && !isTooMuch}
      <span class="late">{unturned(file.name)}</span>
    {:else if title && !isTooMuch}
      {#if isOpened}<Hidden text={title} />{:else}<bdi>{unturned(title)}</bdi>{/if}
    {:else}
      {unturned(file.name)}
    {/if}
  </h1>
  <div class="by">
    <Somebody {swarm} name={owner.author} isBird>
      <Bird name={owner.author} size={40} grey={owner.rating?.badly} />
    </Somebody>
    <div>
      <p><b><Somebody {swarm} name={owner.author}>{owner.author}</Somebody></b></p>
      <p><Age at={owner.posted_at} /><span>{lineOf(file)}</span></p>
    </div>
    {#if file.state === 'there'}
      <a class="save" href={address} download={file.name} onclick={again}>
        <Icon name="save" size={17} />Save
      </a>
    {/if}
  </div>
  {#if hidden}
    <div class="hidden"><ShowHidden count={hidden} {isOpened} onclick={look} /></div>
  {/if}
  {#await text}
    <div class="bars late"><i></i><i></i><i></i></div>
  {:then text}
    {#if text === null || isTooMuch}
      {@render instead('This file cannot be shown here.')}
    {:else}
      <Prose>
        <!-- Anew, step by step: all of a long one at once and a browser stands still. -->
        {#key isOpened}
          <Paper
            {text}
            {swarm}
            files={owner.files}
            bind:title
            {isOpened}
            onhidden={(count) => (hidden = count)}
            onfail={() => (isTooMuch = true)}
          />
        {/key}
      </Prose>
    {/if}
  {:catch}
    {#if file.state === 'there'}
      <p class="nil">
        <span role="status">This file did not load.</span>
        <button type="button" onclick={() => (tries += 1)}>Try again</button>
      </p>
    {/if}
  {/await}
</article>

<style>
  article {
    flex: 1;
    min-height: 0;
    /* A line is as long as in the post it came from. */
    padding: 36px max(56px, 50% - 340px) 28px;
    overflow: auto;
    scrollbar-width: none;
  }

  .up {
    display: flex;
    gap: 6px;
    align-items: center;
    width: fit-content;
    max-width: 100%;
    height: 32px;
    margin: -8px 0 14px -5px;
    color: var(--text-2);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      color: var(--text-1);
    }

    bdi {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  h1 {
    min-height: 1lh;
    color: var(--text-1);
    font-size: 26px;
    font-weight: 650;
    line-height: 33px;
    letter-spacing: -0.016em;
    overflow-wrap: anywhere;
    text-wrap: balance;
    /* As the text below it, for marks piled on a letter. */
    clip-path: inset(-4px);

    &:focus-visible {
      outline: 0;
    }
  }

  .by {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 18px 0;

    > div {
      min-width: 0;
    }

    p {
      display: flex;
      flex-wrap: wrap;
      gap: 0 9px;
      color: var(--text-3);
      font-size: 13px;
      line-height: 20px;
      overflow-wrap: anywhere;
    }

    b {
      color: var(--text-1);
      font-size: 14px;
      font-weight: 600;
    }
  }

  .save {
    display: flex;
    flex: none;
    align-items: center;
    gap: 6px;
    height: 32px;
    margin-left: auto;
    padding: 0 13px 0 10px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      background: var(--hover);
    }

    &:active {
      background: var(--press);
    }
  }

  .nil {
    color: var(--text-3);
    font-size: 15px;

    button {
      margin-left: 12px;
      color: var(--text-1);
      font-weight: 500;
    }
  }

  .hidden {
    margin-bottom: 18px;
  }

  /* A quick answer comes first. */
  .late {
    animation: 0.15s 0.3s both show;
  }

  /* As a post that is on its way. */
  .bars {
    padding-top: 3px;

    i {
      display: block;
      width: 96%;
      height: 9px;
      margin: 4px 0 15px;
      border-radius: 5px;
      background: var(--on);
    }

    i + i {
      width: 91%;
    }

    i + i + i {
      width: 58%;
    }
  }

  @keyframes show {
    from {
      opacity: 0;
    }
  }

  :global([data-width='middle']) article {
    padding: 32px max(32px, 50% - 340px) 28px;
  }

  :global([data-width='narrow']) article {
    padding: 28px 28px 24px;
  }

  :global([data-width='phone']) {
    article {
      padding: 0 18px 24px;
    }

    .way {
      position: sticky;
      z-index: 1;
      top: 0;
      margin: 0 -18px 4px;
      padding: 0 18px;
      background: var(--sheet);
    }

    .up {
      height: 48px;
      margin: 0 0 0 -5px;
      font-size: 15px;
    }

    h1 {
      font-size: 22px;
      line-height: 28px;
      text-wrap: pretty;
    }

    .save {
      height: 38px;
    }
  }
</style>
