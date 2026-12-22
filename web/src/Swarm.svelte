<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { LiveSession } from './board/session.svelte';
  import Door from './door/Door.svelte';
  import Frame from './frame/Frame.svelte';
  import { forget, onForgotten, swarms } from './remembered';
  import { addressOf, type Go, goTo, type View } from './router';
  import { signOutOf } from './signOut';
  import Updated from './Updated.svelte';
  import Window from './window/Window.svelte';

  let { swarm, view }: { swarm: string; view: View } = $props();

  // One swarm for as long as this stands. Another address makes another one.
  const session = untrack(() => new LiveSession(swarm));
  const { board, refusal } = $derived(session);

  let isFileGone = $state(false);
  const isOld = $derived(isFileGone || refusal === 'unexpected' || refusal?.code === 'version');
  /** Why the door is shut. A page that is too old could not open it. */
  const shutOut = $derived(
    refusal === 'unexpected' || refusal?.code === 'version' ? null : refusal,
  );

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
    // After an update the server no longer has the files this page would still load.
    const missed = () => (isFileGone = true);
    window.addEventListener('vite:preloadError', missed);
    const end = onForgotten(swarm, follow);
    return () => {
      window.removeEventListener('vite:preloadError', missed);
      end();
      session.close();
    };
  });
</script>

<svelte:window onbeforeunload={askBeforeLeaving} />

{#if board}
  {#key board}
    <!-- Behind the door all of it stays as it was: the place in each list, what is being written. -->
    <div class={{ behind: shutOut }} inert={shutOut !== null}>
      <Frame {board} {view} {go} swarms={known} {signOut} isBehind={shutOut !== null}>
        {#snippet children(room)}<Window {board} {view} {go} {room} />{/snippet}
      </Frame>
    </div>
  {/key}
{/if}
{#if shutOut}<Door {swarm} refusal={shutOut} enter={() => session.connect()} />{/if}
{#if isOld}<Updated />{/if}

<style>
  .behind {
    position: fixed;
    inset: 0;
    opacity: 0;
  }
</style>
