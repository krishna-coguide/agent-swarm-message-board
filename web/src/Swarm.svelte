<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { LiveSession } from './board/session.svelte';
  import Door from './door/Door.svelte';
  import Frame from './frame/Frame.svelte';
  import { forget, onForgotten, swarms } from './remembered';
  import { addressOf, type Go, goTo, type View } from './router';
  import { signOutOf } from './signOut';
  import { silentBoard } from './silent';
  import Updated from './Updated.svelte';
  import Window from './window/Window.svelte';

  // A quick answer comes first, so that nothing flickers.
  const QUICK_MS = 250;

  let { swarm, view }: { swarm: string; view: View } = $props();

  // One swarm for as long as this stands. Another address makes another one.
  const session = untrack(() => new LiveSession(swarm));
  // Without a name it will be the door that comes.
  const expected = untrack(() => swarms().find((remembered) => remembered.swarm === swarm)?.name);
  const { board, refusal } = $derived(session);
  let isSlow = $state(false);
  const shown = $derived(
    board ?? (isSlow && expected && !refusal ? silentBoard(swarm, expected) : null),
  );

  let isFileGone = $state(false);
  const isTooOld = $derived(
    refusal === 'unexpected' ||
      (refusal !== null && refusal !== 'foreign' && refusal.code === 'version'),
  );
  /** Why the door is shut. A page that is too old could not open it. */
  const shutOut = $derived(refusal === 'unexpected' || isTooOld ? null : refusal);
  const isStill = $derived(!board || shutOut !== null);

  const known = $derived.by(() => {
    // Whoever is let in is remembered.
    void board;
    return swarms().map((remembered) => remembered.swarm);
  });

  const go: Go = (next, history) => goTo(addressOf(swarm, next), history);

  // Another tab has signed out, and forgotten everything already. This one may hear of it late, when
  // somebody else has signed in: then there is nothing to forget.
  function follow(): void {
    session.close();
    goTo('/enter', 'replace');
  }

  async function signOut(): Promise<boolean> {
    const isOut = await signOutOf(swarm);
    if (isOut) {
      // First, or something could be written down once more after it was forgotten.
      session.close();
      forget(swarm);
      goTo('/enter', 'replace');
    }
    return isOut;
  }

  /** What was sent and may not have arrived. A refused one is only a text that is kept. */
  function askBeforeLeaving(event: BeforeUnloadEvent): void {
    if (board?.unsettled.some(({ state }) => state.type !== 'refused')) event.preventDefault();
  }

  onMount(() => {
    const timer = setTimeout(() => (isSlow = true), QUICK_MS);
    // After an update the server no longer has the files this page would still load.
    const missed = () => (isFileGone = true);
    window.addEventListener('vite:preloadError', missed);
    const end = onForgotten(swarm, follow);
    return () => {
      window.removeEventListener('vite:preloadError', missed);
      end();
      clearTimeout(timer);
      session.close();
    };
  });
</script>

<svelte:window onbeforeunload={askBeforeLeaving} />

{#if shown}
  {#key shown}
    <!-- Behind the door all of it stays as it was: the place in each list, what is being written. -->
    <div class={{ behind: shutOut }} inert={isStill}>
      <Frame board={shown} {view} {go} swarms={known} {signOut} isBehind={isStill}>
        {#snippet children(room)}<Window board={shown} {view} {go} {room} />{/snippet}
      </Frame>
    </div>
  {/key}
{/if}
{#if shutOut}<Door {swarm} refusal={shutOut} enter={() => session.connect()} />{/if}
{#if isTooOld || isFileGone}<Updated />{/if}

<style>
  .behind {
    position: fixed;
    inset: 0;
    opacity: 0;
  }
</style>
