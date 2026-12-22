<script lang="ts">
  import Icon from '../parts/Icon.svelte';
  import { lay } from '../parts/over';
  import { onGround } from './ground';
  import type { Motion } from './motion.svelte';
  import Play from './Play.svelte';
  import { getOwner, lineOf, type Shown } from './shown';
  import Still from './Still.svelte';
  import Taking from './Taking.svelte';

  type Props = {
    shown: Shown;
    /** Null if it does not move. */
    motion: Motion | null;
    /** By how many pictures. */
    step: (by: 1 | -1) => void;
    author?: string;
    readAgain?: () => void;
    onclose: () => void;
  };
  let { shown, motion, step, author, readAgain, onclose }: Props = $props();

  const owner = getOwner();
  const size = $derived(shown.file.kind.type === 'picture' ? shown.file.kind : null);
  let lost = $state<string | null>(null);
  const isLost = $derived(lost === shown.address || motion?.isLost);
  const canRun = $derived(motion && !motion.source && !isLost);
  // It covers the list and the post, and the side stays.
  let room = $state.raw<DOMRect>();
  let dialog: HTMLDialogElement;
  let close: HTMLButtonElement;

  function open(element: HTMLDialogElement) {
    dialog = element;
    measure();
    element.showModal();
    close.focus();
    const lift = lay(() => element.close());
    return () => {
      lift();
      // Whoever drew it can take it away too.
      onclose();
    };
  }

  // What had the focus may have gone with the picture before.
  $effect(() => {
    void [shown, isLost];
    if (!dialog.contains(document.activeElement)) close.focus();
  });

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
    if (event.key === 'ArrowRight') step(1);
    if (event.key === 'ArrowLeft') step(-1);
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
  onclick={pressBeside}
  style:--x="{room?.x}px"
  style:--y="{room?.y}px"
  style:--width="{room?.width}px"
  style:--height="{room?.height}px"
>
  <header>
    {#if author}<b>{author}</b>{/if}
    {#if shown.file.state === 'there'}
      <span>{shown.file.name}</span>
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
  <figure style:--wide={size?.width} style:--high={size?.height}>
    {#if isLost}
      <p role="status">This picture did not load.</p>
    {:else if motion && size}
      <Still {motion} width={size.width} height={size.height} alt="" />
    {:else}
      <img src={shown.address} alt="" onerror={lose} {@attach onGround(shown.file.name)} />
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
      white-space: nowrap;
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
  figure > :global(canvas),
  figure > img {
    flex: 0 1 auto;
    min-height: min(50cqh, var(--high) * 1px, 100cqw * var(--high) / var(--wide));
    max-width: min(100%, var(--wide) * 1px);
    border-radius: 10px;
    box-shadow: 0 0 0 1px var(--edge-strong);
    object-fit: contain;
    object-position: left top;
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

    figure > :global(canvas),
    figure > img {
      align-self: center;
      border-radius: 0;
      box-shadow: none;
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
