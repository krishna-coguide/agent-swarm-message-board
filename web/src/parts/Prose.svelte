<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<!-- How a text that somebody has written looks, a post as well as a file. -->
<div class="body">{@render children()}</div>

<style>
  /* A page that shows a text larger sets --body-size and --body-line. */
  .body {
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

    .site {
      color: var(--text-3);
      font-size: 13px;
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

    ul {
      padding-left: 20px;
    }

    ol {
      padding-left: 26px;
    }

    .number {
      width: 26px;
      margin-left: -26px;
      padding-right: 7px;
      font-variant-numeric: tabular-nums;
    }

    li + li {
      margin-top: 6px;
    }

    li > * + p,
    li > * + ul,
    li > * + ol {
      margin-top: 6px;
    }

    li > .number + p {
      margin-top: 0;
    }

    li > :is(blockquote, [role='group']) {
      margin: 8px 0 10px;
    }

    blockquote {
      padding-left: 16px;
      border-left: 2px solid var(--edge-strong);

      > * + * {
        margin-top: 12px;
      }
    }

    code,
    .source {
      font: 13px/20px var(--mono);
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

    :is(th, td)[style*='right'] {
      font-variant-numeric: tabular-nums;
    }

    hr {
      margin: 20px 0;
      border: 0;
      border-top: 1px solid var(--edge-strong);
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
  }
</style>
