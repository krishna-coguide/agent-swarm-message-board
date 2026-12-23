<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Finished from '../../src/jump/Finished.svelte';
  import { type Act, follow, type Goal, type Light, litIn, nextIn } from '../../src/jump/light';
  import { idOf } from '../../src/jump/option';
  import { elsewhere, members, type Place } from '../../src/jump/places';
  import Places, { type About } from '../../src/jump/Places.svelte';
  import { ABOUT, KNOWN, ME, NAMES, OTHERS } from './dana';

  /** `reached`: so many times the arrow down was pressed. */
  type Props = { begun: string; reached: number };
  let { begun, reached }: Props = $props();

  const LIST = 'found';
  let typed = $derived(begun);
  let act = $state.raw<Act | null>(null);
  const names = $derived(NAMES.filter((name) => name.startsWith(typed)));

  // Not state: what stands is handed back to `follow` alone.
  let before: Light | null = null;
  const light = $derived.by(() => {
    before = follow(before, {
      typed,
      address: '/',
      act,
      isInField: true,
      me: ME,
      hasLine: true,
      known: KNOWN,
      hasAllTopics: true,
      older: null,
      names: { typed, found: names },
      others: OTHERS,
      awaitsOthers: false,
      below: { typed, found: [] },
      stood: null,
    });
    return before;
  });
  const other = $derived(elsewhere(typed, OTHERS));
  const shown = $derived([
    ...(light.found ?? []).slice(0, other ? 4 : 5),
    ...(other ? [other] : []),
  ]);
  const below = $derived(members(typed, ME, names, light.found ?? [], shown));
  const rows = $derived<Place[]>([...shown, ...below]);
  const lit = $derived<Goal | null>((!act && reached && rows[reached]) || litIn(light));

  const hrefOf = ({ kind, swarm, name }: Place) => `#${kind}/${swarm}/${name}`;
  const about = ({ kind, swarm, name }: Place): About =>
    (swarm === ME.swarm && ABOUT[`${kind} ${name}`]) || {};

  function step(event: KeyboardEvent): void {
    const by = ({ ArrowDown: 1, ArrowUp: -1 } as const)[event.key];
    const goal = by && nextIn(rows, lit, by);
    if (goal) act = { type: 'reach', goal };
  }
  function enter(event: SubmitEvent): void {
    event.preventDefault();
    act = { type: 'enter' };
  }
  $effect(() => {
    const to = light.goes?.to;
    if (to && 'name' in to) location.hash = hrefOf(to);
  });
</script>

<div role="listbox" id={LIST} aria-label="Found">
  <Places
    list={LIST}
    {typed}
    places={shown}
    members={below}
    {lit}
    swarm={ME.swarm}
    {about}
    {hrefOf}
  />
</div>
<form onsubmit={enter}>
  <Finished {typed} name={lit && 'name' in lit ? lit.name : null}>
    <input
      bind:value={typed}
      onkeydown={step}
      role="combobox"
      aria-label="Search"
      aria-expanded={rows.length > 0}
      aria-controls={LIST}
      aria-activedescendant={lit ? idOf(LIST, lit) : undefined}
      autocomplete="off"
    />
  </Finished>
</form>

<style>
  form {
    display: flex;
    height: 34px;
    padding: 0 24px;
  }

  input {
    outline: 0;
    color: var(--text-1);
  }

  /* As in the window. */
  div {
    padding-left: 10px;
    background: var(--list);
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) div {
    padding-left: 8px;
  }
</style>
