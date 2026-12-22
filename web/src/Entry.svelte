<script lang="ts">
  import { flushSync, onMount, untrack } from 'svelte';
  import { LiveSession } from './board/session.svelte';
  import Door from './door/Door.svelte';
  import { Morning } from './first/morning.svelte';
  import type { Seat } from './first/seat';
  import { FILE_GONE } from './markdown/reader';
  import { onForgotten, swarms } from './remembered';
  import { addressOf, goTo, type Page, signInAt, type View } from './router';
  import Swarm from './Swarm.svelte';
  import Updated from './Updated.svelte';

  type Props = {
    page: Exclude<Page, { type: 'unknown' }>;
    /** At the bare address, once the key has said which swarm it opens. */
    onfound: (swarm: string) => void;
  };
  let { page, onfound }: Props = $props();

  // Long enough that an ordinary slow start stays still.
  const LATE_MS = 1000;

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
  /** Nothing of the swarm is here yet, because so many are open under her name. */
  const crowd = $derived(
    session?.crowd && swarms().some(({ swarm }) => swarm === session?.swarm) ? session.crowd : null,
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
  const isBehind = $derived(isAtDoor || shutOut !== null || crowd !== null);
  let isLate = $state(false);

  let isFileGone = $state(false);

  function isBareFeed({ source, words, item }: View): boolean {
    return source.type === 'swarm' && !words && item === null;
  }

  function connect(swarm: string): void {
    if (session) session.connect();
    else {
      session = new LiveSession(swarm);
      onfound(swarm);
    }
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
    // Whoever has a new password was let in before.
    if (!session || refusal !== null) connect(swarm);
    // Within the click, or a phone would not open its keyboard for the room's line.
    flushSync(() => {
      scrolled = scrollY;
      // Without it the address is loaded anew, and nobody could see her come.
      seat = 'navigation' in window ? from : null;
      isAtDoor = false;
      isIn = true;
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
    const late = setTimeout(waitAtDoor, LATE_MS);
    return () => {
      clearTimeout(late);
      window.removeEventListener(FILE_GONE, missed);
      session?.close();
    };
  });
</script>

<svelte:window onbeforeunload={askBeforeLeaving} />

{#if isBehind || seat}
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
      />
    {/key}
  </div>
{/if}
<!-- Whoever is not let in any more leaves nothing of the swarm behind the door. -->
{#if isIn && session && !shutOut && !crowd && place.type !== 'door'}
  <div class={{ over: seat }}>
    <Swarm page={place} {session} {morning} {seat} uncover={() => (seat = null)} />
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
