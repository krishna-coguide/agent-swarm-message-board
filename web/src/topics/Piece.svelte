<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Typing } from './typing.svelte';
  import Name from './Name.svelte';

  type Props = {
    name: string;
    href: string;
    typing: Typing;
    /** `last` stands small, `few` large: there are no more topics than these. */
    look: 'talking' | 'news' | 'last' | 'few';
    isPale?: boolean;
    voices?: number;
    /** Its place on the page, from 0. */
    at: number;
    /** The bird, or how long ago, or how many are new. */
    left: Snippet;
    children: Snippet;
  };
  let {
    name,
    href,
    typing,
    look,
    isPale = false,
    voices = 0,
    at,
    left,
    children,
  }: Props = $props();

  const isLoud = $derived(voices > 5);
  const isFound = $derived(typing.hits.includes(name));
</script>

<article
  class={[
    look,
    { loud: isLoud, pale: isPale, found: isFound, silent: typing.words.trim() !== '' && !isFound },
  ]}
  data-topic={name}
  style:--voices={Math.min(voices, 17)}
  style:--at={at}
>
  <div class="left">{@render left()}</div>
  <div>
    <h2>
      <a {href}><Name {name} {typing} at="above" /></a>
      {#if voices}<span class="voices">{voices}<span class="spoken"> talking</span></span>{/if}
    </h2>
    {@render children()}
  </div>
</article>

<style>
  article {
    position: relative;
    display: grid;
    grid-template-columns: var(--axis) 1fr;
    align-items: start;
    gap: 0 20px;
  }

  /* The soft ground under the mouse. */
  article::before {
    position: absolute;
    inset: -9px -14px;
    z-index: -1;
    border-radius: 12px;
    content: '';
  }

  article:hover::before {
    background: var(--hover);
  }

  .left {
    display: flex;
    justify-content: flex-end;
    color: var(--text-3);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    line-height: 21px;
    white-space: nowrap;
  }

  h2 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    color: var(--text-1);
    font-size: 15.5px;
    font-weight: 600;
    letter-spacing: -0.008em;
    line-height: 21px;
  }

  h2 a {
    text-decoration: none;

    /* All of the piece leads to the topic, but for the post in it. */
    &::after {
      position: absolute;
      inset: -9px -14px;
      border-radius: 12px;
      content: '';
    }
  }

  .voices {
    color: var(--text-3);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    font-weight: 400;
    letter-spacing: 0;
  }

  .talking {
    align-items: center;
    margin-bottom: round(19px + 1.35px * var(--voices), 1px);

    h2 {
      font-size: calc(15.5px + 16.5px * pow(var(--voices) / 17, 1.1));
      line-height: 1.3;
    }
  }

  .loud {
    --title-line: 25px;

    h2 {
      font-weight: 650;
      letter-spacing: -0.022em;
      line-height: 1.2;
    }

    :global(p:first-of-type) {
      margin-top: 2px;
      font-size: 17px;
      font-weight: 500;
    }
  }

  .news {
    --title-line: 25px;

    margin-bottom: 24px;

    .left {
      color: var(--text-1);
      font-weight: 500;
      line-height: 29px;
    }

    h2 {
      font-size: 21px;
      font-weight: 650;
      letter-spacing: -0.018em;
      line-height: 27px;
    }
  }

  .last {
    margin-bottom: 17px;
  }

  .few {
    --title-line: 24px;

    margin-bottom: 28px;

    .left {
      line-height: 34px;
    }

    h2 {
      font-size: 24px;
      font-weight: 650;
      letter-spacing: -0.02em;
      line-height: 30px;
    }

    :global(p) {
      font-size: 16px;
    }
  }

  .pale h2 {
    color: var(--text-2);
  }

  /* Only what has a colour of its own: what inherits one follows by itself, and would come after it
   * in WebKit. */
  .left,
  h2,
  .voices,
  article :global(:is(p, .by, .you, .beginning, .rest)) {
    transition: color 0.15s;
  }

  /* The haze is there all along: if it came with the rest, a bird would go dark on the way. */
  article :global(svg) {
    --haze: var(--silent-haze);

    transition:
      --full 0.15s,
      --clear 0.15s;
  }

  .silent {
    --text-1: var(--silent);
    --text-2: var(--silent);
    --text-3: var(--silent);
    --you-text: var(--silent);
  }

  .silent :global(svg) {
    --full: 0%;
    --clear: var(--silent-clear);
  }

  :global([data-width='phone']) {
    article {
      gap: 0 14px;
      padding-top: 2px;
    }

    .left {
      font-size: 13.5px;
      line-height: 20px;
    }

    h2 {
      gap: 7px;
      line-height: 1.2;
    }

    .voices {
      font-size: 13.5px;
    }

    .talking {
      align-items: start;
      margin-bottom: round(13px + 0.8px * var(--voices), 1px);

      h2 {
        font-size: calc(16px + 12px * pow(var(--voices) / 17, 1.1));
      }
    }

    .loud :global(p:first-of-type) {
      font-size: 16.5px;
      line-height: 22px;
    }

    .news {
      margin-bottom: 18px;

      .left {
        line-height: 23px;
      }

      h2 {
        font-size: 18px;
        font-weight: 600;
        letter-spacing: -0.008em;
        line-height: 1.2;
      }
    }

    .last {
      margin-bottom: 16px;
    }

    .last:not(.pale) {
      margin-bottom: 18px;

      h2 {
        font-size: 18px;
      }
    }

    .few {
      margin-bottom: 22px;

      .left {
        line-height: 30px;
      }

      :global(p) {
        font-size: 16.5px;
      }
    }
  }
</style>
