<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Board } from './board/board';
  import type { LiveTogether } from './board/together.svelte';
  import Entry from './Entry.svelte';
  import Frame from './frame/Frame.svelte';
  import { swarmsOf } from './frame/swarm';
  import Leaving from './Leaving.svelte';
  import { isMarked, type Remembered, swarms } from './remembered';
  import { besideAll, type Go, goTo, type Page, pageAt, signInAt, type View } from './router';
  import { signOutOf, type SigningOut } from './signOut';
  import { silentBoard } from './silent';
  import type { Saving } from './unheard/saving.svelte';
  import AllWindow from './window/AllWindow.svelte';
  import { keyOf } from './window/choice.svelte';
  import type { Common } from './window/common.svelte';
  import AllNew from './writing/AllNew.svelte';

  type Props = {
    page: Extract<Page, { type: 'all' | 'newAmong' }>;
    together: LiveTogether;
    common: Common;
    saving: Saving;
    /** The swarm she was in last on this page. */
    last: string | null;
  };
  let { page, together, common, saving, last }: Props = $props();

  const FEED: View = { source: { type: 'swarm' }, words: '', item: null };

  const remembered = $derived.by(() => {
    // One that lets her in no more goes from the second when another tab signs out of it.
    void [together.boards, together.silent];
    return swarms();
  });
  const { boards } = $derived(together);

  /** Who may have lost the only copy of a password. The page does not wait for the answer. */
  const marked = untrack(() => swarms().filter((who) => isMarked(who, 'unsaved')));
  let isAnswered = $state(false);
  let asked = $state.raw<Remembered | null>(null);
  $effect.pre(() => {
    if (page.type !== 'all' || isAnswered || asked) return;
    // The door would come in place of what she is writing. It asks when she is here the next time.
    void boards;
    if (document.activeElement?.matches('input, textarea')) return;
    const isIn = ({ swarm, name }: Remembered) =>
      boards.some((board) => board.swarm === swarm && board.me === name);
    asked = marked.find((who) => isIn(who) && isMarked(who, 'unsaved')) ?? null;
  });
  function goOn(): void {
    isAnswered = true;
    asked = null;
  }
  $effect(() => {
    // Each page asks anew: another tab may have signed somebody else in.
    void page.type;
    if (!asked) together.standAt(null);
  });

  /** Her name at the foot of the side is the one in the swarm she was in last. */
  const at = $derived.by((): Board | null => {
    const board = boards.find(({ swarm }) => swarm === last) ?? boards[0];
    if (board) return board;
    const who = remembered.find(({ swarm }) => swarm === last) ?? remembered[0];
    const nobody = { offlineSince: null, waitsForTab: false };
    return who ? silentBoard({ swarm: who.swarm, ...nobody }, who.name) : null;
  });
  /** As the browser remembers it: while the page loads `at` is whoever is let in first. */
  const me = $derived(remembered.find(({ swarm }) => swarm === last)?.name ?? at?.me ?? '');
  const boardOf = (swarm: string) => boards.find((board) => board.swarm === swarm);
  const newsIn = (swarm: string) => boardOf(swarm)?.list(FEED.source, '').news ?? 0;
  const known = $derived(swarmsOf(remembered, together, newsIn));

  const view = $derived(page.type === 'all' ? { ...FEED, words: page.words } : null);
  const go: Go = ({ words }, history) => goTo(besideAll(words), history);
  /** Whoever presses a row in the side sees what its number counted. */
  function enter(address: URL): void {
    const next = pageAt(address);
    if (next.type === 'all') common.isPressed = true;
    const board = next.type === 'window' ? boardOf(next.swarm) : null;
    if (board && next.type === 'window') board.stood.pressed = keyOf(next.view);
  }

  const signOutOfThem = (swarms: string[]): SigningOut => ({
    swarms,
    isSeveral: remembered.length > 1,
    stake: () => together.stake(swarms),
    out,
  });
  const signOut = $derived(signOutOfThem(remembered.map(({ swarm }) => swarm)));
  async function out(swarm: string): Promise<boolean> {
    // Another tab may have signed in another name by the time of the answer.
    const who = together.whoIn(swarm);
    const isOut = await signOutOf(swarm);
    if (isOut && who) together.forget(who);
    return isOut;
  }

  const isWriting = $derived(page.type === 'newAmong');
  let stood = untrack(() => isWriting);
  // As in Swarm: what she pressed is gone with the page before.
  $effect(() => {
    if (isWriting === stood) return;
    stood = isWriting;
    if (document.activeElement === document.body)
      document.querySelector('h1')?.focus({ preventScroll: true });
  });

  // She stays as long as there is one left, also if another tab signs out.
  let left = '';
  $effect(() => {
    const [one] = remembered;
    if (one) left = one.swarm;
    else goTo(signInAt(left), 'replace');
  });
</script>

{#if asked}
  <Entry
    page={{ type: 'door', swarm: asked.swarm }}
    {together}
    onfound={() => {}}
    onanswered={goOn}
  />
{:else if at}
  <Frame
    {boards}
    {at}
    isCommon
    {view}
    isBare={isWriting}
    {go}
    onenter={enter}
    swarms={known}
    {signOut}
    renewing={null}
  >
    {#snippet children(room)}
      {#if page.type === 'newAmong'}
        <!-- Each time anew, also from the finished post. -->
        {#key page}
          <AllNew {together} {me} {room} open={page.open} sent={page.sent} />
        {/key}
      {:else}
        <AllWindow
          {together}
          {common}
          {at}
          {room}
          words={page.words}
          open={page.open}
          file={page.file}
          kept={page.kept}
          {saving}
          signOutFrom={(swarm) => signOutOfThem([swarm])}
        />
      {/if}
    {/snippet}
  </Frame>
  <Leaving {together} isTooOld={together.isTooOld} />
{/if}
