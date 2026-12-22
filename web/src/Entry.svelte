<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { flushSync, onMount, untrack } from 'svelte';
  import { LiveSession } from './board/session.svelte';
  import Door from './door/Door.svelte';
  import { whoIsHere } from './door/doors';
  import { Renewal } from './door/renewal';
  import type { Renewed } from './door/visit.svelte';
  import { Morning } from './first/morning.svelte';
  import type { Seat } from './first/seat';
  import { FILE_GONE } from './markdown/reader';
  import { clearOver, lay } from './parts/over';
  import { isMarked, mark, onForgotten, openedLast, swarms } from './remembered';
  import { addressOf, goTo, type Page, signInAt, type View } from './router';
  import Swarm from './Swarm.svelte';
  import Updated from './Updated.svelte';

  type Props = {
    page: Exclude<Page, { type: 'unknown' }>;
    /** At `/enter`, once the key has said which swarm it opens. */
    onfound: (swarm: string) => void;
  };
  let { page, onfound }: Props = $props();

  // Long enough that an ordinary slow start stays still.
  const LATE_MS = 1000;
  // An ordinary change of the password in another tab is over by then.
  const WAIT_MS = 1000;

  const FEED: View = { source: { type: 'swarm' }, words: '', item: null };

  const CROWD = { code: 'over_limit', limit: 'connections', seconds: 0 } as const;

  let session = $state.raw(
    untrack(() => (page.type === 'door' ? null : new LiveSession(page.swarm))),
  );
  // Behind the door nobody is in the swarm yet: a window there would count what it shows as read.
  let isIn = $state(untrack(() => page.type !== 'door'));
  let isAtDoor = $state(untrack(() => page.type === 'door'));

  const board = $derived(session?.board ?? null);
  /** Hers, also while nobody is let in. */
  const writing = $derived(session?.writing ?? null);
  const refusal = $derived(session?.refusal ?? null);
  const isTooOld = $derived(
    refusal === 'unexpected' ||
      (refusal !== null && refusal !== 'foreign' && refusal.code === 'version'),
  );
  /** Nothing of the swarm is here yet, because so many are open under her name. Not while she stands
   * at the door: a password that nobody has copied may stand there. */
  const crowd = $derived(
    !isAtDoor && session?.crowd && swarms().some(({ swarm }) => swarm === session?.swarm)
      ? session.crowd
      : null,
  );
  /** Why the door is shut. A page that is too old could not open it. */
  const shutOut = $derived(refusal === 'unexpected' || isTooOld ? null : refusal);

  const place = $derived(
    page.type === 'door' && session
      ? ({ type: 'window', swarm: session.swarm, view: FEED } as const)
      : page,
  );
  const isFeed = $derived(place.type === 'window' && session !== null && isBareFeed(place.view));
  // Asked for as soon as somebody is let in, or the room could not stand there at the click.
  const morning = $derived(board && untrack(() => new Morning(board)));
  const isFirst = $derived(isFeed && board?.busy?.names === 1 && morning?.stands === true);
  // Nobody else looks at it, and what it asks for has to be there before the click.
  $effect(() => void isFirst);

  /** Her seat in the hall of the door, as long as the room grows out of it. The door lies under the
   * room until then. */
  let seat = $state.raw<Seat | null>(null);
  let scrolled = $state(0);

  /** Another tab holds a new password, and nothing comes here before she has gone on there. */
  let waitsForTab = $state(false);
  $effect(() => {
    if (!session?.isAway) return;
    const timer = setTimeout(() => (waitsForTab = true), WAIT_MS);
    return () => {
      clearTimeout(timer);
      waitsForTab = false;
    };
  });

  /** Who may have lost the only copy of her password. Whatever the address is, she is asked first, if
   * it is she whom the server lets in. */
  const marked = untrack(() => {
    const at = page.swarm ?? openedLast();
    const who = swarms().find(({ swarm }) => swarm === at);
    return who && isMarked(who, 'unsaved') ? who : null;
  });
  let isAnswered = $state(marked === null);
  /** At the address of a door no line is open yet, so the server is asked first. */
  let isFinding = $state(untrack(() => page.type === 'door' && marked !== null));
  let isFound = $state(false);
  const asked = $derived.by((): Renewed | null => {
    if (isAnswered || !marked) return null;
    const isShe = page.type === 'door' ? isFound : board?.me === marked.name;
    // Another tab may have ended it with one that was saved, and then the board comes anew.
    return isShe && isMarked(marked, 'unsaved') ? { ...marked, made: null } : null;
  });

  const isBehind = $derived(isAtDoor || shutOut !== null || asked !== null || crowd !== null);
  let isLate = $state(false);

  let isFileGone = $state(false);

  function isBareFeed({ source, words, item }: View): boolean {
    return source.type === 'swarm' && !words && item === null;
  }

  function connect(swarm: string): void {
    if (session) void session.connect();
    else {
      session = new LiveSession(swarm);
      onfound(swarm);
    }
  }

  /** What the door shows of a new password, which it holds itself. */
  let renewal = $state.raw<Renewed | null>(null);
  let making: Renewal | null = null;
  let lifted: (() => void) | null = null;

  async function makeNew(): Promise<Renewal | 'no answer' | 'failed'> {
    const made = (making ??= new Renewal());
    const line = session?.board;
    if (line) {
      const her = { swarm: line.swarm, name: line.me };
      // It ends another one that she may have saved, also if she never sees this one.
      if (isMarked(her, 'untried')) mark(her, 'unsaved', true);
    }
    const answer = await made.ask((hash) => line?.swap(hash) ?? Promise.resolve('lost'));
    // She may have said Not now meanwhile.
    if (answer !== 'taken' || making !== made) return answer === 'failed' ? 'failed' : 'no answer';
    making = null;
    return made;
  }

  function standAtDoor(): void {
    isAtDoor = isAnswered = true;
    isIn = false;
  }

  const inside = {
    rest: () => session?.rest(),
    async open() {
      const answer = (await session?.connect()) ?? null;
      // A page that is too old says so itself.
      return answer === 'unexpected' || (answer !== 'foreign' && answer?.code === 'version')
        ? null
        : answer;
    },
    async make() {
      const made = await makeNew();
      // Its line rests in a moment, and the door has to stay.
      if (typeof made !== 'string') {
        standAtDoor();
        lifted ??= lay(leaveDoor);
      }
      return made;
    },
  };

  /** From the menu. The door comes once the server has taken the new password. */
  async function askForNew(): Promise<'no answer' | 'failed' | null> {
    if (!board) return 'no answer';
    const { swarm, me: name } = board;
    const made = await makeNew();
    if (typeof made === 'string') return made;
    renewal = { swarm, name, made };
    // Never by the address: loaded anew or reached with Back, it would make another one.
    lifted = lay(leaveDoor);
    standAtDoor();
    return null;
  }
  const renewing = { ask: askForNew, drop: () => (making = null) };

  function leaveDoor(): void {
    lifted?.();
    lifted = null;
    renewal = making = null;
    if (session) enter(session.swarm, null);
  }

  async function find({ swarm, name }: { swarm: string; name: string }): Promise<void> {
    const here = await whoIsHere(swarm);
    // Too late: somebody may be typing at the door.
    if (!isFinding) return;
    isFinding = false;
    if (here.type !== 'welcome' || here.name !== name) return;
    isFound = true;
    connect(swarm);
  }

  /** No answer has come yet, and this browser knows nobody whose window could stand there. Nothing
   * goes on behind the door: an answer to it would take the door away, with a new password on it. */
  function waitAtDoor(): void {
    const isKnown = swarms().some(({ swarm }) => swarm === page.swarm);
    if (isAtDoor || board || refusal !== null || isKnown) return;
    session?.close();
    session = null;
    isIn = false;
    isAtDoor = isLate = true;
  }

  /** The server has said yes, and the password still stands on the door. */
  function letIn(swarm: string): void {
    isAtDoor = true;
    isIn = false;
    connect(swarm);
  }

  function enter(swarm: string, from: Seat | null): void {
    if (lifted) return clearOver();
    // Whoever has a new password was let in before.
    if (!session?.hasLine || refusal !== null) connect(swarm);
    // Within the click, or a phone would not open its keyboard for the room's line.
    flushSync(() => {
      scrolled = scrollY;
      // Without it the address is loaded anew, and nobody could see her come.
      seat = 'navigation' in window ? from : null;
      isAtDoor = false;
      isIn = true;
      // Behind the page about ten nobody has asked her yet.
      if (!crowd) isAnswered = true;
      session?.goThrough();
    });
    if (page.type === 'door') goTo(addressOf(swarm, FEED), 'replace');
  }

  // Another tab has signed out, and forgotten everything already. This one may hear of it late, when
  // somebody else has signed in: then there is nothing to forget.
  $effect(() => {
    const open = session;
    if (!open) return;
    return onForgotten(open.swarm, () => {
      open.close();
      goTo(signInAt(open.swarm), 'replace');
    });
  });

  /** If something is not kept, or was sent and may not have arrived. A refused one is only a text
   * that is kept. */
  function askBeforeLeaving(event: BeforeUnloadEvent): void {
    // Only loading it again helps then, and what is kept comes back.
    if ((isTooOld || isFileGone) && !session?.hasUnkept) return;
    const isOnItsWay = writing?.unsettled.some(({ state }) => state.type !== 'refused');
    if (session?.hasUnkept || isOnItsWay) event.preventDefault();
  }

  onMount(() => {
    // After an update the server no longer has the files this page would still load.
    const missed = () => (isFileGone = true);
    window.addEventListener(FILE_GONE, missed);
    const late = setTimeout(() => (isFinding ? (isFinding = false) : waitAtDoor()), LATE_MS);
    if (isFinding && marked) void find(marked);
    return () => {
      clearTimeout(late);
      window.removeEventListener(FILE_GONE, missed);
      session?.close();
    };
  });
