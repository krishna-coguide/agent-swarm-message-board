<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import type { Remark } from '../board/place';
  import type { Upload, UploadState } from '../board/uploads.svelte';
  import { groundOf, onGround } from '../files/ground';
  import { addressOf, endingOf, sizeOf } from '../files/shown';
  import type { FileLine } from '../parts/fileLine';
  import Icon from '../parts/Icon.svelte';

  const REMARKS: Record<Remark, string> = {
    stands_still: 'This will not move once it is posted.',
    too_large:
      'This is too large to show here, so it can only be saved. At half the width it would show.',
    far_too_large:
      'This is too large to show here, so it can only be saved. A smaller picture would show.',
    only_saved: "This can't be shown here, only saved.",
    photo_may_tell: 'This photo may say where it was taken.',
    film_may_tell: 'This film may say where it was taken.',
    film_lost: 'Without its film.',
  };

  type Props = {
    file: FileLine;
    upload: Pick<Upload, 'size' | 'sent' | 'source' | 'hash' | 'kind' | 'remarks'>;
    state: UploadState;
    swarm: string;
    /** It lies in what is selected. */
    isMarked: boolean;
    isLocked: boolean;
    isOffline: boolean;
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
    swarm,
    isMarked,
    isLocked,
    isOffline,
    words,
    takeOut,
    again,
  }: Props = $props();

  const isOnItsWay = $derived(status === 'waiting' || status === 'sending');
  const isIn = $derived(isOnItsWay || status === 'there');
  const isPicture = $derived(file.words !== null);
  const size = $derived.by(() => {
    if (isOnItsWay) return sentOf(upload.sent, upload.size);
    // Beside the limit, or it would read "25 MB is too large. At most 25 MB."
    if (status === 'too_large')
      return `${(Math.ceil((upload.size / 1024 ** 2) * 10) / 10).toFixed(1)} MB`;
    return sizeOf(upload.size);
  });
  /** What it is is said by its ending, so a long name is cut off before it. */
  const ending = $derived(endingOf(file.name));
  /** Its shape is known before it is drawn. */
  const shape = $derived(upload.kind?.type === 'picture' ? upload.kind : null);

  /** Both in the unit of the whole: 7 of 18 MB. */
  function sentOf(sent: number, size: number): string {
    const whole = sizeOf(size);
    const [number = '', unit] = whole.split(' ');
    const part = (Number(number) * sent) / size;
    return `${number.includes('.') ? part.toFixed(1) : Math.floor(part)} of ${number} ${unit}`;
  }

  let input = $state.raw<HTMLInputElement>();

  /** From her own machine, before anything has gone up. Our policy takes no address of a blob, so it
   * is drawn. */
  function draw(source: Blob): Attachment<HTMLCanvasElement> {
    return (canvas) => {
      let isGone = false;
      createImageBitmap(source).then(
        (picture) => {
          if (!isGone) {
            const { width, height } = picture;
            canvas.style.setProperty('--wide', String(width));
            canvas.style.setProperty('--high', String(height));
            const scale = Math.min(1, (canvas.clientWidth * devicePixelRatio) / width);
            canvas.width = Math.round(width * scale);
            canvas.height = Math.round(height * scale);
            const pen = canvas.getContext('2d');
            if (pen) pen.imageSmoothingQuality = 'high';
            pen?.drawImage(picture, 0, 0, canvas.width, canvas.height);
            canvas.style.background = groundOf(picture);
          }
          picture.close();
        },
        // Changed on the disk meanwhile: the state says so.
        () => {},
      );
      return () => (isGone = true);
    };
  }
</script>

{#snippet facts()}
  <span class={{ name: true, dim: !isIn || (isOnItsWay && isOffline) }} title={file.name}>
    <span>{file.name.slice(0, file.name.length - ending.length)}</span>{ending}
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
  {#each upload.remarks as remark (remark)}<p>{REMARKS[remark]}</p>{/each}
{/snippet}

{#if isPicture}
  <figure class={{ marked: isMarked }} aria-label={file.name}>
    {#if upload.source || (upload.hash && isIn)}
      <div class="picture" style:--wide={shape?.width} style:--high={shape?.height}>
        {#if upload.source}
          <canvas {@attach draw(upload.source)}></canvas>
        {:else if upload.hash}
          <img src={addressOf(swarm, { file: upload.hash })} alt="" {@attach onGround(file.name)} />
        {/if}
        {@render way()}
      </div>
    {/if}
    <div class="beside">
      {@render words()}
      <p>
        <span class={{ facts: true, sized: status === 'too_large' }}>
          {@render facts()}<span class="size">, {size}</span>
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
  <div class="remarks">{@render remarks()}</div>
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
    border-radius: 8px;
    box-shadow: 0 0 0 1px var(--edge-strong);
  }

  /* As once it is posted. Never larger than it is. */
  canvas {
    display: block;
    width: min(
      var(--wide, 320) * 1px,
      var(--picture-width, 320px),
      var(--picture-height, 220px) * var(--wide, 320) / var(--high, 176)
    );
    aspect-ratio: var(--wide, 320) / var(--high, 176);
  }

  img {
    display: block;
    max-width: var(--picture-width, 320px);
    max-height: var(--picture-height, 220px);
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

  .actions {
    display: flex;
    flex: none;
    gap: 16px;
    margin-left: auto;
  }

  /* It belongs to its own row: 6 below that one, 18 above the next. */
  .remarks:not(:empty) {
    margin: calc(6px - var(--file-below, 14px)) 0 14px;

    &:has(+ :global(.between)) {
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
