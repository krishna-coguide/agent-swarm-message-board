<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { LiveCount } from './board/count.svelte';
  import { LiveSession } from './board/session.svelte';
  import Door from './door/Door.svelte';
  import First from './first/First.svelte';
  import Invite from './first/Invite.svelte';
  import { Morning } from './first/morning.svelte';
  import Frame from './frame/Frame.svelte';
  import { isTyping } from './parts/keys';
  import { forget, onForgotten, swarms } from './remembered';
  import { addressOf, type Go, goTo, newPostIn, type Page } from './router';
  import { signOutOf } from './signOut';
  import { silentBoard } from './silent';
  import Updated from './Updated.svelte';
  import { Choice } from './window/choice.svelte';
  import Window from './window/Window.svelte';
  import NewPost from './writing/NewPost.svelte';

  // A quick answer comes first, so that nothing flickers.
  const QUICK_MS = 250;

  type Props = { page: Extract<Page, { type: 'window' | 'new' }> };
  let { page }: Props = $props();

  // One swarm for as long as this stands. Another address makes another one.
  const { swarm } = untrack(() => page);
  const session = untrack(() => new LiveSession(swarm));
  // Without a name it will be the door that comes.
  const expected = untrack(() => swarms().find((remembered) => remembered.swarm === swarm)?.name);
  const { board, refusal } = $derived(session);
  let isSlow = $state(false);
  const shown = $derived(
    board ?? (isSlow && expected && !refusal ? silentBoard(swarm, expected) : null),
  );

  const view = $derived(page.type === 'window' ? page.view : null);
  const choice = $derived(shown && untrack(() => new Choice(shown)));
  const morning = $derived(board && untrack(() => new Morning(board)));
  // An address that names something shows it, also on the first morning.
  const isFeed = $derived(view?.source.type === 'swarm' && !view.words && view.item === null);
  const isRoom = $derived(isFeed && morning?.stands === true);
  /** Whether it will be the room or the window. A slow server is waited for in the window. */
  const isUndecided = $derived(isFeed && morning?.stands === null && !isSlow);

  let isFileGone = $state(false);
  const isTooOld = $derived(
    refusal === 'unexpected' ||
      (refusal !== null && refusal !== 'foreign' && refusal.code === 'version'),
  );
  /** Why the door is shut. A page that is too old could not open it. */
  const shutOut = $derived(refusal === 'unexpected' || isTooOld ? null : refusal);
  const isStill = $derived(!board || shutOut !== null);

  const remembered = $derived.by(() => {
    // Whoever is let in is remembered.
    void board;
    return swarms();
  });
  let counts = $state.raw<Record<string, LiveCount>>({});
  $effect(() => {
    const others = board ? remembered.filter((other) => other.swarm !== swarm) : [];
    const made = untrack(() => others.map((other) => [other.swarm, new LiveCount(other)] as const));
    counts = Object.fromEntries(made);
    return () => made.forEach(([, count]) => count.close());
  });
  const known = $derived(
    remembered.map(({ swarm: name }) => ({ name, news: counts[name]?.news ?? 0 })),
  );

  const go: Go = (next, history) => goTo(addressOf(swarm, next), history);
  const openInFeed = (item: number | null) =>
    go({ source: { type: 'swarm' }, words: '', item }, 'push');
  const openNewPost = (about: number | null) => goTo(newPostIn(swarm, about), 'push');

  // Beside the window the window does it, which knows what is open.
  function press(event: KeyboardEvent): void {
    if (page.type !== 'new' || isStill || event.key !== 'c' || isTyping(event)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    openNewPost(page.about);
  }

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

  let timer = 0;
  /** From now on an answer is expected. */
  function expectAnswer(): void {
    isSlow = false;
    clearTimeout(timer);
    timer = window.setTimeout(() => (isSlow = true), QUICK_MS);
  }

  function comeIn(): void {
    expectAnswer();
    session.connect();
  }

  onMount(() => {
    expectAnswer();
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

{#snippet invite()}<Invite {swarm} />{/snippet}

<svelte:window onbeforeunload={askBeforeLeaving} onkeydown={press} />

{#if shown}
  {#key shown}
    <!-- Behind the door all of it stays as it was: the place in each list, what is being written. -->
    <div class={{ behind: shutOut }} inert={isStill}>
      <Frame
        board={shown}
        {view}
        {go}
        swarms={known}
        {signOut}
        isBehind={isStill}
        isBare={isRoom || page.type === 'new'}
        invite={isRoom ? invite : undefined}
        onnewpost={isRoom && morning?.said.length ? () => openNewPost(null) : undefined}
      >
        {#snippet children(room)}
          {#if page.type === 'new'}
            <!-- Each time anew, also from the finished post. -->
            {#key page}
              <NewPost
                board={shown}
                about={page.about}
                width={room.width}
                onclose={() => openInFeed(page.about)}
                onopen={openInFeed}
              />
            {/key}
          {:else if isRoom && morning}
            <First board={shown} {morning} isPhone={room.width === 'phone'} />
          {:else if view && choice && !isUndecided}
            <Window board={shown} {choice} {view} {go} {room} />
          {/if}
        {/snippet}
      </Frame>
    </div>
  {/key}
{/if}
{#if shutOut}<Door {swarm} refusal={shutOut} enter={comeIn} />{/if}
<!-- Not beside the door: a password that nobody has copied may stand there. -->
{#if isTooOld || (isFileGone && !shutOut)}<Updated
    hasUnkept={board?.hasUnkept ?? false}
    {reload}
  />{/if}

<style>
  .behind {
    position: fixed;
    inset: 0;
    opacity: 0;
  }
</style>
