<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Files from '../files/Files.svelte';
  import { addressOf, comesByItself, getOwner, isReadable, type Shown } from '../files/shown';
  import { unturned } from '../markdown/hidden';
  import Body from '../parts/Body.svelte';
  import type { Item } from '../wire';
  import { cutOff } from './cutOff';
  import { type Laid, linkedIn, type Lying, lyingIn } from './laid';

  type Props = {
    item: Item;
    laid: Laid;
    swarm: string;
    /** Of the room beside the sentence. Null if it lies below. */
    beside: number | null;
    /** Hers lies beside it. */
    isShared: boolean;
    /** What the sentence above it needs besides its first line. */
    taken?: number;
    /** The birds make room for it. */
    isGiving: boolean;
    isPhone: boolean;
    /** Not all of the sentence has room. */
    isCut: boolean;
    /** Leads to the whole answer. */
    rest: string;
    /** Around what everybody looks at. */
    lie: Attachment<HTMLElement>;
  };
  let {
    item,
    laid,
    swarm,
    beside,
    isShared,
    taken = 0,
    isGiving,
    isPhone,
    isCut,
    rest,
    lie,
  }: Props = $props();

  const ROOMY = 500;
  const isRoomy = $derived(beside !== null && beside >= ROOMY);
  const lying = $derived(lyingIn(laid.files, isRoomy));
  const [first, second] = $derived(lying.shown);
  const isOnly = $derived(!laid.sentence);
  const kindOf = ({ file }: Lying) =>
    file.state !== 'there' ? 'gone' : file.kind.type === 'picture' ? 'picture' : 'document';
  const pair = $derived(first && second ? `${kindOf(first)}-${kindOf(second)}` : null);

  const owner = getOwner();
  const shownOf = ({ file, words }: Lying): Shown => ({
    file,
    address: addressOf(swarm, file),
    sentence: words,
    waits: !comesByItself(item.files, file),
  });
  // Large the arrows lead through all of them.
  const all = $derived([...lying.shown, ...lying.others].map(shownOf));

  // As wide and as high as a picture can be. Where nobody makes room it gets smaller for a sentence
  // of two lines.
  const [wide, high] = $derived.by((): [number, number] => {
    if (isRoomy)
      return second ? (pair === 'picture-picture' ? [263, 140] : [240, 126]) : [332, 174];
    if (beside !== null) return [Math.min(beside, 240), 126];
    if (isPhone) return isOnly ? [198, 104] : [138, 72];
    if (isOnly) return [294, 154];
    return [214, isGiving ? 112 : Math.max(48, 112 - taken)];
  });
  const LINE_HEIGHT = $derived(isPhone ? 24 : 28);
  const GAP = 10;
  // Two paragraphs have a gap between them. Below a sentence that keeps its place there is less room,
  // and least with the way to the rest.
  const [most, mostCut] = $derived.by((): [number, number] => {
    if (beside !== null || isGiving) return [5 * LINE_HEIGHT + GAP, 5 * LINE_HEIGHT + GAP];
    return [100, 2 * LINE_HEIGHT + GAP];
  });
  const captionLines = $derived(
    isPhone || pair === 'picture-picture' || (beside !== null && !isRoomy)
      ? 2
      : Math.max(1, Math.floor((high - 17) / LINE_HEIGHT)),
  );

  let isTextCut = $state(false);
  const hasRest = $derived(isCut || (laid.text !== '' && (first !== undefined || isTextCut)));

  const hasGone = $derived(laid.files.some((one) => kindOf(one) === 'gone'));
  // What is gone leaves only its line, and the table stays as it is until somebody speaks.
  let held = $state(0);
  const hold: Attachment<HTMLElement> = (box) => {
    const watch = new ResizeObserver(() => (held = Math.max(held, box.offsetHeight)));
    watch.observe(box);
    return () => watch.disconnect();
  };
</script>

