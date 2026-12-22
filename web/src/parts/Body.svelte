<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Markdown from '../markdown/Markdown.svelte';
  import type { File } from '../wire';
  import Prose from './Prose.svelte';

  type Props = {
    /** Null if it is not here yet. */
    body: string | null;
    mentions: string[];
    /** Without it neither names nor files lead anywhere. */
    swarm?: string | null;
    files?: readonly File[];
    /** The first words, if they stood here before the text came. They stay until it is drawn. Null
     * if it is awaited and nobody knows them. */
    opening?: string | null;
    /** Shows a long text only as far as its second section, or its second block. */
    folded?: 'section' | 'block' | null;
    /** What nobody sees is said where it stands, and each link shows its whole address. */
    isOpened?: boolean;
    /** How many characters nobody sees, as soon as it is read. */
    onhidden?: (count: number) => void;
    /** How many files stand in what is folded. */
    onfolded?: (files: number) => void;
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
    isOpened = false,
    onhidden,
    onfolded,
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
        onfolded?.(element.querySelectorAll('[hidden="until-found"] [data-file]').length);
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

{#snippet waiting()}
  {#if opening}
    <p class="first">{opening}</p>
  {:else if opening === null}
    <div class="first bars"><i></i><i></i></div>
  {/if}
{/snippet}

<div {@attach folded && fold(FOLDED[folded])}>
  <Prose>
    {#if body === null}
      {@render waiting()}
    {:else}
      <Markdown {body} {mentions} {swarm} {files} {isOpened} {onhidden} {waiting} />
    {/if}
  </Prose>
</div>

<style>
  div {
    min-width: 0;
  }

  .bars {
    display: flow-root;

    i {
      display: block;
      width: 92%;
      height: 9px;
      margin: 7px 0 14px;
      border-radius: 5px;
      background: var(--on);
    }

    i + i {
      width: 28%;
      margin-bottom: 7px;
    }
  }

  /* It still has a box, and nothing in it. */
  div :global(.markdown > [hidden='until-found']) {
    margin: 0;
    padding: 0;
    border: 0;
  }
</style>
