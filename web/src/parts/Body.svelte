<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Markdown from '../markdown/Markdown.svelte';
  import type { File } from '../wire';

  type Props = {
    body: string;
    mentions: string[];
    /** Without it neither names nor files lead anywhere. */
    swarm?: string | null;
    files?: readonly File[];
    /** The first words, if they stood here before the text came. They stay until it is drawn. */
    opening?: string;
    /** Shows a long text only as far as its second section, or its second block. */
    folded?: 'section' | 'block' | null;
    /** The browser's own search has found something in what is folded. */
    onfound?: () => void;
  };
  let {
    body,
    mentions,
    swarm = null,
    files = [],
    opening = '',
    folded = null,
    onfound,
  }: Props = $props();

  const HEADING = ':is(h1, h2, h3, h4, h5, h6)';
  // A section begins at a heading that does not stand directly under another one.
  const SECOND = `${HEADING} ~ :not(${HEADING}) + ${HEADING}`;
  const FOLDED = {
    section: `.markdown > ${SECOND}, .markdown > ${SECOND} ~ *`,
    block: '.markdown > * ~ *',
  };

  /** What is folded is drawn and only not shown, so nothing jumps when it is opened, and the
   * browser finds what stands there. */
  const fold =
    (rest: string): Attachment<HTMLElement> =>
    (element) => {
      const hide = () => {
        for (const part of element.querySelectorAll(rest))
          part.setAttribute('hidden', 'until-found');
      };
      hide();
      // The text comes later.
      const watcher = new MutationObserver(hide);
      watcher.observe(element, { childList: true, subtree: true });
      const found = () => onfound?.();
      element.addEventListener('beforematch', found);
      return () => {
        watcher.disconnect();
        element.removeEventListener('beforematch', found);
        for (const part of element.querySelectorAll(rest)) part.removeAttribute('hidden');
      };
    };
</script>

<div class="body" {@attach folded && fold(FOLDED[folded])}>
  <Markdown {body} {mentions} {swarm} {files}>
    {#snippet waiting()}{#if opening}<p class="first">{opening}</p>{/if}{/snippet}
  </Markdown>
</div>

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
    .markdown > * + * {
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

    .markdown > * + :is(h1, h2, h3, h4, h5, h6) {
      margin-top: 22px;
    }

    .markdown > :is(h1, h2, h3, h4, h5, h6) + * {
      margin-top: 4px;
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

    tbody tr:last-child td {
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

  /* It still has a box, and nothing in it. */
  .body :global(.markdown > [hidden='until-found']) {
    margin: 0;
    padding: 0;
    border: 0;
  }
</style>
