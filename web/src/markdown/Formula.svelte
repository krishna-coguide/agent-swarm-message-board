<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import ScrollBox from './ScrollBox.svelte';
  import './temml.css';
  import type { Formula, Part, Sign } from './tree';

  let { formula }: { formula: Formula } = $props();

  // Firefox draws a sign with a font of its own as large as the letter that it stands beside. In a row
  // it keeps its size.
  const SMALLER = /^(?:mfrac|mroot|msu[bp]|msubsup|mover|munder|munderover|mmultiscripts)$/;
  const OWN_FONT = /^m(?:n|text)$/;

  const draw: Attachment<HTMLElement> = (element) => {
    const [first, ...others] = formula.rows.map((row) => {
      // In a sentence Firefox makes no bracket larger that stands in `math` itself.
      const math = plain('math', row.some(isStretched) ? [plain('mrow', row)] : row);
      // As a box of its own WebKit would set it in the middle of more room than it takes.
      const line = inSpan('formula-line', nodeOf(math));
      if (formula.isApart) return line;
      // So few plain characters are never wide, and thousands of boxes take WebKit seconds.
      return inSpan(/^[ -~]{0,10}$/.test(formula.text) ? 'formula-row fits' : 'formula-row', line);
    });
    // Between two parts a line may end, and nowhere else.
    const parts = formula.isApart
      ? others
      : others.flatMap((part) => [document.createElement('wbr'), part]);
    const rest = inSpan('formula-rest', ...parts);
    element.replaceChildren(...(first ? [first] : []), rest);
  };

  function inSpan(className: string, ...children: Element[]): Element {
    const span = document.createElement('span');
    span.className = className;
    span.append(...children);
    return span;
  }

  const isStretched = (part: Part) => typeof part === 'object' && part.settings.stretchy === 'true';

  const plain = (element: Sign['element'], children: Part[]): Sign => ({
    element,
    settings: {},
    styles: {},
    looks: [],
    children,
  });

  function nodeOf({ element, settings, styles, looks, children }: Sign): Element {
    const node = document.createElementNS('http://www.w3.org/1998/Math/MathML', element);
    for (const [name, value] of Object.entries(settings)) node.setAttribute(name, value);
    if (formula.isApart && element === 'math') node.setAttribute('displaystyle', 'true');
    Object.assign(node.style, styles);
    if (looks.length) node.setAttribute('class', looks.join(' '));
    for (const child of children) {
      if (typeof child === 'string') node.append(child);
      else if (SMALLER.test(element) && OWN_FONT.test(child.element))
        node.append(nodeOf(plain('mrow', [child])));
      else node.append(nodeOf(child));
    }
    return node;
  }
</script>

{#snippet signs()}<span class={{ formula: true, apart: formula.isApart }} {@attach draw}
  ></span>{/snippet}

{#if formula.isApart}
  <ScrollBox name="Formula">{@render signs()}</ScrollBox>
{:else}
  {@render signs()}
{/if}{#if formula.label}{` ${formula.label}`}{/if}

<style>
  @property --least {
    syntax: '<length>';
    inherits: true;
    initial-value: 0px;
  }

  .formula {
    --least: 0.5em;

    color: var(--text-1);
  }

  .formula :global {
    math {
      font-family: 'Latin Modern Math', math;
      line-height: normal;
      /* Firefox would take the dot off an i that carries something. */
      font-feature-settings: 'dtls' off;
    }

    /* The arrow of a vector is not in that font. If it asked for it, WebKit would draw every
       bracket behind it in the wrong one. */
    :is(mn, mtext, .accent[stretchy='false']) {
      font-family: 'Hanken Grotesk', 'Latin Modern Math', math;
      font-variant-numeric: tabular-nums;
    }

    .least {
      font-size: var(--least) !important;
    }

    /* Safe.svelte measures which of them fit. What is not measured scrolls. The room at both ends is
       for what reaches above and below its letters. */
    .formula-row:not(.fits) {
      display: inline-flex;
      overflow-x: auto;
      max-width: 100%;
      margin: -0.5em 0;
      padding: 0.5em 0;
    }

    .box {
      padding: 3pt;
      border: 1px solid;
    }

    /* A thinner line can fall between two rows of pixels: a number would count that is struck. */
    .strike {
      background: linear-gradient(
        transparent calc(55% - max(0.5px, 0.03em)),
        currentColor 0 calc(55% + max(0.5px, 0.03em)),
        transparent 0
      );
    }

    .strike-up,
    .strike-down,
    .strike-both {
      --up: linear-gradient(
        to bottom right,
        transparent calc(50% - 0.03em),
        currentColor 0 calc(50% + 0.03em),
        transparent 0
      );
      --down: linear-gradient(
        to bottom left,
        transparent calc(50% - 0.03em),
        currentColor 0 calc(50% + 0.03em),
        transparent 0
      );

      padding: 0.5ex 0;
    }

    .strike-up {
      background: var(--up);
    }

    .strike-down {
      background: var(--down);
    }

    .strike-both {
      background: var(--up), var(--down);
    }
  }

  /* Firefox would break it before the bracket of f(x), and behind an accent. */
  .formula :global(.formula-line) {
    white-space: nowrap;
  }

  /* No higher than what stands in it. */
  .apart :global(.formula-line),
  .formula :global(.formula-row:not(.fits) > .formula-line) {
    line-height: 0;
  }

  /* A new line begins under the first relation. */
  .apart {
    display: flex;
    align-items: baseline;
    padding: 6px 0 10px;
    font-size: 1.1em;

    :global(.formula-line) {
      flex: none;
    }

    > :global(.formula-rest) {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      row-gap: 0.8em;
    }
  }

  .formula:not(.apart) :global {
    mfrac > * {
      font-size: 0.82em;
    }

    /* An empty box is nothing but its own room. */
    mfrac > :not(.box) {
      padding: 0.12em 0;
    }
  }
</style>
