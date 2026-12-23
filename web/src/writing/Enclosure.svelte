<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script module lang="ts">
  const isOnTheWay = (state: UploadState) => state === 'waiting' || state === 'sending';
  const isKept = (state: UploadState) => isOnTheWay(state) || state === 'there';

  /** A picture from her own machine is seen in any case. */
  export const isDrawn = ({ source, hash }: Pick<Upload, 'source' | 'hash'>, state: UploadState) =>
    source !== null || (hash !== null && isKept(state));
</script>

<script lang="ts">
  import { flushSync, type Snippet, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import type { Upload, UploadState } from '../board/uploads.svelte';
  import { groundOf, onGround } from '../files/ground';
  import { addressOf, isVeryTall, partsOf, sizeOf } from '../files/shown';
  import type { FileLine } from '../parts/fileLine';
  import Icon from '../parts/Icon.svelte';
  import { remarkOn } from './remarks';

  type Props = {
    file: FileLine;
    upload: Pick<Upload, 'size' | 'sent' | 'source' | 'hash' | 'kind' | 'remarks'>;
    state: UploadState;
    /** The swarm from which it can be shown. */
    home: string | null;
    /** False: the text goes nowhere yet, so the file waits for nothing that would have to be said. */
    isPlaced: boolean;
    /** Another row stands below it. */
    goesOn: boolean;
    /** It lies in what is selected. */
    isMarked: boolean;
    isLocked: boolean;
    isStuck: boolean;
    /** The field for what the picture shows. */
    words: Snippet;
    takeOut: () => void;
    /** The same file once more: the server has it no longer. */
    again: (file: File) => void;
  };
  let {
    file,
    upload,
    state: status,
    home,
    isPlaced,
    goesOn,
    isMarked,
    isLocked,
    isStuck,
    words,
    takeOut,
    again,
  }: Props = $props();

  const isOnItsWay = $derived(isPlaced && isOnTheWay(status));
  const isIn = $derived(isKept(status));
  const isPicture = $derived(file.words !== null);
  const size = $derived.by(() => {
    if (isOnItsWay) return sentOf(upload.sent, upload.size);
    // Beside the limit, or it would read "25 MB is too large. At most 25 MB."
    if (status === 'too_large')
      return `${(Math.ceil((upload.size / 1024 ** 2) * 10) / 10).toFixed(1)} MB`;
    return sizeOf(upload.size);
  });
  const [stem, ending] = $derived(partsOf(file.name));
  let drawn = $state.raw<{ width: number; height: number } | null>(null);
  /** Mostly known before it is drawn. */
  const shape = $derived(drawn ?? (upload.kind?.type === 'picture' ? upload.kind : null));

  /** Both in the unit of the whole: 7 of 18 MB. */
  function sentOf(sent: number, size: number): string {
    const whole = sizeOf(size);
    const [number = '', unit] = whole.split(' ');
    const part = (Number(number) * sent) / size;
    return `${number.includes('.') ? part.toFixed(1) : Math.floor(part)} of ${number} ${unit}`;
  }

  /** The widest that will stand there before it is up, so that 'Take out' does not move under her hand.
   * It stays until the row is made anew. */
  const widest = untrack(() => (isOnItsWay ? `, ${sentOf(upload.size, upload.size)}` : undefined));

  let input = $state.raw<HTMLInputElement>();

  /** The list of files is made anew with each letter and with each part that goes up, and whatever is
   * read through `upload` and `file` counts as changed then. Only another picture may start the
   * drawing again: a large one takes a slow machine long. */
  const source = $derived(upload.source);
  const name = $derived(file.name);

  /** No place shows one wider. */
  const WIDEST_PX = 320;

  /** From her own machine, before anything has gone up. Our policy takes no address of a blob, so it
   * is drawn. Once more only if it is shown wider than it was drawn, as once a phone is turned. */
  function draw(source: Blob): Attachment<HTMLCanvasElement> {
    return (canvas) => {
      let isGone = false;
      // One that waits behind another file has no width, and is there at once when its turn comes.
      const widthOf = (width: number) =>
        Math.round(Math.min(width, (canvas.clientWidth || WIDEST_PX) * devicePixelRatio));
      const watch = new ResizeObserver(() => {
        if (!canvas.clientWidth || widthOf(drawn?.width ?? 0) <= canvas.width) return;
        watch.disconnect();
        paint();
      });
      const paint = () =>
        void createImageBitmap(source).then(
          (picture) => {
            if (!isGone) {
              const { width, height } = picture;
              flushSync(() => (drawn = { width, height }));
              canvas.width = widthOf(width);
              canvas.height = Math.round((canvas.width * height) / width);
              const pen = canvas.getContext('2d');
              if (pen) pen.imageSmoothingQuality = 'high';
              pen?.drawImage(picture, 0, 0, canvas.width, canvas.height);
              canvas.style.background = groundOf(picture);
              // It also calls at once, so what has changed meanwhile is not missed.
              watch.observe(canvas);
            }
            picture.close();
          },
          // Changed on the disk meanwhile: the state says so.
          () => {},
        );
      paint();
      return () => {
        isGone = true;
        watch.disconnect();
      };
    };
  }
</script>

{#snippet facts()}
  <span class={{ name: true, dim: !isIn || (isOnItsWay && isStuck) }} title={stem + ending}>
    <span>{stem}</span>{ending}
  </span>
{/snippet}

{#snippet actions()}
  {#if (status === 'gone' || status === 'failed') && !isLocked}
    <button type="button" class="again" onclick={() => input?.click()}>Add it again</button>
    <input
      bind:this={input}
      type="file"
      hidden
      onchange={({ currentTarget: { files } }) => files?.[0] && again(files[0])}
    />
  {/if}
  {#if !isLocked}
    <button type="button" aria-label="Take out {file.name}" onclick={takeOut}>Take out</button>
  {/if}
{/snippet}

{#snippet way()}
  {#if isOnItsWay}
    <span class="way" style:width="{(100 * upload.sent) / upload.size}%"></span>
  {/if}
{/snippet}

{#snippet remarks()}
  {#each upload.remarks as remark (remark)}<p>{remarkOn(remark)}</p>{/each}
{/snippet}

{#if isPicture}
  <figure class={{ marked: isMarked }} aria-label={file.name}>
    {#if isDrawn(upload, status)}
      <div
        class={{ picture: true, begins: shape && isVeryTall(shape) }}
        style:--wide={shape?.width}
        style:--high={shape?.height}
      >
        {#if source}
          <canvas {@attach draw(source)}></canvas>
        {:else if upload.hash && home !== null}
          <img src={addressOf(home, { file: upload.hash })} alt="" {@attach onGround(name)} />
        {/if}
        {@render way()}
      </div>
    {/if}
    <div class="beside">
      {@render words()}
      <p>
        <span class={{ facts: true, sized: status === 'too_large' }}>
          {@render facts()}<span class="size" data-widest={widest}>, {size}</span>
        </span>
        {@render actions()}
      </p>
      {@render remarks()}
    </div>
  </figure>
{:else}
  <div class={{ row: true, marked: isMarked }} role="group" aria-label={file.name}>
    <Icon name="leaf" />
    {@render facts()}
    <span class="size">{size}</span>
    <span class="actions">{@render actions()}</span>
    {@render way()}
  </div>
  <div class={{ remarks: true, on: goesOn }}>{@render remarks()}</div>
{/if}

<style>
  figure {
    display: flex;
    gap: var(--file-gap, 20px);
    margin: var(--file-above, 14px) 0 var(--file-below, 16px);
  }

  .picture {
    position: relative;
    flex: none;
    align-self: start;
    overflow: hidden;
    width: var(--print);
    aspect-ratio: var(--wide, 320) / var(--high, 176);
    border-radius: 8px;
  }

  /* As once it is posted. Never larger than it is. */
  .picture:not(.begins) {
    --print: min(
      var(--wide, 320) * 1px,
      var(--picture-width, 320px),
      var(--picture-height, 220px) * var(--wide, 320) / var(--high, 176)
    );

    box-shadow: 0 0 0 1px var(--edge-strong);
  }

  canvas,
  img {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: inherit;
  }

  .beside {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    margin-top: -3px;

    p {
      display: flex;
      gap: 12px;
      justify-content: var(--file-facts, space-between);
    }

    /* Where both have no room the size goes to a second line, which nobody sees, before the name gets
       shorter. Not if it is what is wrong. */
    .facts {
      display: flex;
      flex-wrap: wrap;
      min-width: 0;
      height: 18px;
      overflow: hidden;
      white-space: pre;
    }

    .sized {
      flex-wrap: nowrap;
    }

    /* On a narrow phone the question takes two lines. */
    :global(.asks) {
      white-space: normal;
    }

    /* The words at its upper edge, the small line at its lower one. */
    > :global(:first-child) {
      margin-bottom: auto;
    }
  }

  p {
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  button {
    position: relative;
    flex: none;
    color: var(--text-2);
    font-size: 13px;
    font-weight: 500;
    line-height: 18px;

    /* Room for a finger. */
    &::after {
      position: absolute;
      inset: -9px -8px;
      content: '';
    }

    &:hover {
      color: var(--text-1);
    }
  }

  .again {
    color: var(--text-1);
  }

  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: 400px;
    height: 42px;
    margin: var(--file-above, 12px) 0 var(--file-below, 14px);
    padding: 0 14px 0 12px;
    overflow: hidden;
    border-radius: 9px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-3);
    font-size: 15px;
    line-height: 20px;
    white-space: nowrap;

    .name {
      color: var(--text-1);
      font-weight: 500;
    }

    .dim {
      color: var(--text-3);
    }
  }

  .name {
    display: flex;
    min-width: 0;
    white-space: pre;

    > span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .size {
    flex: none;
    font-size: 13px;
  }

  .size[data-widest] {
    font-variant-numeric: tabular-nums;

    &::after {
      display: block;
      height: 0;
      visibility: hidden;
      content: attr(data-widest);
    }
  }

  .actions {
    display: flex;
    flex: none;
    gap: 16px;
    margin-left: auto;
  }

  /* It belongs to its own row: 6 below that one, 18 above the next. */
  .remarks:not(:empty) {
    margin: calc(6px - var(--file-below, 14px)) 0 14px;

    &.on {
      margin-bottom: var(--remarks-below, 26px);
    }
  }

  .way {
    position: absolute;
    bottom: 0;
    left: 0;
    height: 2px;
    background: var(--text-1);
  }

  :global([data-size='phone']) figure {
    --file-above: 8px;
    --file-gap: 14px;
    --picture-width: 140px;
    --picture-height: 110px;

    .beside > :global(:first-child) {
      margin-bottom: 0;
    }
  }

  /* 44 for a finger. More of it lies below, where room is left for it, than over her words. */
  :global(:is([data-size='phone'], [data-width='phone'])) {
    figure {
      margin-bottom: 23px;
    }

    button::after {
      inset: -6px -8px -20px;
    }

    .row {
      height: 44px;

      button::after {
        inset-block: -13px;
      }
    }
  }

  .marked:is(.row),
  .marked .picture {
    box-shadow: 0 0 0 2px var(--ring);
  }
</style>