</script>

<svelte:window onbeforeunload={askBeforeLeaving} />

{#if (isBehind && !isFinding) || seat}
  <div
    class={{ under: !isBehind }}
    inert={!isBehind}
    style:top={isBehind ? null : `${-scrolled}px`}
  >
    {#key crowd !== null}
      <Door
        swarm={page.swarm ?? session?.swarm ?? null}
        refusal={crowd ? CROWD : shutOut}
        isBack={page.type === 'door' && page.isBack}
        wasIn={writing !== null}
        {isLate}
        {isFirst}
        hasRoom={crowd === 'gone'}
        joined={letIn}
        {enter}
        {inside}
        renewal={crowd ? null : (renewal ?? asked)}
        isAway={session?.isAway}
        {waitsForTab}
        hasLine={board?.offlineSince === null}
      />
    {/key}
  </div>
{/if}
<!-- Whoever is not let in any more leaves nothing of the swarm behind the door. -->
{#if isIn && session && !shutOut && !asked && !crowd && place.type !== 'door'}
  <div class={{ over: seat }}>
    <Swarm
      page={place}
      {session}
      {morning}
      {renewing}
      {waitsForTab}
      {seat}
      uncover={() => (seat = null)}
    />
  </div>
{/if}
<!-- Not beside the door: a password that nobody has copied may stand there. -->
{#if isTooOld || (isFileGone && !isBehind)}
  <Updated unkept={writing?.unkept ?? null} />
{/if}

<style>
  .under {
    position: fixed;
    inset: 0;
  }

  .over {
    position: relative;
  }
</style>
