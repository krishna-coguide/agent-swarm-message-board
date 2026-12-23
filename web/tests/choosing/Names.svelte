<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { beside, choicesOf } from '../../src/feeds/choices';
  import Choosing, { optionOf } from '../../src/feeds/Choosing.svelte';
  import { isSame, NOTHING } from '../../src/feeds/parts';
  import type { Hand } from '../../src/feeds/smallLine';
  import { Tried } from '../../src/feeds/tried.svelte';
  import { setNow } from '../../src/parts/clock.svelte';
  import type { Follows } from '../../src/wire';
  import { following, members, NOW, rowsOf, topics } from './swarm';

  /** `holds`: the tests give the answers. `begun`: this name is marked. `long`: a topic like payments. */
  type Props = { holds: boolean; begun: string | null; long: string | null };
  let { holds, begun, long }: Props = $props();
  setNow(() => NOW);

  let typed = $state('');
  let hand = $state.raw<Hand | null>(null);
  let taken = $state.raw<Follows | null>(null);
  const wants = { ...NOTHING, topics: ['releases'] };
  const choices = $derived(
    choicesOf({
      me: 'dana',
      topics: topics.flatMap((topic) =>
        long !== null && topic.name === 'payments' ? [topic, { ...topic, name: long }] : [topic],
      ),
      following,
      heard: [],
      wants,
      typed,
      names: { typed, found: members.filter((name) => name.startsWith(typed)) },
    }) ?? { groups: [], fitsNothing: false, best: null },
  );
  const parts = $derived(choices.groups.flatMap((group) => group.parts));

  window.asked = new Map();
  const tried = new Tried(async (part, signal) => {
    const rows = rowsOf(part.topics[0] === long ? { ...part, topics: ['payments'] } : part);
    if (!holds) return rows;
    const [name = ''] = [...part.topics, ...part.authors];
    signal.addEventListener('abort', () => window.asked.delete(name));
    return new Promise((resolve) => window.asked.set(name, () => resolve(rows)));
  });

  const first = $derived(
    begun === null ? undefined : parts.find((part) => optionOf('names', part).endsWith(begun)),
  );
  const shown = $derived<Hand | null>(hand ?? (first ? { type: 'adds', part: first } : null));

  function step(event: KeyboardEvent): void {
    const by = ({ ArrowDown: 1, ArrowUp: -1 } as const)[event.key];
    const part = by && beside(choices.groups, shown, by);
    if (part) hand = { type: 'adds', part };
  }
</script>

<div class="rows">
  <Choosing
    list="names"
    groups={choices.groups}
    rowsOf={(part) => tried.rowsOf(part)}
    hand={shown}
    onpoint={(part) => (hand = part && { type: 'adds', part })}
    ontake={(part) => (taken = part)}
  />
</div>
<input
  bind:value={typed}
  onkeydown={step}
  role="combobox"
  aria-label="What you want to hear about"
  aria-expanded="true"
  aria-controls="names"
  aria-activedescendant={shown && shown.type !== 'ends' ? optionOf('names', shown.part) : undefined}
/>
<output>{parts.findIndex((part) => taken && isSame(part, taken))}</output>

<style>
  /* As in the window. */
  .rows {
    overflow: auto;
    height: 640px;
    padding-left: 10px;
    background: var(--list);
    scrollbar-width: none;
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) .rows {
    padding-left: 8px;
  }

  :global([data-width='phone']) .rows {
    padding-left: 0;
  }
</style>