{#snippet others(open: (name: string) => void)}
  {const next = $derived(lying.others[0])}
  {#if next && lying.others.length === 1 && kindOf(next) === 'document' && !next.words}
    {const page = $derived(isReadable(next.file) ? owner?.pageOf?.(next.file) : undefined)}
    <a
      href={page ?? addressOf(swarm, next.file)}
      download={page ? undefined : next.file.name}
      onclick={page ? undefined : owner?.readAgain}
    >
      {unturned(next.file.name)}
    </a>
  {:else if next && lying.others.every((one) => kindOf(one) === 'picture')}
    <button
      type="button"
      onmousedown={(event) => event.preventDefault()}
      onclick={() => open(next.file.name)}
    >
      {lying.others.length} more
    </button>
  {:else if next}
    <a href={rest}>{lying.others.length} more</a>
  {/if}
  {#if hasRest}<a href={rest}>Read the rest</a>{/if}
{/snippet}

<div
  class={[
    'lies',
    pair,
    first ? kindOf(first) : 'text',
    { beside: beside !== null, tight: beside !== null && !isRoomy, only: isOnly, shared: isShared },
  ]}
  style:width={beside && `${beside}px`}
  style:--picture-width="{wide}px"
  style:--picture-height="{high}px"
  style:--caption-lines={captionLines}
  style:min-height={hasGone && held ? `${held}px` : null}
  {@attach hold}
>
  {#if first}
    <Files shown={all}>
      {#snippet arranged(open, one)}
        {#each lying.shown as it, at (it.file.name)}
          {const isLast = $derived(at === lying.shown.length - 1)}
          <div class="one" {@attach at === 0 && kindOf(it) !== 'gone' && lie}>
            {#snippet extras()}{@render others(open)}{/snippet}
            {@render one(shownOf(it), false, isLast ? extras : undefined)}
            {#if isLast && kindOf(it) !== 'picture' && (lying.others.length || hasRest)}
              <p class="small">{@render others(open)}</p>
            {/if}
          </div>
        {/each}
      {/snippet}
    </Files>
  {:else}
    <div class="words" {@attach cutOff(most, (cut) => (isTextCut = cut), mostCut)}>
      <Body
        body={laid.text}
        mentions={item.mentions}
        files={linkedIn(laid.text, item.files)}
        swarm={linkedIn(laid.text, item.files).length ? swarm : null}
      />
    </div>
    {#if hasRest}<p class="small"><a href={rest}>Read the rest</a></p>{/if}
  {/if}
</div>

<style>
  .lies {
    --body-size: 17px;
    --body-line: 28px;
    --text-body: var(--text-1);

    margin-top: 12px;
    color: var(--text-1);
    font-size: 17px;
    line-height: 28px;

    &.text {
      margin-top: 8px;
    }

    &.only.picture {
      margin-top: 12px;
    }
  }

  .words {
    overflow: hidden;
    /* What clips reaches as far as the numbers of a list stand out. */
    margin-left: -8px;
    padding-left: 8px;
    overflow-wrap: anywhere;

    :global(.markdown > * + *) {
      margin-top: 10px;
    }

    :global(.markdown li + li) {
      margin-top: 0;
    }
  }

  .small {
    margin-top: 4px;
    color: var(--text-2);
    font-size: 13px;
    font-weight: 500;
    line-height: 18px;
  }

  .lies :is(a, .small button),
  .lies :global(figcaption :is(a, button)) {
    color: var(--text-2);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      color: var(--text-1);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  }

  .lies :global(figcaption :is(a, button) + :is(a, button)) {
    margin-left: 12px;
  }

  .lies :global {
    /* In a post it lies between two paragraphs, and here in its place. */
    .files > .one > * {
      margin-top: 0;
    }

    figure {
      display: flex;
      gap: 20px;
      align-items: flex-start;
      container-type: normal;
    }

    figure .print {
      flex: none;
      float: none;
      max-width: none;
      width: var(--print);
      margin: 0;
    }

    /* Its beginning, and here there is width for more of it. */
    figure.tall .print {
      --print: min(var(--wide) * 1px, var(--picture-height) * 1.264);
    }

    figcaption {
      flex: 1;
      min-width: 0;
      margin-top: -5px;
      color: var(--text-1);
    }

    figcaption > p:first-child {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: var(--caption-lines);
      line-clamp: var(--caption-lines);
      overflow: hidden;

      &:not(.loose) {
        text-wrap: pretty;
      }
    }

    .row {
      max-width: 380px;
      height: 48px;
      border-radius: 10px;
      font-size: 15px;
    }
  }

  .only.picture :global {
    figure {
      gap: 24px;
    }

    figcaption {
      margin-top: -3px;
      font-size: 22px;
      font-weight: 500;
      line-height: 30px;
    }

    figcaption :is(a, button) {
      font-size: 14px;
      line-height: 20px;
    }
  }

  /* Beside the sentence. Words and rows lie on the line of what he says there, pictures reach higher. */
  .lies.beside {
    margin-top: 36px;

    &.text {
      margin-top: 58px;
    }

    &.gone {
      margin-top: 58px;
    }

    &.document {
      margin-top: 88px;
    }

    &.only.picture {
      margin-top: 36px;
    }

    &:not(.tight, .picture-picture) :global(figure) {
      gap: 24px;
    }

    &.only.picture:not(.tight, .picture-picture) :global(figcaption) {
      margin-top: -5px;
      font-size: 17px;
      font-weight: 400;
      line-height: 28px;
    }
  }

  .lies.picture-document :global(.one + .one > .row) {
    height: 40px;
    margin-top: 8px;
    border-radius: 9px;
    font-size: 14px;
  }

  .document-document {
    &.lies.beside {
      margin-top: 58px;
    }

    &.lies :global(.one + .one > .row) {
      margin-top: 8px;
    }
  }

  .lies.beside.tight.picture {
    margin-top: 32px;
  }

  .lies.tight,
  .lies.picture-picture {
    :global {
      figure {
        flex-direction: column;
        gap: 8px;
      }

      figcaption {
        width: 100%;
        margin-top: 0;
        font-size: 15px;
        line-height: 22px;
      }
    }
  }

  /* Its upper edge stays, whatever it is, and hers begins there too. */
  .lies.beside.shared:is(.picture, .document) {
    margin-top: 36px;

    :global(.row) {
      height: 40px;
      font-size: 14px;
    }

    /* A press on the picture does it too. */
    :global(.quiet) {
      display: none;
    }

    :global(.quiet + :is(a, button)) {
      margin-left: 0;
    }
  }

  /* A press on each opens it, so the line below its words has room for what else there is. */
  .picture-picture :global {
    .files {
      display: flex;
      gap: 16px;
    }

    .one {
      width: 263px;
    }

    figcaption {
      display: flex;
      gap: 12px;
      justify-content: space-between;
    }

    .quiet {
      display: none;
    }
  }

  :global([data-width='phone']) .lies {
    --body-line: 24px;

    margin-top: 10px;

    &.only {
      margin-top: 9px;
    }

    :global {
      figure:not(.few) {
        gap: 14px;
      }

      figure:not(.few) .print {
        width: var(--print);
        margin: 0;
        border-radius: 7px;
      }

      figcaption {
        line-height: 24px;
      }

      .row {
        max-width: none;
      }
    }

    &.only.picture :global(figure:not(.few)) {
      gap: 16px;
    }

    &.only.picture :global(figcaption) {
      margin-top: -5px;
      font-size: 17px;
      font-weight: 400;
      line-height: 24px;
    }

    .small {
      font-size: 14px;
      line-height: 20px;
    }
  }
</style>
