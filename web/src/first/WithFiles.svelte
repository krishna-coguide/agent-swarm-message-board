<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import type { Board, Draft, Sent } from '../board/board';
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
    label: string;
    onsend: () => void;
    /** More files, while the line holds some. */
    onfiles: (chosen: File[], at?: number) => void;
  };
  let { board, on, draft, sent, isLocked, onwrite, people, label, onsend, onfiles }: Props =
    $props();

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
    field?.focus();
  }

  export function insert(at: number, words: string): void {
    field?.insert(at, words);
  }

  export async function enclose(chosen: File[], at?: number): Promise<void> {
    await field?.enclose(chosen, at);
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

<div class={{ files: true, ...isCut }} bind:this={box} {@attach watchEdges}>
  <Text
    bind:this={field}
    bind:text={() => sent?.call.body ?? draft.body, onwrite}
    uploads={sent?.uploads ?? board.uploads(on)}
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
    ontouch={() => {}}
    {onsend}
    {onfiles}
  />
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

  .files :global(.parts > div:not(.empty) + :is(.row, figure)) {
    margin-top: 12px;
  }

  .files :global(.beside) {
    margin-top: -5px;
  }

  .files :global(.empty:not(:focus-within)) {
    height: 0;
    margin: 0;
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
