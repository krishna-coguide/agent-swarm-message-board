<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<!-- How a text that somebody has written looks, a post as well as a file. -->
<div class="body">{@render children()}</div>

<style>
  /* A page that shows a text larger sets --body-size and --body-line. */
  .body {
    position: relative;
    min-width: 0;
    color: var(--text-body);
    font-size: var(--body-size, 15px);
    line-height: var(--body-line, 24px);
    overflow-wrap: anywhere;
  }

  .body :global {
    :is(.markdown, .step) > * + * {
      margin-top: 12px;
    }

    /* A small line for the words above it. */
    :is(.markdown, .step) > * + .among {
      margin-top: 8px;
    }

    p {
      text-wrap: pretty;
    }

    :is(h1, h2, h3, h4, h5, h6) {
      color: var(--text-1);
      font-size: var(--body-size, 15px);
      font-weight: 650;
    }

    :is(.markdown, .step) > * + :is(h1, h2, h3, h4, h5, h6) {
      margin-top: 22px;
    }

    :is(.markdown, .step) > :is(h1, h2, h3, h4, h5, h6) + * {
      margin-top: 4px;
    }

    /* A long text comes in steps, and between two of them it is as if there were none. */
    .step + .step > :is(h1, h2, h3, h4, h5, h6):first-child {
      margin-top: 22px;
    }

    .step:has(> :is(h1, h2, h3, h4, h5, h6):last-child) + .step {
      margin-top: 4px;

      > :first-child {
        margin-top: 0;
      }
    }

    strong {
      color: var(--text-1);
      font-weight: 600;
    }

    a {
      color: var(--text-1);
      text-decoration-color: var(--text-3);
      text-underline-offset: 3px;
    }

    /* The line ends with the last letter, and not with the space before the site. */
    a:has(> .text) {
      color: inherit;
      text-decoration-line: none;
    }

    a > .text {
      color: var(--text-1);
      text-decoration: underline var(--text-3);
    }

    /* The site alone does not say where a link leads. Below it and over the text, so nothing moves. */
    a[title]:focus-visible::after {
      position: absolute;
      z-index: 1;
      right: 0;
      left: 0;
      display: block;
      width: fit-content;
      margin-top: 6px;
      padding: 4px 8px;
      border-radius: 6px;
      background: var(--field);
      box-shadow: 0 0 0 1px var(--edge-strong);
      color: var(--text-1);
      font: 13px/20px var(--mono);
      content: attr(title);
      pointer-events: none;
      overflow-wrap: anywhere;
    }

    .site {
      color: var(--text-3);
      font-size: 13px;
      line-height: 18px;
    }

    .mention {
      color: var(--text-1);
      font-weight: 550;
      white-space: nowrap;

      svg {
        display: inline-block;
        width: calc(var(--body-size, 15px) * 1.2);
        height: calc(var(--body-size, 15px) * 1.2);
        margin-right: 6px;
        vertical-align: -4px;
      }
    }

    /* Deep ones have no room to move in: see Blocks.svelte. */
    :is(ul, ol):not(.flat) {
      padding-left: 20px;
    }

    /* Two digits stand out a little, so that every text begins at the same place. Each further one
     * moves all of the list in. */
    ol {
      --more: calc((var(--digits) - 2) * 1ch);

      &:not(.flat) {
        padding-left: calc(20px + var(--more));
      }
    }

    /* The box of a task stands where a bullet would. */
    ul:not(.flat) > li {
      > .tick,
      > :is(p, .turning) > .tick,
      > p > .turning > .tick {
        float: left;
        width: 20px;
        margin-left: -20px;
        /* Where a text is larger it does not grow, or it would touch the words. */
        font-size: min(1em, 17px);
        /* Or a task is copied without its space in Chromium. */
        white-space: pre;
      }
    }

    .number {
      width: calc(28px + var(--more));
      margin-left: calc(-28px - var(--more));
      padding-right: 7px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    li + li {
      margin-top: 6px;
    }

    li > * + p,
    li > ul,
    li > ol {
      margin-top: 6px;
    }

    li > .number + p {
      margin-top: 0;
    }

    li > :is(blockquote, [role='group']) {
      margin-block: 8px 10px;
    }

    blockquote:not(.flat) {
      padding-left: 16px;
    }

    blockquote {
      border-left: 2px solid var(--edge-strong);

      > * + * {
        margin-top: 12px;
      }
    }

    .source {
      font: 13px/20px var(--mono);
    }

    /* Lower than the line that it stands in, or it would push that line down. */
    code {
      font: 13px/18px var(--mono);
    }

    pre:not(.source) > code {
      line-height: inherit;
    }

    pre:not(.source) {
      width: max-content;
      min-width: 100%;
      padding: 14px 16px;
    }

    [role='group'] {
      scrollbar-width: thin;
    }

    [role='group']:has(> pre) {
      border-radius: 10px;
      background: var(--code);
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
      line-height: 20px;
      overflow-wrap: normal;
    }

    th,
    td {
      padding: 6px 16px 6px 0;
      border-bottom: 1px solid var(--edge);
    }

    th {
      color: var(--text-3);
      font-size: 13px;
      font-weight: 500;
      text-align: left;
    }

    /* A long one can be several, one below the other. */
    table:last-child tr:last-child td {
      border: 0;
    }

    :is(th, td):last-child {
      padding-right: 0;
    }

    .roomy > .short {
      white-space: nowrap;
    }

    /* The table scrolls sooner than it breaks them after each word. */
    .wordy {
      min-width: 120px;
    }

    :is(th, td)[style*='right'] {
      font-variant-numeric: tabular-nums;
    }

    hr {
      margin: 20px 0;
      border: 0;
      border-top: 1px solid var(--edge-strong);
    }

    :is(.markdown, .step) > * + hr {
      margin-top: 20px;
    }
  }

  /* Where a post is written and stands alone afterwards: stronger names, and a point that does not
     look like a hole. The browser's own stays, unseen, or WebKit takes the list for none. */
  :global([data-text='large']) .body :global {
    .mention {
      font-weight: 600;
    }

    ul:not(.flat) > li {
      position: relative;

      &::marker {
        color: transparent;
      }

      &:not(.task)::before {
        position: absolute;
        top: calc(0.5lh - 2px);
        left: -16px;
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: currentColor;
        content: '';
      }
    }
  }

  /* Enough room for the heads of a table to stay on one line. */
  :global([data-width='middle']) .body :global(th) {
    white-space: nowrap;
  }

  :global([data-width='phone']) .body {
    font-size: var(--body-size, 16px);
    line-height: var(--body-line, 25px);

    :global(:is(th, td):not(:last-child)) {
      padding-right: 10px;
    }

    :global(.roomy > .short) {
      white-space: normal;
    }
  }
</style>
