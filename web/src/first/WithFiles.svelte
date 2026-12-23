<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { on as listen } from 'svelte/events';
  import type { Board, Draft, Sent } from '../board/board';
  import type { UploadState } from '../board/uploads.svelte';
  import { partsOf } from '../files/shown';
  import { joinPieces, splitPieces } from '../parts/fileLine';
  import { isWritingOutside } from '../parts/keys';
  import { isDrawn } from '../writing/Enclosure.svelte';
  import { readText } from '../writing/marks';
  import { remarksOn } from '../writing/remarks';
  import Text from '../writing/Text.svelte';
  import { followTold, Names } from '../writing/told.svelte';

  type Props = {
    board: Board;
    /** The post that is answered. */
    on: number;
    draft: Draft;
    /** On its way, or it may be. */
    sent: Sent | null;
    isLocked: boolean;
    onwrite: (text: string) => void;
    /** Offered after a bare `@`. */
    people: string[];
    /** The picture lies beside the sentence, and only her words stand in the line. */
    isApart: boolean;
    /** Around it. */
    lie: Attachment<HTMLElement>;
    /** How high the remarks below it are. */
    warned: number;
    label: string;
    onsend: () => void;
    /** More files, while the line holds some. */
    onfiles: (chosen: File[], at?: number) => void;
  };
  let {
    board,
    on,
    draft,
    sent,
    isLocked,
    onwrite,
    people,
    isApart,
    lie,
    warned = $bindable(),
    label,
    onsend,
    onfiles,
  }: Props = $props();

  const uploads = $derived(sent?.uploads ?? board.uploads(on));
  /** Beside the sentence what is to be said about one of them would be hidden with it. */
  const remarks = $derived(isApart ? remarksOn(uploads.list.map(({ upload }) => upload)) : []);
  /** In the order they are drawn, each once it is listed. */
  const lying = $derived(
    splitPieces(sent?.call.body ?? draft.body, uploads.names)
      .files.map(({ name }) => name)
      .filter((name) => uploads.list.some(({ upload }) => upload.name === name)),
  );
  /** What is seen of the first file, as long as nothing is written. A style would need `~ *` inside
   * `:has`, which Firefox and WebKit ask anew for everything that is drawn on the page. */
  const unsaid = $derived.by((): 'row' | 'picture' | 'name' | null => {
    const { texts, files } = splitPieces(draft.body, uploads.names);
    if (sent || !files.length || texts.some(Boolean) || files[0]?.words) return null;
    if (files.find(({ name }) => name === lying[0])?.words === null) return 'row';
    const first = uploads.list.find(({ upload }) => upload.name === lying[0]);
    return first && isDrawn(first.upload, first.state) ? 'picture' : 'name';
  });
  const names = untrack(() => new Names((call, signal) => board.ask(call, signal)));
  let field = $state<Text>();
  // Asks for each name once, so that it is drawn as one.
  followTold(names, () => ({
    title: '',
    named: field?.named() ?? [],
    beside: [],
    unfinished: field?.unfinished() ?? null,
  }));

  export function focus(): void {
    if (isApart) own()?.focus();
    else field?.focus();
  }

  export function insert(at: number, words: string): void {
    field?.insert(at, words);
  }

  /** Beside the sentence only the first file is seen, and one line, which stays hers. */
  function own(): HTMLTextAreaElement | undefined {
    const first = '.parts > figure:not(:is(figure, .row) ~ *) textarea';
    return [first, '.parts > div:not(.empty) textarea', '.parts > div textarea']
      .map((where) => box?.querySelector<HTMLTextAreaElement>(where))
      .find((area) => !!area);
  }

  function goOn(): void {
    const area = own();
    area?.focus();
    area?.setSelectionRange(area.value.length, area.value.length);
  }

  const IN_THE_WAY: UploadState[] = ['too_large', 'empty', 'gone', 'failed'];
  /** Those that hold her answer back until she does something about them, as the foot names them. */
  const blocking = () =>
    IN_THE_WAY.flatMap((state) => uploads.list.filter((one) => one.state === state)).map(
      ({ upload }) => upload.name,
    );
  /** Lies there in the place of the first. Set only when she presses something: a file can be gone
   * while she writes. */
  let front = $state<string | null>(null);
  const inFront = $derived(front !== null && lying.includes(front) ? front : lying[0]);

  /** She wants to send, and the first of these is in the way. */
  export function showBlocking(): void {
    front = blocking()[0] ?? null;
  }

  /** One is settled, and the next one takes its place. */
  const followPresses: Attachment<HTMLElement> = (box) => {
    const settle = async ({ type, target }: Event) => {
      if (!(target instanceof HTMLElement)) return;
      const name = target.closest('figure, .row')?.ariaLabel;
      const isTakenOut = target.closest('button')?.ariaLabel?.startsWith('Take out');
      // A field says `change` too, once she leaves it.
      const isAgain = type === 'change' && target.matches('[type=file]');
      if (!name || !(isTakenOut || isAgain)) return;
      await tick();
      front = blocking().find((other) => other !== name) ?? null;
      await tick();
      goOn();
    };
    // After what the button itself does.
    const stops = [listen(box, 'click', settle), listen(box, 'change', settle)];
    return () => stops.forEach((stop) => stop());
  };

  /** Which one is seen. The words in the line stay those of the first. */
  const mark: Attachment<HTMLElement> = (box) => {
    const at = lying.findIndex((name) => name === inFront);
    const isGone = (part: HTMLElement) =>
      part.matches('.row') ? part.querySelector('.again') : !part.querySelector('.picture');
    const parts = box.querySelectorAll<HTMLElement>('.parts > :is(figure, .row)');
    for (const [nth, part] of parts.entries()) {
      if (nth !== at) delete part.dataset.front;
      // Nothing lies there any more, there is only its name.
      else if (isGone(part)) part.dataset.front = 'name';
      else part.dataset.front = part.matches('.row') ? 'row' : 'picture';
      // Where it gets tight the size goes, and only then the name is cut.
      delete part.dataset.tight;
      if (part.scrollWidth > part.clientWidth) part.dataset.tight = '';
    }
  };

  /** The next picture lies there once she has taken out the one before, and gets its words. */
  function write(text: string): void {
    const next = isApart ? besideFirst(text) : text;
    onwrite(next);
    if (next !== text) void tick().then(goOn);
  }

  function besideFirst(text: string): string {
    const { texts, files } = splitPieces(text, uploads.names);
    const [words = '', ...below] = texts;
    const [first, ...others] = files;
    const isPlain = words !== '' && !words.includes('\n') && !readText(words).names.length;
    if (!isPlain || first?.words !== '') return text;
    return joinPieces({ texts: ['', ...below], files: [{ ...first, words }, ...others] });
  }

  export async function enclose(chosen: File[], at?: number): Promise<void> {
    const isFirst = uploads.names.length === 0;
    // Side by side one cannot aim, and in front of the first it would take her words out of sight.
    await field?.enclose(chosen, isApart && !isFirst ? draft.body.length : at);
    // The caret goes to the new one, which waits out of sight.
    const isThere = own() === document.activeElement;
    if (isApart && !isThere && !(box && isWritingOutside(box))) goOn();
    // Or she would write the words for another one.
    const line = box?.querySelector(':focus')?.closest('.parts > *');
    // Between the two stands what is remarked about the file.
    const file = line?.previousElementSibling?.previousElementSibling;
    if (file?.matches('.row')) file.scrollIntoView({ block: 'nearest' });
    line?.scrollIntoView({ block: 'nearest' });
  }

  let box = $state<HTMLElement>();
  /** Something goes on above or below what is seen. */
  let isCut = $state({ above: false, below: false });
  const EDGE_PX = 12;
  const watchEdges: Attachment<HTMLElement> = (box) => {
    const look = () => {
      const { scrollTop, scrollHeight, clientHeight } = box;
      const left = scrollHeight - clientHeight - scrollTop;
      isCut = { above: scrollTop > EDGE_PX, below: left > EDGE_PX };
    };
    const watch = new ResizeObserver(look);
    for (const part of box.children) watch.observe(part);
    box.addEventListener('scroll', look);
    return () => {
      watch.disconnect();
      box.removeEventListener('scroll', look);
    };
  };
