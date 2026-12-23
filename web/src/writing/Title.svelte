<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { LIMITS } from '../board/contract';
  import { isForInput } from '../parts/keys';

  type Props = {
    text: string;
    isLocked: boolean;
    /** In her one topic nobody has said anything yet. */
    isFirst: boolean;
    /** A draft that only lies there. */
    isPale: boolean;
    /** From here on into the text. */
    onenter: () => void;
    onsend: () => void;
  };
  let { text = $bindable(), isLocked, isFirst, isPale, onenter, onsend }: Props = $props();

  let field: HTMLTextAreaElement;
  let isComposing = $state(false);

  const asks = $derived(isFirst ? 'Say the first thing' : 'Say it in one sentence');

  // Spaces before it are taken off when it is sent, and do not count.
  const start = $derived(text.length - text.trimStart().length);
  const fits = $derived(
    text.slice(0, start) + [...text.slice(start)].slice(0, LIMITS.title_max_chars).join(''),
  );

  /** Where she comes from a line with the same words, the caret goes on at its place. */
  export function focus(line?: HTMLTextAreaElement): void {
    field.focus({ preventScroll: true });
    if (line) field.setSelectionRange(line.selectionStart, line.selectionEnd);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || isForInput(event)) return;
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) onsend();
    else onenter();
  }
</script>

<!-- As in Field.svelte: the copy has the height, and shows what is too much. -->
<div class={{ pale: isPale, plain: isComposing }}>
  <p aria-hidden="true">
    {#if text}{fits}<span>{text.slice(fits.length)}</span>{:else}<i>{asks}</i>{/if}&#8203;
  </p>
  <textarea
    bind:this={field}
    bind:value={() => text, (next) => (text = next.replace(/[\n\t\u2028\u2029]+/g, ' '))}
    rows="1"
    readonly={isLocked}
    placeholder={asks}
    aria-label="Title"
    {onkeydown}
    oncompositionstart={() => (isComposing = true)}
    oncompositionend={() => (isComposing = false)}></textarea>
</div>

<style>
  div {
    display: grid;
    color: var(--text-1);
    font-weight: 650;
    letter-spacing: -0.016em;
  }

  p,
  textarea {
    grid-area: 1 / 1;
    min-width: 0;
    overflow-wrap: break-word;
    white-space: pre-wrap;
  }

  span {
    color: var(--text-3);
  }

  /* The field shows it. Here it only takes its room, or a second line of it would be cut. */
  i {
    visibility: hidden;
    font-style: normal;
  }

  textarea {
    display: block;
    width: 100%;
    height: 100%;
    overflow: hidden;
    color: transparent;
    caret-color: var(--text-1);
    letter-spacing: inherit;
    resize: none;

    &:focus-visible {
      outline: 0;
    }

    &::placeholder {
      color: var(--text-3);
    }

    &::selection {
      background: color-mix(in srgb, var(--ring) 35%, transparent);
      color: transparent;
    }
  }

  /* What is pale lies above the field, and would take the press that is meant for it. */
  p {
    pointer-events: none;
    transition: opacity 0.28s;
  }

  .pale p {
    opacity: 0.6;
  }

  .plain {
    p {
      visibility: hidden;
    }

    textarea {
      color: inherit;
    }
  }

  @media (forced-colors: active) {
    p {
      visibility: hidden;
    }
  }
</style>
