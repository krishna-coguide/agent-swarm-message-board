<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Icon from '../parts/Icon.svelte';
  import { lay } from '../parts/over';
  import { onGround } from './ground';
  import type { Motion } from './motion.svelte';
  import Play from './Play.svelte';
  import { getOwner, isVeryTall, lineOf, partsOf, type Shown } from './shown';
  import Still from './Still.svelte';
  import Taking from './Taking.svelte';

  type Props = {
    shown: Shown;
    /** Null if it does not move. */
    motion: Motion | null;
    /** By how many pictures. */
    step: (by: 1 | -1) => void;
    /** Where she pressed a very wide one, from 0 to 1. */
    at: number;
    author?: string;
    readAgain?: () => void;
    onclose: () => void;
  };
  let { shown, motion, step, at, author, readAgain, onclose }: Props = $props();

  const owner = getOwner();
  const [stem, ending] = $derived(partsOf(shown.file.name));
  const size = $derived(shown.file.kind.type === 'picture' ? shown.file.kind : null);
  /** Whole, nobody could read them. So they stand at their own size, and one goes along them. */
  const isTall = $derived(size !== null && isVeryTall(size));
  const isWide = $derived(size !== null && size.width > 3 * size.height);
  let lost = $state<string | null>(null);
  const isLost = $derived(lost === shown.address || motion?.isLost);
  const canRun = $derived(motion && !motion.source && !isLost);
  // It covers the list and the post, and the side stays.
  let room = $state.raw<DOMRect>();
  let dialog: HTMLDialogElement;
  let close: HTMLButtonElement;
  let roll = $state<HTMLElement>();

  function open(element: HTMLDialogElement) {
    dialog = element;
    measure();
    // The browser leads her back into her words, but after a press to their beginning.
    const field = document.activeElement;
    const { selectionStart: start = 0, selectionEnd: end = 0 } =
      field instanceof HTMLTextAreaElement ? field : {};
    element.showModal();
    const lift = lay(() => element.close());
    return () => {
      lift();
      if (field instanceof HTMLTextAreaElement) field.setSelectionRange(start, end);
      // Whoever drew it can take it away too.
      onclose();
    };
  }

  /** The keys go along a long picture at once. */
  const first = () => ((isTall || isWide) && !isLost && roll) || close;
  onMount(() => {
    toPressed();
    first().focus();
  });
  /** What she has pressed comes into the middle. An `<img>` has no width before it is loaded. */
  function toPressed() {
    if (roll) roll.scrollLeft = at * roll.scrollWidth - roll.clientWidth / 2;
  }
  // What had the focus may have gone with the picture before.
  $effect(() => {
    void [shown.file.name, isLost];
    untrack(() => {
      if (first() === roll || !dialog.contains(document.activeElement)) first().focus();
    });
  });

  /** Only what scrolls takes the keys. */
  function takesKeys(box: HTMLElement) {
    if (untrack(() => isTall || isWide)) box.tabIndex = 0;
  }

  function lose() {
    lost = shown.address;
    readAgain?.();
  }

  function measure() {
    room = dialog.parentElement?.closest('main')?.getBoundingClientRect();
  }

  function press(event: KeyboardEvent) {
    // The keys of the window rest.
    event.stopPropagation();
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === ' ' && event.target !== roll) return;
    const by = wayOf(event);
    if (by && roll) {
      event.preventDefault();
      const before = [roll.scrollLeft, roll.scrollTop];
      if (isWide) roll.scrollLeft += by;
      else roll.scrollTop += by;
      if (before[0] !== roll.scrollLeft || before[1] !== roll.scrollTop) return;
    }
    // At the end of a wide one a new press leads on, and not the one that is still held.
    if (isWide && event.repeat) return;
    if (event.key === 'ArrowRight') step(1);
    if (event.key === 'ArrowLeft') step(-1);
  }

  /** How far a key goes along a long picture, in px. */
  function wayOf({ key, shiftKey }: KeyboardEvent): number {
    if (!roll || !(isTall || isWide)) return 0;
    const page = 0.85 * (isWide ? roll.clientWidth : roll.clientHeight);
    if (key === ' ') return shiftKey ? -page : page;
    const ways: Record<string, number> = {
      ...{ ArrowDown: 80, ArrowUp: -80, PageDown: page, PageUp: -page },
      ...(isWide && { ArrowRight: 120, ArrowLeft: -120 }),
    };
    return ways[key] ?? 0;
  }

  /** There is nothing else it could mean beside a wide one, wherever the pointer is. */
  function turn({ deltaX, deltaY, deltaMode, ctrlKey }: WheelEvent) {
    const LINE_PX = 16;
    // With Ctrl it makes the page larger.
    if (!isWide || !roll || ctrlKey || Math.abs(deltaX) > Math.abs(deltaY)) return;
    roll.scrollLeft += deltaMode === WheelEvent.DOM_DELTA_LINE ? deltaY * LINE_PX : deltaY;
  }

  function pressBeside({ target }: MouseEvent) {
    if (target instanceof Element && !target.closest('header, figcaption')) dialog.close();
  }