</script>

{#snippet name(name: string)}
  {const [stem, ending] = $derived(partsOf(name))}
  <span class="name"><span>{stem}</span>{ending}</span>
{/snippet}

{const more = $derived((sent?.call ?? draft).files.length - 1)}
<div
  class={{ files: true, apart: isApart, bare: unsaid === 'row', ...(!isApart && isCut) }}
  bind:this={box}
  {@attach watchEdges}
  {@attach mark}
  {@attach isApart && followPresses}
  {@attach isApart && lie}
>
  <!-- Beside a picture the line asks what it shows. -->
  {#if isApart && unsaid && unsaid !== 'picture'}
    <span class="says" aria-hidden="true">{label}</span>
  {/if}
  <Text
    bind:this={field}
    bind:text={() => sent?.call.body ?? draft.body, write}
    {uploads}
    swarm={board.swarm}
    {label}
    note={null}
    isNoteBehind
    people={() => people}
    find={names.find}
    known={(name) => names.exists(name) === true}
    reading={false}
    {isLocked}
    isStuck={board.offlineSince !== null || board.uploads(on).isCrowdedOut}
    isSaidBeside
    {isApart}
    ontouch={() => {}}
    {onsend}
    {onfiles}
  />
  {#if isApart && more > 0}<p class="more">{more} more</p>{/if}
  {#if isApart}
    <div class="remarks" role="status" bind:offsetHeight={warned}>
      {#each remarks as { words, names } (words)}
        {const [first = '', second] = $derived(names)}
        <p>
          {#if first !== inFront || second}
            {@render name(first)}{#if second && names.length === 2}&nbsp;and&nbsp;{@render name(
                second,
              )}{:else if second}&nbsp;and {names.length - 1} more{/if}:
          {/if}
          {words}
        </p>
      {/each}
    </div>
  {/if}
</div>

<style>
  .files {
    --picture-width: 195px;
    --picture-height: 102px;
    --file-above: 0px;
    --file-below: 8px;
    --file-facts: flex-start;
    --text-body: var(--text-1);

    grid-column: 1 / -1;
    overflow-y: auto;
    /* The last 16 are only air as long as it holds one. */
    height: 120px;
    /* Room for the edge of the picture, and for the line beside a list. */
    margin: 0 0 -1px -10px;
    padding: 1px 1px 0 10px;
    font-size: 17px;
    line-height: 28px;
    scrollbar-width: thin;
  }

  .above,
  .below {
    --above: 0px;
    --below: 0px;

    mask-image: linear-gradient(
      transparent,
      #000 var(--above),
      #000 calc(100% - var(--below)),
      transparent
    );
  }

  .above {
    --above: 24px;
  }

  .below {
    --below: 24px;
  }

  .files:not(.apart) :global(.parts > div:not(.empty) + :is(.row, figure)) {
    margin-top: 12px;
  }

  .files :global(.beside) {
    margin-top: -5px;
  }

  .files :global(.empty:not(:focus-within)) {
    height: 0;
    margin: 0;
  }

  /* One that is gone lies nowhere: there is only its name, as of a picture. */
  .files :global(.row:has(.again)) {
    gap: 0;
    height: 18px;
    padding: 0;
    box-shadow: none;
    font-size: 13px;
    line-height: 18px;

    :global {
      > svg {
        display: none;
      }

      .name {
        flex: none;
        font-weight: 400;
      }

      .size::before {
        content: ', ';
        white-space: pre;
      }

      .actions {
        gap: 12px;
        margin-left: 12px;
      }
    }

    &:global([data-tight]) {
      :global(.name) {
        flex: 0 1 auto;
      }

      :global(.size) {
        display: none;
      }
    }
  }

  /* One of them lies there: the first, or the one that is in the way. */
  .apart {
    --picture-width: 240px;
    /* More than two lines below it need some of its height: the table keeps its own. */
    --picture-height: calc(126px - var(--short));
    /* It is her line, which stays. */
    --unsaid: auto;

    grid-column: 1;
    height: auto;
    max-height: 168px;
    margin: 0;
    padding: 8px 0;
    line-height: 24px;

    /* As long as nothing is written her line is the one above it. */
    &.bare :global(.parts > .empty:first-child) {
      height: auto;
    }

    .says {
      position: absolute;
      color: var(--text-3);
      pointer-events: none;
    }

    .more,
    :global(:is(.picture, .row, .beside > p)) {
      position: absolute;
      top: 36px;
      left: var(--hers);
    }

    :global(:is(.row, .beside > p)) {
      width: 240px;
    }

    :global(.row:has(.again)) {
      width: 262px;
      height: 18px;
      font-size: 13px;
    }

    .more {
      margin-left: 240px;
      translate: -100%;
      color: var(--text-3);
      font-size: 13px;
      line-height: 18px;
    }

    .more,
    :global(.beside > p) {
      top: calc(169px - var(--short));
    }

    :global([data-front='name'] .beside > p) {
      top: 36px;
    }

    /* Without a picture it stands below what is said of them. */
    &:has(:global(:is([data-front='row'], [data-front='name']))) .more {
      top: calc(var(--below-hers) + max(36px, var(--warned)) + 6px);
      margin-left: 0;
      translate: none;
    }

    .remarks {
      position: absolute;
      top: var(--below-hers);
      left: var(--hers);
      width: 240px;
      color: var(--text-1);
      font-size: 13px;
      line-height: 18px;
      overflow-wrap: anywhere;
    }

    .name {
      display: inline-flex;
      max-width: 110px;
      vertical-align: bottom;
      white-space: pre;

      > span {
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }

    :global {
      .parts {
        position: static;
      }

      figure,
      .beside {
        display: contents;
      }

      .picture,
      .row {
        animation: appear 0.3s;
      }

      .row {
        height: 40px;
        margin: 0;
        font-size: 14px;
      }

      figure:not(:has(.picture)) .asks {
        visibility: hidden;
      }

      .row:not([data-front]),
      figure:not([data-front]) :is(.picture, .beside > p),
      :is(figure, .row) ~ figure .field,
      .parts > .remarks,
      .beside > p ~ p {
        display: none;
      }

      button {
        color: var(--text-1);
      }
    }
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }

  :global([data-width='phone']) .files {
    --file-gap: 14px;
    --picture-width: 138px;
    --picture-height: 72px;

    height: auto;
    min-height: 98px;
    max-height: 116px;
    line-height: 24px;
  }
</style>
