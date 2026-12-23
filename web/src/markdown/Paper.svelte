<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { flushSync } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { withHiddenShown } from '../parts/limits';
  import type { File } from '../wire';
  import { setAround } from './around';
  import Blocks from './Blocks.svelte';
  import { countInTree, mayHide } from './hidden';
  import { type Cutter, cutterOf, type Long } from './pieces';
  import Pieces from './Pieces.svelte';
  import { read } from './reader';
  import Safe from './Safe.svelte';
  import type { Block } from './tree';
  import { wordsOf } from './words';

  type Props = {
    text: string;
    swarm: string;
    /** Those of the post that this one belongs to: its pictures can be among them. */
    files: readonly File[];
    /** Its first heading, or null if there is none. Undefined until it is read. */
    title?: string | null;
    /** It is past a bound, or nobody can read it here. */
    onfail: () => void;
    /** What nobody sees is said where it stands. */
    isOpened?: boolean;
    /** How many characters stand in it that nobody sees and that do not belong there. */
    onhidden?: (count: number) => void;
  };
  let {
    text,
    swarm,
    files,
    title = $bindable(),
    onfail,
    isOpened = false,
    onhidden,
  }: Props = $props();

  setAround({
    get swarm() {
      return swarm;
    },
    get files() {
      return files;
    },
    get isOpened() {
      return isOpened;
    },
  });
  const names = $derived(files.map(({ name }) => name).join('\n'));

  // A browser that gets a megabyte at once stands still for many seconds. So it gets as much at a
  // time as it lays out in this time, and one can read what is there.
  const STEP_MS = 30;
  // Fewer at a time, and what every step costs takes all the time there is: the steps get smaller
  // and smaller and never end.
  const LEAST_BLOCKS = 16;
  const LEAST_PARTS = 64;

  /** What came in one step: some blocks, or one long block as far as it is there. */
  type Step = { blocks: Block[] } | { block: Long; pieces: Long[] };
  /** The last block is not all there: how far it is, and how much comes next. */
  type Growing = Cutter & { pieces: Long[]; from: number; size: number };
  let steps = $state.raw<Step[]>([]);
  let isWhole = $state(false);

  const drawn: Attachment<HTMLElement> = (element) => {
    const left = new AbortController();
    steps = [];
    isWhole = false;
    const question = {
      body: withHiddenShown(text),
      mentions: [],
      files: names ? names.split('\n') : [],
    };
    void draw(element, read({ ...question, isPaper: true }, left.signal), left.signal);
    return () => left.abort();
  };

  async function draw(
    element: HTMLElement,
    reading: Promise<Block[] | undefined>,
    left: AbortSignal,
  ): Promise<void> {
    const blocks = await reading;
    if (left.aborted) return;
    if (!blocks) return onfail();
    const heading = blocks.find(({ kind }) => kind === 'heading');
    title = heading ? wordsOf([heading]) : null;
    if (mayHide(text)) onhidden?.(countInTree({ blocks }));
    // Said already, as the title.
    const isSaid = ({ kind }: Block, at: number) =>
      kind === 'heading' && (at === 0 || (at === 1 && isFront(blocks[0])));
    const all = blocks.filter((block, at) => !isSaid(block, at));

    let at = 0;
    let size = LEAST_BLOCKS;
    let growing: Growing | null = null;
    while (at < all.length || growing) {
      await new Promise(requestAnimationFrame);
      if (left.aborted) return;
      const start = performance.now();
      if (growing) {
        const { block, pieces, from, size: count, cut }: Growing = growing;
        growing.pieces = [...pieces, cut(from, from + count)];
        show([...steps.slice(0, -1), { block, pieces: growing.pieces }], element);
        growing.from = from + count;
        growing.size = Math.max(LEAST_PARTS, sizeAfter(count, start));
        if (growing.from >= growing.count) growing = null;
        continue;
      }
      const cutter = cutterOf(all[at], LEAST_PARTS);
      if (cutter) {
        at += 1;
        const pieces = [cutter.cut(0, LEAST_PARTS)];
        show([...steps, { block: cutter.block, pieces }], element);
        growing = { ...cutter, pieces, from: LEAST_PARTS, size: LEAST_PARTS };
        continue;
      }
      let to = at + 1;
      while (to < all.length && to < at + size && !cutterOf(all[to], LEAST_PARTS)) to += 1;
      show([...steps, { blocks: all.slice(at, to) }], element);
      size = Math.max(LEAST_BLOCKS, sizeAfter(size, start));
      at = to;
    }
    isWhole = true;
  }

  const isFront = (block?: Block) => block?.kind === 'code' && block.isFront === true;

  function show(next: Step[], element: HTMLElement): void {
    flushSync(() => (steps = next));
    // Laid out now, so that the time it takes is known.
    element.getBoundingClientRect();
  }

  function sizeAfter(size: number, start: number): number {
    const took = performance.now() - start;
    return Math.min(size * 2, Math.round((size * STEP_MS) / took));
  }
</script>

<Safe aria-busy={!isWhole} data-opened={isOpened || null} {@attach drawn}>
  <!-- Each has a box of its own, or a browser lays out all of the text again with every step. -->
  {#each steps as step, at (at)}
    <div class="step">
      {#if 'blocks' in step}
        <Blocks blocks={step.blocks} />
      {:else}
        <Pieces block={step.block} pieces={step.pieces} />
      {/if}
    </div>
  {/each}
</Safe>
