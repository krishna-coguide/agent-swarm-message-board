<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board } from '../board/board';
  import Birds from './Birds.svelte';
  import type { Morning } from './morning.svelte';
  import { syllablesIn } from './syllables';
  import Table from './Table.svelte';

  let { board, morning, isPhone }: { board: Board; morning: Morning; isPhone: boolean } = $props();

  // What the table takes of the room, for the birds: they must not move with every line of text.
  const TABLE = { empty: 172, said: 248, phone: 191 };

  let width = $state(0);
  let height = $state(0);

  const speaker = $derived(morning.on === null ? null : (morning.said.at(-1)?.author ?? null));
  const taken = $derived.by(() => {
    if (isPhone) return TABLE.phone;
    return speaker ? TABLE.said : TABLE.empty;
  });
  const space = $derived({ width, height, free: height - taken, isPhone });
  /** What stands in the line counts for the reader, also on its way, or her beak would say it again
   * when it is stored. */
  function syllablesOf(name: string): number {
    const own = morning.said
      .filter(({ author }) => author === name)
      .map(({ kind, body }) => (kind.type === 'post' ? kind.title : body));
    if (name === board.me) own.push(morning.line);
    return own.reduce((sum, words) => sum + syllablesIn(words), 0);
  }

  // Two minutes without a key, a pointer or a word, and they fall asleep.
  const PATIENCE_MS = 120_000;
  let isAsleep = $state(false);
  let timer = 0;

  function stir(): void {
    isAsleep = false;
    clearTimeout(timer);
    timer = window.setTimeout(() => (isAsleep = true), PATIENCE_MS);
  }

  $effect(() => {
    void [morning.birds.length, morning.said.length];
    stir();
    return () => clearTimeout(timer);
  });

  $effect(() => morning.letIn());
  let visibility = $state<DocumentVisibilityState>();
  // It stands large before her, so it is no news in her inbox.
  $effect(() => {
    const now = morning.said.at(-1);
    if (visibility === 'visible' && morning.on !== null && now) untrack(() => board.markRead(now));
  });
</script>

<svelte:document bind:visibilityState={visibility} />
<svelte:window onkeydowncapture={stir} onpointerdowncapture={stir} onpointermove={stir} />

<section aria-label="First morning" bind:clientWidth={width} bind:clientHeight={height}>
  {#if width && height}
    <div class="birds">
      <!-- She looks at her words, also while they are on their way. -->
      <Birds
        names={morning.birds}
        {space}
        {speaker}
        writer={morning.line ? board.me : null}
        {syllablesOf}
        {isAsleep}
      />
      <div class={{ veil: true, asleep: isAsleep }}></div>
    </div>
  {/if}
  <Table {board} {morning} {width} {isPhone} />
</section>

<style>
  section {
    position: relative;
    container-type: inline-size;
    border-radius: 12px;
    background: var(--ground);
    box-shadow: var(--float);
  }

  .birds {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: inherit;
  }

  :global([data-width='phone']) section {
    border-radius: 0;
    box-shadow: none;
  }

  /* Their light goes down slowly and is back at once. */
  .veil {
    position: absolute;
    inset: 0;
    background: var(--ground);
    opacity: 0;
    transition: opacity 0.3s;

    &.asleep {
      opacity: 0.5;
      transition: opacity 2.6s cubic-bezier(0.65, 0, 0.35, 1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .veil,
    .veil.asleep {
      transition: none;
    }
  }
</style>
