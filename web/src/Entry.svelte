<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { flushSync, onMount, untrack } from 'svelte';
  import { isIn as isHere } from './board/begun';
  import type { LiveBoard } from './board/board.svelte';
  import { isTooOld as isOld } from './board/session.svelte';
  import type { LiveTogether } from './board/together.svelte';
  import Door from './door/Door.svelte';
  import { whoIsHere } from './door/doors';
  import { type NoneMade, PATIENCE_MS, Renewal } from './door/renewal';
  import type { Renewed, Turned } from './door/visit.svelte';
  import { Morning } from './first/morning.svelte';
  import type { Seat } from './first/seat';
  import Leaving from './Leaving.svelte';
  import { clearOver, lay } from './parts/over';
  import { isMarked, mark, onForgotten, openedLast, swarms } from './remembered';
  import { addressOf, goTo, type Page, signInAt, type View } from './router';
  import { signingOut, type SigningOut } from './signOut';
  import Swarm from './Swarm.svelte';
  import AtDoor from './unheard/AtDoor.svelte';
  import type { Saving } from './unheard/saving.svelte';
  import { isClosed } from './unheard/says';
  import type { Common } from './window/common.svelte';

  type Props = {
    page: Exclude<Page, { type: 'unknown' | 'all' | 'newAmong' | 'person' }>;
    together: LiveTogether;
    /** At `/enter`, once the key has said which swarm it opens. */
    onfound: (swarm: string) => void;
    /** What she sees of all her swarms together. */
    common: () => Common;
    saving: Saving;
    /** Before the page of all swarms: she is in at this one already, and the door only asks whether she
     * has saved her password. Called when nothing is asked any more. */
    onanswered?: () => void;
  };
  let { page, together, onfound, common, saving, onanswered }: Props = $props();

  // Long enough that an ordinary slow start stays still.
  const LATE_MS = 1000;

  const FEED: View = { source: { type: 'swarm' }, words: '', item: null };

  const CLOSED = { code: 'swarm_closed' } as const;

  const CROWD = { code: 'over_limit', limit: 'connections', seconds: 0 } as const;

  let session = $state.raw(
    untrack(() => {
      const isDoor = page.type === 'door' && !onanswered;
      return isDoor || page.swarm === null ? null : together.session(page.swarm);
    }),
  );
  // Its line may have waited for room while she was elsewhere, and she has not.
  untrack(() => session?.goThrough());
  // Behind the door nobody is in the swarm yet: a window there would count what it shows as read.
  let isIn = $state(untrack(() => page.type !== 'door'));
  let isAtDoor = $state(untrack(() => page.type === 'door'));

  const board = $derived(session?.board ?? null);
  /** Hers, also while nobody is let in. */
  const writing = $derived(session?.writing ?? null);
  const refusal = $derived(session?.refusal ?? null);
  const isTooOld = $derived(isOld(refusal));
  /** Nothing of the swarm is here yet, because so many are open under her name. Not while she stands
   * at the door: a password that nobody has copied may stand there. */
  const crowd = $derived(
    !isAtDoor && session?.crowd && swarms().some(({ swarm }) => swarm === session?.swarm)
      ? session.crowd
      : null,
  );
  /** Who has pressed at the door of a closed swarm. The line can say something else: her cookie may have
   * expired. */
  let turnedAway = $state<string | null>(null);
  /** Why the door is shut. A page that is too old could not open it. */
  const shutOut = $derived.by(() => {
    if (turnedAway !== null && !board) return CLOSED;
    return refusal === 'unexpected' || isTooOld ? null : refusal;
  });
  /** She has a name in the closed swarm, and its door shows what she had begun. Not in place of a password
   * that stands at the door, and not once another tab has signed in another name. */
  const outside = $derived.by(() => {
    const one = together.silent.find(({ swarm }) => swarm === session?.swarm);
    if (!one) return null;
    const isHers = turnedAway === null ? !isAtDoor && isClosed(one) : one.name === turnedAway;
    return isHers ? one : null;
  });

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

  /** Who may have lost the only copy of her password. Whatever the address is, she is asked first, if
   * it is she whom the server lets in. */
  const marked = untrack(() => {
    const all = swarms().filter((who) => isMarked(who, 'unsaved'));
    const at = page.swarm ?? openedLast();
    return all.find(({ swarm }) => swarm === at) ?? (page.swarm === null ? all[0] : null) ?? null;
  });
  let isAnswered = $state(marked === null);
  /** At the address of a door no line is open yet, so the server is asked first. */
  let isFinding = $state(untrack(() => page.type === 'door' && marked !== null && !onanswered));
  let isFound = $state(untrack(() => onanswered !== undefined));
  const asked = $derived.by((): Renewed | null => {
    if (isAnswered || !marked) return null;
    const isShe = page.type === 'door' ? isFound : board?.me === marked.name;
    // Another tab may have ended it with one that was saved, and then the board comes anew.
    return isShe && isMarked(marked, 'unsaved') ? { ...marked, made: null } : null;
  });

  const isBehind = $derived(isAtDoor || shutOut !== null || asked !== null || crowd !== null);
  let isLate = $state(false);

  function isBareFeed({ source, words, item }: View): boolean {
    return source.type === 'swarm' && !words && item === null;
  }

  // No line is opened for the swarm at whose door she stands: an answer would take away what stands
  // there. At `/enter` only what she opened says which one that is.
  const door = $derived(isAtDoor || shutOut ? (page.swarm ?? session?.swarm ?? null) : null);
  $effect(() => together.standAt(door));

  /** A line that is open stays. */
  function open(swarm: string): void {
    session = together.session(swarm);
    if (!session.hasLine) void session.connect();
    onfound(swarm);
  }

  /** What the door shows of a new password, which it holds itself. */
  let renewal = $state.raw<Renewed | null>(null);
  let making: { board: LiveBoard | null; made: Renewal } | null = null;
  let lifted: (() => void) | null = null;

  /** For `name` and nobody else: another tab may have signed somebody in by now. */
  async function makeNew(name: string): Promise<Renewal | NoneMade | { refusal: Turned }> {
    if (!session) return 'no line';
    const asked = (making ??= { board: null, made: new Renewal() });
    // Waited for before anything is sent. Sent on a line that came too late, it would count although
    // she has read that nothing has changed.
    const line = await session.lineOf(name, PATIENCE_MS);
    // What was sent at an earlier press may still count.
    const none = asked.board ? 'no answer' : 'no line';
    // She may have said Not now meanwhile, or gone on.
    if (!line || making !== asked) return none;
    if ('refusal' in line) {
      const { refusal } = line;
      return refusal === 'unexpected' || isOld(refusal) ? none : { refusal };
    }
    const { board } = line;
    // The same password once more, but never to another swarm.
    if (asked.board && asked.board !== board) asked.made = new Renewal();
    asked.board = board;
    const { made } = asked;
    const her = { swarm: board.swarm, name };
    // It ends another one that she may have saved, also if she never sees this one.
    if (isMarked(her, 'untried')) mark(her, 'unsaved', true);
    const answer = await made.ask((hash) => board.swap(hash));
    if (answer !== 'taken' || making !== asked) return answer === 'failed' ? 'failed' : 'no answer';
    making = null;
    return made;
  }
  const drop = () => (making = null);

  function standAtDoor(): void {
    isAtDoor = isAnswered = true;
    isIn = false;
  }

  const inside = {
    rest: () => session?.rest(),
    async open() {
      const answer = (await session?.connect()) ?? null;
      // A page that is too old says so itself.
      return answer === 'unexpected' || isOld(answer) ? null : answer;
    },
    async make(name: string) {
      const made = await makeNew(name);
      // Its line rests in a moment, and the door has to stay.
      if (made instanceof Renewal) {
        standAtDoor();
        lifted ??= lay(leaveDoor);
      } else giveWay();
      return made;
    },
    drop,
    closed(name: string) {
      const who = swarms().find(({ swarm }) => swarm === page.swarm);
      // Anybody else reads nothing here of whoever is remembered, also not after loading the page anew.
      if (who?.name !== name) return false;
      turnedAway = name;
      // The door stays until the line says more. If the swarm has opened again meanwhile, she is in.
      isAtDoor = false;
      isIn = true;
      open(who.swarm);
      goTo(addressOf(who.swarm, FEED), 'replace');
      return true;
    },
  };

  /** From the menu. The door comes once the server has taken the new password. */
  async function askForNew(): Promise<NoneMade | null> {
    // Without a board nobody can press it: the window is inert until then.
    if (!board) return 'no line';
    const { swarm, me: name } = board;
    const made = await makeNew(name);
    // Whoever is refused sees the door.
    if (!(made instanceof Renewal)) return typeof made === 'string' ? made : 'no line';
    renewal = { swarm, name, made };
    // Never by the address: loaded anew or reached with Back, it would make another one.
    lifted = lay(leaveDoor);
    standAtDoor();
    return null;
  }
  const renewing = { ask: askForNew, drop };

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
    open(swarm);
  }

  /** No answer has come yet, and this browser knows nobody whose window could stand there. Nothing
   * goes on behind the door: an answer to it would take the door away, with a new password on it. */
  function waitAtDoor(): void {
    const isKnown = swarms().some(({ swarm }) => swarm === page.swarm);
    if (isAtDoor || writing || refusal !== null || isKnown) return;
    if (session) together.end(session.swarm);
    session = null;
    isIn = false;
    isAtDoor = isLate = true;
  }

  /** The server has said yes, and the door still stands there, perhaps with her password on it. */
  function letIn(swarm: string): void {
    isAtDoor = true;
    isIn = false;
    session = together.letIn(swarm);
    onfound(swarm);
  }

  /** No single door may stand before all the others, only the question. Once a new password was asked for
   * it may count, and the only copy of it is here. */
  function giveWay(): void {
    if (isAnswered || making?.board) return;
    if (shutOut !== null || !asked) onanswered?.();
  }
  $effect(giveWay);

  function enter(swarm: string, from: Seat | null): void {
    if (lifted) return clearOver();
    if (onanswered) return onanswered();
    open(swarm);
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

  /** She has signed out of the closed swarm. If it was her last one, its door stays, as strangers see it. */
  function leaveClosed(): void {
    if (swarms().length > 0) goTo('/', 'replace');
  }
  const signOut = $derived.by((): SigningOut | null => {
    if (!outside) return null;
    const leaving = signingOut(together, [outside.swarm], swarms().length > 1);
    return {
      ...leaving,
      async out(swarm) {
        const isOut = await leaving.out(swarm);
        if (isOut) leaveClosed();
        return isOut;
      },
    };
  });

  // Another tab has signed out, and forgotten everything already.
  $effect(() => {
    const swarm = session?.swarm;
    if (swarm === undefined) return;
    return onForgotten(swarm, () => {
      const me = session?.mine?.me;
      if (onanswered) leaveDoor();
      else if (typeof shutOut === 'object' && shutOut?.code === CLOSED.code) leaveClosed();
      // Heard of late, she can be in again.
      else if (me === undefined || !isHere({ swarm, name: me })) goTo(signInAt(swarm), 'replace');
    });
  });

  onMount(() => {
    const late = setTimeout(() => (isFinding ? (isFinding = false) : waitAtDoor()), LATE_MS);
    if (isFinding && marked) void find(marked);
    return () => {
      clearTimeout(late);
      // Nobody was ever let in, and nobody is remembered. Otherwise the browser may only have had no
      // room for the name, and her words stand nowhere but here.
      const isKnown = swarms().some(({ swarm }) => swarm === session?.swarm);
      if (session?.mine === null && !isKnown) together.end(session.swarm);
    };
  });
</script>

{#if (isBehind && !isFinding) || seat}
  <div
    class={{ under: !isBehind }}
    inert={!isBehind}
    style:top={isBehind ? null : `${-scrolled}px`}
  >
    {#key crowd !== null}
      {#if outside && signOut}
        <!-- A question that dana was asked is none for moss, who has signed in in another tab. -->
        {#key outside.name}
          <AtDoor
            swarm={outside.swarm}
            name={outside.name}
            all={together.wordsIn(outside.swarm)}
            {signOut}
            {saving}
          />
        {/key}
      {:else}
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
          waitsForTab={session?.waitsForTab}
          hasLine={board?.offlineSince === null}
        />
      {/if}
    {/key}
  </div>
{/if}
<!-- Whoever is not let in any more leaves nothing of the swarm behind the door. -->
{#if isIn && session && !shutOut && !asked && !crowd && place.type !== 'door'}
  <div class={{ over: seat }}>
    <Swarm
      page={place}
      {together}
      {session}
      {morning}
      {renewing}
      {seat}
      {common}
      {saving}
      uncover={() => (seat = null)}
    />
  </div>
{/if}
<Leaving {together} {isTooOld} {isBehind} />

<style>
  .under {
    position: fixed;
    inset: 0;
  }

  .over {
    position: relative;
  }
</style>
