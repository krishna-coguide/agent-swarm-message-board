<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Finished from '../../src/jump/Finished.svelte';
  import { actOf } from '../../src/jump/keys';
  import { type Act, follow, type Goal, isSameGoal, type Light, litIn } from '../../src/jump/light';
  import { idOf } from '../../src/jump/option';
  import { IN_WINDOW, type Place } from '../../src/jump/places';
  import Places, { type About } from '../../src/jump/Places.svelte';
  import { ABOUT, HERS, ME, PAGES, swarmsFor } from './dana';

  /** `reached`: so many times the arrow down was pressed. */
  type Props = { begun: string; reached: number };
  let { begun, reached }: Props = $props();

  const LIST = 'found';
  let typed = $derived(begun);
  let act = $state.raw<Act | null>(null);
  const swarms = $derived(swarmsFor(typed));

  // Not state: what stands is handed back to `follow` alone.
  let before: Light | null = null;
  const light = $derived.by(() => {
    before = follow(before, {
      typed,
      address: '/',
      act,
      asksAtOnce: false,
      isInField: true,
      hers: HERS,
      pages: PAGES,
      swarms,
      below: () => ({ typed, found: [] }),
      near: () => ({ typed, found: [] }),
      stood: null,
      isDue: false,
      round: 0,
      cut: IN_WINDOW,
    });
    return before;
  });
  const { shown, called } = $derived(light);
  const rows = $derived<Place[]>([...shown, ...(called ?? [])]);
  const lit = $derived<Goal | null>((!act && reached && rows[reached]) || litIn(light));

  const hrefOf = ({ kind, swarm, name }: Place) => `#${kind}/${swarm}/${name}`;
  const about = ({ kind, swarm, name }: Place): About =>
    (swarm === ME.swarm && ABOUT[`${kind} ${name}`]) || {};

  const optionOf = (goal: Goal) =>
    ({
      id: idOf(LIST, goal),
      role: 'option',
      'aria-selected': lit !== null && isSameGoal(goal, lit),
    }) as const;

  function press(event: KeyboardEvent): void {
    act = actOf(event, rows, lit) ?? act;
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
    {typed}
    places={shown}
    members={called ?? []}
    swarm={ME.swarm}
    {about}
    {hrefOf}
    {optionOf}
  />
</div>
<form onsubmit={enter}>
  <Finished {typed} name={lit && 'name' in lit ? lit.name : null}>
    <input
      bind:value={typed}
      onkeydown={press}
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
