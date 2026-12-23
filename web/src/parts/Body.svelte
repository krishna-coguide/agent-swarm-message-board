<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Markdown from '../markdown/Markdown.svelte';
  import { isLoose } from '../markdown/words';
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
    /** Hers, and not stored yet. What is made in its place stands as it does until it is read. */
    isUnsettled?: boolean;
    /** How many characters nobody sees, as soon as it is read. */
    onhidden?: (count: number) => void;
    /** How many files stand in what is folded. Null if nothing is. */
    onfolded?: (files: number | null) => void;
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
    isUnsettled = false,
    onhidden,
    onfolded,
    onfound,
  }: Props = $props();

  const isHeading = (block?: Element) => /^H[1-6]$/.test(block?.tagName ?? '');

  /** What a folded text does not show. In one pass over its blocks: a selector would be asked of each
   * element in them, and would go back over all those before it. */
  function restOf(text: HTMLElement, folded: 'section' | 'block'): Element[] {
    const blocks = [...(text.querySelector('.markdown')?.children ?? [])];
    if (folded === 'block') return blocks.slice(1);
    const first = blocks.findIndex((block) => isHeading(block));
    // A section begins at a heading that does not stand directly under another one.
    const second = blocks.findIndex(
      (block, at) => at > first && isHeading(block) && !isHeading(blocks[at - 1]),
    );
    return second < 0 ? [] : blocks.slice(second);
  }

  /** What is folded is drawn and only not shown, so nothing jumps when it is opened, and the
   * browser finds what stands there. */
  const fold =
    (folded: 'section' | 'block'): Attachment<HTMLElement> =>
    (element) => {
      const hide = () => {
        const rest = restOf(element, folded);
        for (const part of rest) part.setAttribute('hidden', 'until-found');
        const files = element.querySelectorAll('[hidden="until-found"] [data-file]').length;
        onfolded?.(rest.length ? files : null);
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
        for (const part of restOf(element, folded)) part.removeAttribute('hidden');
      };
    };
</script>

{#snippet waiting()}
  {#if opening}
    <p class={{ first: true, loose: isLoose(opening) }}>{opening}</p>
  {:else if opening === null}
    <div class="first bars"><i></i><i></i></div>
  {/if}
{/snippet}

<div {@attach folded && fold(folded)}>
  <Prose>
    {#if body === null}
      {@render waiting()}
    {:else}
      <Markdown {body} {mentions} {swarm} {files} {isOpened} {isUnsettled} {onhidden} {waiting} />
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