</script>

<svelte:window onresize={measure} />

<!-- The keyboard has Escape for what a press beside the picture does. -->
<dialog
  {@attach open}
  {onclose}
  aria-label={shown.sentence || shown.file.name}
  onkeydown={press}
  data-acts
  onclick={pressBeside}
  onwheel={turn}
  style:--x="{room?.x}px"
  style:--y="{room?.y}px"
  style:--width="{room?.width}px"
  style:--height="{room?.height}px"
>
  <header>
    {#if author}<b>{author}</b>{/if}
    {#if shown.file.state === 'there'}
      <span class="name">
        <span>{stem}</span>{ending}
      </span>
      {#if shown.address}
        <a
          href={shown.address}
          download={shown.file.name}
          aria-label="Save {shown.file.name}"
          onclick={readAgain}
        >
          <Icon name="save" size={17} />
        </a>
      {/if}
    {:else}
      <span>{lineOf(shown.file)}</span>
    {/if}
    <button type="button" aria-label="Close" bind:this={close} onclick={() => dialog.close()}>
      <Icon name="close" size={17} />
    </button>
  </header>
  <figure
    class={{ tall: isTall, wide: isWide }}
    style:--wide={size?.width}
    style:--high={size?.height}
  >
    {#if isLost}
      <p role="status">This picture did not load.</p>
    {:else}
      {#key shown.file.name}
        <div
          class="roll"
          role="group"
          aria-label={shown.file.name}
          bind:this={roll}
          {@attach takesKeys}
        >
          {#if motion && size}
            <Still {motion} width={size.width} height={size.height} alt="" />
          {:else}
            <img
              src={shown.address}
              alt=""
              onload={toPressed}
              onerror={lose}
              {@attach onGround(shown.file.name)}
            />
          {/if}
        </div>
      {/key}
    {/if}
    {#if shown.sentence || canRun || owner?.takeBack}
      <figcaption class={{ roomy: owner?.takeBack }}>
        {#if motion && canRun}<p class="small"><Play {motion} /></p>{/if}
        {shown.sentence}
        {#key shown.file.name}
          <div class="taking"><Taking file={shown.file} hasSentence={shown.sentence !== ''} /></div>
        {/key}
      </figcaption>
    {/if}
  </figure>
</dialog>

<style>
  dialog {
    position: fixed;
    inset: var(--y) auto auto var(--x);
    display: grid;
    grid-template-rows: 60px minmax(0, 1fr);
    width: var(--width);
    max-width: none;
    height: var(--height);
    max-height: none;
    padding: 0;
    border: 0;
    border-radius: 12px;
    background: var(--list);
    color: var(--text-body);
    font-size: 15px;
    line-height: 24px;
  }

  dialog::backdrop {
    background: none;
  }

  header {
    display: flex;
    gap: 12px;
    align-items: center;
    min-width: 0;
    padding: 0 14px 0 24px;
    color: var(--text-3);
    font-size: 14px;
    line-height: 20px;

    b {
      flex: none;
      color: var(--text-1);
      font-weight: 600;
    }

    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: pre;
    }

    /* What it is is said by its ending, so a long name is cut off before it. */
    .name {
      display: flex;
    }
  }

  header :is(a, button) {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 8px;

    &:hover {
      background: var(--on);
      color: var(--text-1);
    }
  }

  a,
  span + button {
    margin-left: auto;
  }

  a + button {
    margin-left: -8px;
  }

  figure {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    min-height: 0;
    overflow: auto;
    padding: 12px 24px 24px;
    container-type: size;
  }

  /* Never larger than it is. Below a long sentence it keeps half of the room, and one scrolls. */
  .roll {
    display: contents;
  }

  .roll > :global(:is(canvas, img)) {
    flex: 0 1 auto;
    min-height: min(50cqh, var(--high) * 1px, 100cqw * var(--high) / var(--wide));
    max-width: min(100%, var(--wide) * 1px);
    border-radius: 10px;
    box-shadow: 0 0 0 1px var(--edge-strong);
    object-fit: contain;
    object-position: left top;
  }

  /* A soft edge wherever something follows. It grows with the first 48 one moves, and goes with the
   * last. The fine line lies inside and fades too. */
  :is(.tall, .wide) .roll {
    --large-before: 0px;
    --large-after: 0px;

    display: block;
    outline: 0;
    scrollbar-width: thin;
    animation:
      before linear both,
      after linear both;
    animation-range:
      0 48px,
      calc(100% - 48px) 100%;

    > :global(:is(canvas, img)) {
      display: block;
      min-height: 0;
      max-width: none;
      border: 1px solid var(--edge-strong);
      box-shadow: none;
    }
  }

  .tall {
    flex-direction: row;
    gap: 24px;
    padding-bottom: 0;
    overflow: hidden;

    .roll {
      flex: 0 1 calc(var(--wide) * 1px);
      height: 100%;
      min-width: 0;
      overflow: hidden auto;
      mask-image: linear-gradient(
        transparent,
        #000 var(--large-before),
        #000 calc(100% - var(--large-after)),
        transparent
      );
      animation-timeline: scroll(self block);

      > :global(:is(canvas, img)) {
        width: 100%;
        height: auto;
      }
    }

    figcaption {
      flex: 1 1 0;
      min-width: 240px;
      max-width: 460px;
      padding-top: 0;
    }
  }

  .wide {
    padding-right: 0;

    .roll {
      flex: 0 1 auto;
      width: 100%;
      min-height: 0;
      overflow: auto hidden;
      mask-image: linear-gradient(
        to right,
        transparent,
        #000 var(--large-before),
        #000 calc(100% - var(--large-after)),
        transparent
      );
      animation-timeline: scroll(self inline);

      > :global(:is(canvas, img)) {
        width: auto;
        height: min(var(--high) * 1px, 100cqh - 60px);
        aspect-ratio: var(--wide) / var(--high);
      }
    }
  }

  @property --large-before {
    syntax: '<length>';
    inherits: false;
    initial-value: 0px;
  }

  @property --large-after {
    syntax: '<length>';
    inherits: false;
    initial-value: 0px;
  }

  @keyframes before {
    to {
      --large-before: 48px;
    }
  }

  @keyframes after {
    from {
      --large-after: 48px;
    }
  }

  [role='status'] {
    color: var(--text-2);
  }

  figcaption {
    flex: none;
    max-width: 760px;
    padding-top: 16px;
    overflow-wrap: anywhere;

    --offer: var(--text-1);
  }

  /* The question takes no room from the picture, so nothing jumps. */
  .roomy {
    min-height: 110px;
  }

  .small {
    margin-bottom: 8px;
    font-size: 13px;
    line-height: 18px;

    :global(button) {
      color: var(--text-1);
      font-weight: 500;
    }
  }

  :global([data-width='phone']) dialog {
    inset: 0;
    grid-template-rows: 56px minmax(0, 1fr);
    width: 100%;
    height: 100%;
    border-radius: 0;
    font-size: 16px;
    line-height: 25px;

    header {
      padding: 0 8px 0 18px;
    }

    header :is(a, button) {
      width: 44px;
      height: 44px;
    }

    figure {
      justify-content: safe center;
      padding: 0;
    }

    .roll > :global(:is(canvas, img)) {
      align-self: center;
      border: 1px solid var(--edge-strong);
      border-radius: 0;
      box-shadow: none;
    }

    .roll {
      width: 100%;
    }

    /* The sentence above it, or it would be a metre away. */
    .tall {
      flex-direction: column;
      justify-content: flex-start;
      gap: 0;

      .roll {
        flex: 1 1 0;
        height: auto;
        min-height: 0;

        > :global(:is(canvas, img)) {
          width: min(100%, var(--wide) * 1px);
          margin: 0 auto;
        }
      }

      figcaption {
        order: -1;
        flex: none;
        max-width: none;
        padding: 4px 18px 16px;
      }
    }

    [role='status'] {
      padding: 0 18px;
    }

    figcaption {
      padding: 18px 18px 40px;
    }

    .roomy {
      min-height: 0;
    }

    .roomy .taking {
      --above: 8px;

      min-height: 78px;
    }
  }
</style>
