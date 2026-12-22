<script lang="ts">
  import { untrack } from 'svelte';
  import { LiveCount } from './board/count.svelte';
  import type { LiveSession } from './board/session.svelte';
  import First from './first/First.svelte';
  import Invite from './first/Invite.svelte';
  import type { Morning } from './first/morning.svelte';
  import type { Seat } from './first/seat';
  import Frame from './frame/Frame.svelte';
  import { isTyping } from './parts/keys';
  import { forget, swarms } from './remembered';
  import { addressOf, type Go, goTo, newPostIn, type Page } from './router';
  import { signOutOf } from './signOut';
  import { silentBoard } from './silent';
  import { Choice } from './window/choice.svelte';
  import Window from './window/Window.svelte';
  import NewPost from './writing/NewPost.svelte';

  // A quick answer comes first, so that nothing flickers.
  const QUICK_MS = 250;

  type Props = {
    page: Extract<Page, { type: 'window' | 'new' }>;
    session: LiveSession;
    morning: Morning | null;
    /** The door stands before it. All of it stays as it was, and nobody can do anything. */
    isBehind: boolean;
    /** Where she sat at the door, while the room grows out of that seat. */
    seat: Seat | null;
    /** The room has grown, and the door under it can go. */
    uncover: () => void;
  };
  let { page, session, morning, isBehind, seat, uncover }: Props = $props();

  // One swarm for as long as this stands. Another address makes another one.
  const { swarm } = untrack(() => session);
  // Without a name it will be the door that comes.
  const expected = untrack(() => swarms().find((remembered) => remembered.swarm === swarm)?.name);
  const { board, refusal } = $derived(session);
  let isSlow = $state(false);
  const shown = $derived(
    board ?? (isSlow && expected && !refusal ? silentBoard(swarm, expected) : null),
  );

  const view = $derived(page.type === 'window' ? page.view : null);
  const choice = $derived(shown && untrack(() => new Choice(shown)));
  // An address that names something shows it, also on the first morning.
  const isFeed = $derived(view?.source.type === 'swarm' && !view.words && view.item === null);
  const isRoom = $derived(isFeed && morning?.stands === true);
  /** Whether it will be the room or the window. A slow server is waited for in the window. */
  const isUndecided = $derived(isFeed && morning?.stands === null && !isSlow);

  const isStill = $derived(!board || isBehind);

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

  // Counted from when the door goes: whoever signs in has stood before it for long.
  $effect(() => {
    if (isBehind) return;
    isSlow = false;
    const timer = setTimeout(() => (isSlow = true), QUICK_MS);
    return () => clearTimeout(timer);
  });
</script>

{#snippet invite()}<Invite {swarm} />{/snippet}

<svelte:window onkeydown={press} />

{#if shown}
  {#key shown}
    <div inert={isStill}>
      <Frame
        board={shown}
        {view}
        {go}
        swarms={known}
        {signOut}
        isBehind={isStill}
        isBare={isRoom || page.type === 'new'}
        isComing={seat !== null}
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
            <First board={shown} {morning} isPhone={room.width === 'phone'} from={seat} {uncover} />
          {:else if view && choice && !isUndecided}
            <Window board={shown} {choice} {view} {go} {room} />
          {/if}
        {/snippet}
      </Frame>
    </div>
  {/key}
{/if}
