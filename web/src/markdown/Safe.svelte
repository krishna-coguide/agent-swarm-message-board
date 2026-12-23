<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import type { HTMLAttributes } from 'svelte/elements';

  let { children, ...rest }: HTMLAttributes<HTMLElement> = $props();

  const IS_FIREFOX = CSS.supports('-moz-appearance', 'none');
  // Beside thousands of boxes that scroll Chromium needs 0.2 ms to measure one.
  const MEASURED = IS_FIREFOX ? '.formula math' : '.formula-row math';
  const BOXES = '.scroll-box:not(.formula-row)';

  /** A row of a formula is no text that breaks. One that reaches out of the page would be cut off there
   * without a word, so it scrolls. The others do not: a box takes the place of the widest bracket.
   * What scrolls, a table and code as well, is a tab stop: WebKit does not focus it because it scrolls. */
  const watchWidths: Attachment<HTMLElement> = (element) => {
    let width = 0;
    let isFontAwaited = false;
    const look = (nodes: Node[]) => {
      const page = element.getBoundingClientRect();
      // What is new comes with everything in it, and that is named once more.
      const isNew = new Set<Node | null>(nodes);
      const outer = nodes.filter((node): node is Element => {
        for (let at = node.parentElement; at; at = at.parentElement)
          if (isNew.has(at)) return false;
        return node instanceof Element;
      });
      const rows = outer.flatMap((node) => [...node.querySelectorAll(MEASURED)]);
      // First all are measured and then all are changed, or each would be laid out anew.
      const rects = rows.map((row) => row.getBoundingClientRect());
      const areWide = rows.map((row, at) => {
        const { left, right } = rects[at] ?? page;
        return (right > page.right + 1 || left < page.left - 1) && !row.closest('table');
      });
      // Firefox takes a line with accents or limits for narrower than it draws it, by a little for
      // each, and the next part would lie on its end.
      const widths = rows.map((row, at) => {
        const line = row.parentElement;
        if (!IS_FIREFOX || !line) return '';
        const width = rects[at]?.width ?? 0;
        const isShort = line.style.minWidth || line.getBoundingClientRect().width < width;
        return isShort ? `${width}px` : '';
      });
      rows.forEach((row, at) => {
        if (widths[at]) row.parentElement?.style.setProperty('min-width', widths[at]);
        const box = row.closest('.formula-row');
        box?.classList.toggle('fits', !areWide[at]);
        box?.classList.toggle('scroll-box', areWide[at]);
        // As ScrollBox says them.
        for (const [name, value] of Object.entries({
          role: 'group',
          'aria-label': 'Formula',
          tabindex: '0',
        }))
          if (areWide[at]) box?.setAttribute(name, value);
          else box?.removeAttribute(name);
      });
      // Behind the rows, whose new widths can make a box scroll.
      const found = outer.flatMap((node) => {
        const around = node.closest<HTMLElement>(BOXES);
        return around ? [around] : [...node.querySelectorAll<HTMLElement>(BOXES)];
      });
      const boxes = [...new Set(found)];
      const doScroll = boxes.map((box) => box.scrollWidth > box.clientWidth);
      boxes.forEach((box, at) => {
        if (doScroll[at]) box.tabIndex = 0;
        else box.removeAttribute('tabindex');
      });
      if (isFontAwaited || document.fonts.status !== 'loading') return;
      isFontAwaited = true;
      // It comes later and changes how wide they are, of which WebKit says nothing.
      void document.fonts.ready.then(() => {
        isFontAwaited = false;
        lookAtAll();
      });
    };
    const lookAtAll = () => look([element]);
    // A long file comes in many steps: only what is new is measured with each. What is folded has no
    // width in Chromium until it is unfolded. Then all are asked at once: one by one, thousands of
    // blocks take it two seconds.
    const additions = new MutationObserver((changes) => {
      if (changes.some(({ type }) => type === 'attributes')) lookAtAll();
      else look(changes.flatMap(({ addedNodes }) => [...addedNodes]));
    });
    additions.observe(element, { childList: true, subtree: true, attributeFilter: ['hidden'] });
    const resizes = new ResizeObserver(() => {
      if (element.clientWidth !== width) lookAtAll();
      width = element.clientWidth;
    });
    resizes.observe(element);
    return () => {
      additions.disconnect();
      resizes.disconnect();
    };
  };
</script>

<!-- Around everything that is drawn of what somebody has written, a post as well as a file. -->
<div class="markdown" {...rest} {@attach watchWidths}>{@render children?.()}</div>

<style>
  .markdown {
    /* The room in which the numbers of a list stand out. What clips must reach as far. */
    margin-left: -8px;
    padding-left: 8px;
    overflow-wrap: break-word;
    /* Hundreds of marks on one letter would be painted over the posts beside it. The margin
       keeps the focus ring of a link at the edge. */
    overflow: clip !important;
    overflow-clip-margin: 0.25rem;
  }

  /* As in Text.svelte, for coloured code and code in a line: thousands of << in one line take
     Chromium 30 seconds. If ordinary text ever gets a font that joins signs, it needs this too. */
  .markdown :global(code) {
    font-kerning: none !important;
    font-variant-ligatures: none !important;
  }

  /* A link and the name of its site or file. Paragraphs of their own: no writing from right to
     left, and no characters before them that turn it, can part the two or turn the name. An
     isolating element does not hold against 125 of those, nor where a line wraps. */
  .markdown :global(:is(a:has(> .text), .site)) {
    display: inline-block !important;
    max-width: 100% !important;
  }

  /* Else a bullet or number stands beside the last line of a long link. */
  .markdown :global(a:has(> .text)) {
    vertical-align: top;
  }

  .markdown :global(.text) {
    unicode-bidi: isolate !important;
  }

  /* Each line in the direction of its own first letter, or 40 ms is torn apart in Hebrew. All of it
     begins at the left, as its bullets and numbers. Both rules hold only where something can turn:
     see MAX_IN_LINE. */
  .markdown :global(.turning) {
    unicode-bidi: plaintext !important;
  }

  /* Their letters say nothing about the direction of the sentence they stand in. */
  .markdown :global(.turning :is(code, .mention, .formula)) {
    unicode-bidi: isolate !important;
  }

  /* Where a line can end nearly everywhere WebKit needs 4 seconds for the prettiest ends of 62,000
     signs, however many paragraphs they are in. Opened, whole addresses and titles are among them.
     It needs longer still for long ones in two directions: see MAX_EVEN. */
  .markdown :global(.loose),
  .markdown[data-opened] :global(p) {
    text-wrap: wrap !important;
  }
</style>
