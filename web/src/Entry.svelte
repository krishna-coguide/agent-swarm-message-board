<script lang="ts">
  import { flushSync, onMount, untrack } from 'svelte';
  import { LiveSession } from './board/session.svelte';
  import Door from './door/Door.svelte';
  import { Morning } from './first/morning.svelte';
  import type { Seat } from './first/seat';
  import { onForgotten } from './remembered';
  import { addressOf, goTo, type Page, type View } from './router';
  import Swarm from './Swarm.svelte';
  import Updated from './Updated.svelte';

  type Props = {
    page: Extract<Page, { type: 'window' | 'new' | 'door' }>;
    /** At the bare address, once the key has said which swarm it opens. */
    onfound: (swarm: string) => void;
  };
  let { page, onfound }: Props = $props();

  const FEED: View = { source: { type: 'swarm' }, words: '', item: null };

  let session = $state.raw(
    untrack(() => (page.type === 'door' ? null : new LiveSession(page.swarm))),
  );
  // Behind the door nobody is in the swarm yet: a window there would count what it shows as read.
  // Only who was in already stays, with the place in each list and what is being written.
  let isIn = $state(untrack(() => page.type !== 'door'));
  let isAtDoor = $state(untrack(() => page.type === 'door'));

  const board = $derived(session?.board ?? null);
  const refusal = $derived(session?.refusal ?? null);
  const isTooOld = $derived(
    refusal === 'unexpected' ||
      (refusal !== null && refusal !== 'foreign' && refusal.code === 'version'),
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
  const isBehind = $derived(isAtDoor || shutOut !== null);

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

  /** The server has said yes, and the password still stands on the door. */
  function letIn(swarm: string): void {
    isAtDoor = true;
    if (!board) isIn = false;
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
      goTo('/enter', 'replace');
    });
  });

  // What is kept comes back, so for that nobody has to be asked.
  let isReloading = false;
  function reload(): void {
    isReloading = !board?.hasUnkept;
    location.reload();
  }

  /** If something is not kept, or was sent and may not have arrived. A refused one is only a text
   * that is kept. */
  function askBeforeLeaving(event: BeforeUnloadEvent): void {
    if (isReloading) return;
    const isOnItsWay = board?.unsettled.some(({ state }) => state.type !== 'refused');
    if (board?.hasUnkept || isOnItsWay) event.preventDefault();
  }

  onMount(() => {
    // After an update the server no longer has the files this page would still load.
    const missed = () => (isFileGone = true);
    window.addEventListener('vite:preloadError', missed);
    return () => {
      window.removeEventListener('vite:preloadError', missed);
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
    <Door swarm={page.swarm} refusal={shutOut} {isFirst} joined={letIn} {enter} />
  </div>
{/if}
{#if isIn && session && place.type !== 'door'}
  <div class={{ behind: isBehind, over: seat }} inert={isBehind}>
    <Swarm page={place} {session} {morning} {isBehind} {seat} uncover={() => (seat = null)} />
  </div>
{/if}
<!-- Not beside the door: a password that nobody has copied may stand there. -->
{#if isTooOld || (isFileGone && !isBehind)}
  <Updated hasUnkept={board?.hasUnkept ?? false} {reload} />
{/if}

<style>
  .behind {
    position: fixed;
    inset: 0;
    opacity: 0;
  }

  .under {
    position: fixed;
    inset: 0;
  }

  .over {
    position: relative;
  }
</style>
