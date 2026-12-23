<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import Bird from '../bird/Bird.svelte';
  import type { Unkept } from '../board/board';
  import { isRepeated, notAtOnce } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import { clockOf } from '../parts/age';
  import Outdated from '../parts/Outdated.svelte';
  import { NAME_LETTERS } from '../parts/name';
  import { sleeps } from '../parts/sleeps';
  import { canPost, type Foot, type Shut } from './foot';
  import WhereRow from './WhereRow.svelte';

  type Props = {
    foot: Foot;
    /** Of a refusal, in words. */
    reason: string | null;
    /** A letter that cannot stand in a topic has just fallen out. */
    isOdd: boolean;
    /** What a thumb can take: a name, with its bird, or something to do. */
    offer: { bird: string | null; words: string; take: () => void } | null;
    /** On a phone the topics that can be taken, in place of the buttons. */
    topics?: { taken: string | null; others: string[]; take: (name: string) => void } | null;
    /** The same while no swarm is chosen. */
    places?: ComponentProps<typeof WhereRow> | null;
    /** Null as long as she has not said where it goes. */
    swarm: string | null;
    /** The topic line says it too. */
    isSwarmSaid: boolean;
    /** What a post waits for, and until when. */
    wait: readonly [why: string, until: string] | null;
    /** Her name there. */
    who: string;
    /** When it was left, if there is no room for it behind the text. */
    note: string | null;
    /** There is something to read. */
    hasText: boolean;
    hasFiles: boolean;
    /** Her words are in the clipboard. */
    isCopied: boolean;
    /** Only loading the page again helps. */
    isOutdated: boolean;
    unkept: Unkept;
    reading: boolean;
    isPhone: boolean;
    /** False while something is still missing in it. */
    canRead: boolean;
    onread: () => void;
    ontell: (name: string) => void;
    onpost: () => void;
    onretry: () => void;
    /** Posts it with this topic in place of the one that looks like another. */
    onpostin: (name: string, isNew: boolean) => void;
    /** False while a file is still being read for the text behind it. */
    canTakeBack: boolean;
    ontakeback: () => void;
    onthrowaway: () => void;
    onbringback: () => void;
    /** To the door of the swarm it goes to. */
    ondoor: () => void;
    onelsewhere: () => void;
    oncopy: () => void;
  };
  let {
    foot,
    reason,
    isOdd,
    offer,
    topics = null,
    places = null,
    swarm,
    isSwarmSaid,
    wait,
    who,
    note,
    hasText,
    hasFiles,
    isCopied,
    isOutdated,
    unkept,
    reading,
    isPhone,
    canRead,
    onread,
    ontell,
    onpost,
    onretry,
    onpostin,
    canTakeBack,
    ontakeback,
    onthrowaway,
    onbringback,
    ondoor,
    onelsewhere,
    oncopy,
  }: Props = $props();

  const AND = new Intl.ListFormat('en-GB');
  const OR = new Intl.ListFormat('en-GB', { type: 'disjunction' });

  /** What stands before the name of the swarm, and after it. */
  const aroundName = (why: Shut): [before: string, after: string] => {
    switch (why) {
      case 'new key':
        return ['', ' has a new key.'];
      case 'signed out':
        return ['', ' needs your password again.'];
      case 'closed':
        return ['', ' is closed.'];
      case 'too many open':
        return ['', ` is open ten times as ${who}.`];
      case 'new password':
        return ['A new password for ', ' is in another tab.'];
    }
  };

  /** As it stands on the button there. */
  const WAYS: Partial<Record<Shut, string>> = {
    'new key': 'Go in',
    'signed out': 'Sign in',
    closed: 'Choose another topic',
  };

  /** What is said first, with the room around it, on one line and on two. */
  const [ONE_LINE_PX, TWO_LINES_PX] = [28, 48];
  let width = $state(0);
  /** On a phone a second row would lift the foot while she writes. Where something has no room, the name
   * of the swarm goes, which the topic line says too, and before it the eye, but only while nothing can be
   * posted: it is her last look before what she cannot take back. In what she reads it is the way out.
   * Elsewhere only the name goes, and only if why nobody is let in there has no room on one line. If two
   * are not enough either, the name there may break. */
  let tight = $derived.by(() => {
    void [width, foot, swarm, hasText, reading, offer, topics, places];
    return 0;
  });
  const fit: Attachment<HTMLElement> = (footer) => {
    void [tight, width, foot, swarm, hasText, reading, offer, topics, places];
    const rows = [...footer.querySelectorAll('button')].map(({ offsetTop }) => offsetTop);
    if (isPhone && isSwarmSaid && tight < 2 && new Set(rows).size > 1) tight += 1;
    if (isPhone || !barred) return;
    const said = footer.querySelector('.first')?.clientHeight ?? 0;
    if (tight === 0 && said > ONE_LINE_PX) tight = 2;
    else if (tight === 2 && said > TWO_LINES_PX) tight = 3;
  };
  const hasEye = $derived(!isPhone || tight === 0 || reading || canPost(foot));
  const isShort = $derived(tight >= 2 || (tight === 1 && canPost(foot)));

  // The foot stands right under what is open above it. If a press closed that first, the button would
  // move away under it, and no click would come. On a phone the keyboard stays as well.
  const keepFocus = (event: MouseEvent) => event.preventDefault();
  const ignoreHeld = (event: KeyboardEvent) => {
    if (event.repeat && event.key === 'Enter') event.preventDefault();
  };

  // From the press on nothing of it can be changed, and nobody knows whether others see it already.
  const isGone = $derived(foot.says === 'posting' || foot.says === 'unconfirmed');
  /** Pressed now, it leads to where she goes on writing. */
  const leadsBack = $derived(foot.says === 'left' || foot.says === 'unfinished');
  // Whatever wakes a draft that came back, a second press right after it does not send it.
  let wasLeft = false;
  const notAsItWakes: Attachment<HTMLElement> = (post) => {
    const isLeft = foot.says === 'left';
    const isAwake = wasLeft && !isLeft;
    wasLeft = isLeft;
    return isAwake ? notAtOnce(post) : undefined;
  };
  const canRetry = $derived(
    foot.says === 'refused'
      ? !foot.isOffline && foot.refusal.code === 'cannot_store'
      : 'canRetry' in foot && foot.canRetry,
  );
  /** Nothing goes to a closed swarm any more, or to one she has signed out of. Others may have read it
   * there, so it is not free for another swarm, and she can only take her words along. */
  const isOver = $derived(
    foot.says === 'unconfirmed' && (foot.isSignedOut || foot.shut === 'closed'),
  );
  /** Why nobody is let in, where a button can help. */
  const barred = $derived(
    foot.says === 'shut' ? foot.why : foot.says === 'unconfirmed' && !isOver ? foot.shut : null,
  );
  const next = $derived.by(() => {
    if (foot.says !== 'unconfirmed') return '';
    const { shut, goesAgain, canRetry } = foot;
    if (foot.isSignedOut) return 'It may be there already. Only this page still has your words.';
    if (isOver) return 'It may be there already. Your words are kept in the Feed.';
    if (shut === 'too many open')
      return `Close one${goesAgain ? ' and it goes again by itself' : ', and retrying is safe'}.`;
    const once = shut ? 'Once you are in' : 'Once the connection is back';
    const how = goesAgain
      ? 'It goes again by itself.'
      : canRetry
        ? 'Retrying is safe.'
        : `${once}, retrying is safe.`;
    return `${how} It will never be there twice.`;
  });
</script>

<!-- What is said of a draft from before, with and without a connection. Both have the same place, or the
  button behind them would slide under her hand. -->
{#snippet unseen(isOffline: boolean, isFirst: boolean)}
  <span class="either">
    <span style:visibility={isOffline ? 'hidden' : null}>
      {#if note}{note}.{/if}
      <!-- Below what is missing there is room for one of the two, and the second says the first. -->
      {#if isFirst}<b>Nobody has seen this.</b>{:else if hasFiles || isPhone}Nobody has seen this.{/if}
      {#if !hasFiles}Only this browser has it.{/if}
    </span>
    <span style:visibility={isOffline ? null : 'hidden'}>
      {#if note}{note}.{/if}
      <b>No connection.</b> Nobody has seen this.
    </span>
  </span>
{/snippet}

{#snippet shut(why: Shut)}
  {const [before, after] = $derived(aroundName(why))}
  {before}<span class={{ whole: tight < 3 }}>{swarm}</span>{after}
{/snippet}

<footer data-part="leaves" bind:clientWidth={width} {@attach fit}>
  <div
    class={{ says: true, left: foot.says === 'left', one: foot.says === 'left' && !foot.missing }}
  >
    <p class="first" role="status">
      {#if isOutdated}
        <Outdated {unkept} />
      {:else if isOdd && (foot.says === 'no topic' || canPost(foot))}
        <!-- Only for a moment, and Post does what it did. -->
        <b>{NAME_LETTERS}, nothing else.</b>
      {:else if foot.says === 'posting' || foot.says === 'told'}
        {const told = $derived(foot.says === 'told' ? foot.names : foot.told)}
        {#if told.length > 0}<span>
            {#each AND.formatToParts(told) as { type, value }, index (index)}
              {#if type === 'element'}<b>{value}</b>{:else}{value}{/if}
            {/each} will be told
          </span>{/if}
      {:else if foot.says === 'unconfirmed'}
        <b>Not confirmed.</b>
        {#if foot.isSignedOut}
          You signed out of <span class={{ whole: tight < 3 }}>{swarm}</span> in another tab.
        {:else if foot.shut}
          {@render shut(foot.shut)}
        {:else}
          {reason ?? 'It may be there already.'}
        {/if}
      {:else if foot.says === 'queued'}
        <b>{wait?.[0]}</b>
        {wait?.[1]}
      {:else if foot.says === 'late'}
        <b>Not posted yet.</b>
        {reason}
      {:else if foot.says === 'near'}
        <b>Did you mean #{foot.near.name}?</b>
        It has {foot.near.posts}
        {foot.near.posts === 1 ? 'post' : 'posts'}.
      {:else if foot.says === 'refused'}
        <b>Not posted.</b> {reason}
      {:else if foot.says === 'left' && !foot.missing}
        {@render unseen(foot.isOffline, true)}
      {:else if foot.says === 'thrown away'}
        <b>Thrown away.</b>
      {:else if foot.says === 'waits'}
        <!-- Nothing is known that could be said. -->
      {:else if foot.says === 'offline'}
        <b>No connection.</b> Go on writing, it is kept here.
      {:else if foot.says === 'unreached'}
        <b>None of your swarms can be reached.</b>
      {:else if foot.says === 'shut'}
        {#if foot.was}
          <!-- To a closed swarm it never goes any more. -->
          <b>{foot.why === 'closed' ? 'Not posted.' : 'Not posted yet.'}</b>
          {@render shut(foot.why)}
        {:else}
          <b>{@render shut(foot.why)}</b>
        {/if}
        {#if foot.why === 'new password'}Go on there.{/if}
      {:else if foot.says === 'problem' || foot.says === 'left' || foot.says === 'no topic'}
        {const problem = $derived(
          foot.says === 'left' ? foot.missing : foot.says === 'problem' ? foot.problem : foot.ask,
        )}
        {const [what, ...how] = $derived(problem?.split(/(?<=\.|^Where\?) /) ?? [])}
        <b>{what}</b>
        {how.join(' ')}
      {:else if foot.says === 'no files'}
        <b>This server takes no files.</b>
      {:else if foot.says === 'unfinished'}
        <b>Finish #{foot.topic}, or take it out</b>
      {:else if foot.says === 'nobody'}
        <b>Nobody here is called {OR.format(foot.names)}.</b>
      {:else if foot.name}
        <b>{foot.name} may miss this</b>
      {:else}
        <b>Tell somebody with @</b>
      {/if}
    </p>
    {#if offer}
      <button
        onmousedown={keepFocus}
        type="button"
        class={{ tell: true, name: offer.bird }}
        onclick={offer.take}
      >
        {#if offer.bird}<Bird name={offer.bird} size={28} />{/if}{offer.words}
      </button>
    {:else if foot.says === 'may miss' && foot.name}
      {const name = $derived(foot.name)}
      <button onmousedown={keepFocus} type="button" class="tell" onclick={() => ontell(name)}>
        Tell {name}
      </button>
    {:else if foot.says === 'left'}
      <button onmousedown={keepFocus} type="button" class="tell" onclick={onthrowaway}>
        Throw it away
      </button>
    {:else if barred && WAYS[barred]}
      <button
        onmousedown={keepFocus}
        type="button"
        class="tell"
        data-leads={barred === 'closed' ? undefined : ''}
        onclick={barred === 'closed' ? onelsewhere : ondoor}
      >
        {WAYS[barred]}
      </button>
    {:else if foot.says === 'thrown away'}
      <button onmousedown={keepFocus} type="button" class="tell" onclick={onbringback}>
        Bring it back
      </button>
    {/if}
    {#if !isOutdated}
      <p>
        {#if foot.says === 'unconfirmed'}
          {next}
        {:else if foot.says === 'queued'}
          {sleeps.current
            ? `Come back after ${clockOf(foot.wait.until)} to post it.`
            : 'Keep this page open and it posts by itself.'}
        {:else if foot.says === 'left'}
          {#if foot.missing}{@render unseen(foot.isOffline, false)}{/if}
        {:else if foot.says === 'shut' && foot.why === 'too many open'}
          Close one and I let you in.
        {:else if foot.says === 'unreached'}
          Go on writing, it is kept here.
        {:else if !isGone}
          {const isRefused = $derived(foot.says === 'thrown away' && foot.isFileRefused)}
          <!-- Before "Thrown away." it would say that of her file. -->
          <span class="why" role="status">{isRefused ? 'This server takes no files.' : ''}</span>
          {#if !isRefused}
            Only you see this so far. {hasFiles ? 'Words stay' : 'It stays'} for good, so no secrets.
            {#if hasFiles}<br />Files stay while there is room.{/if}
          {/if}
        {/if}
      </p>
    {/if}
  </div>
  {#if topics}
    <span class="topics" data-acts>
      {#each [...(topics.taken ? [topics.taken] : []), ...topics.others] as name (name)}
        <button
          onmousedown={keepFocus}
          type="button"
          class={{ taken: name === topics.taken }}
          onclick={() => topics.take(name)}
        >
          {name}
        </button>
      {/each}
    </span>
  {:else if places}
    <WhereRow {...places} />
  {:else if foot.says === 'near'}
    {const { topic, near } = $derived(foot)}
    <button
      onmousedown={keepFocus}
      type="button"
      class="read"
      onclick={() => onpostin(topic, true)}
    >
      Post in #{topic}
    </button>
    <button
      onmousedown={keepFocus}
      type="button"
      class="post"
      onclick={() => onpostin(near.name, false)}
    >
      Post in #{near.name}
    </button>
  {:else if foot.says === 'queued' || (foot.says === 'shut' && foot.was === 'queued')}
    <!-- It stands where Post stood, and is not meant by the second half of that press. -->
    <button
      onmousedown={keepFocus}
      type="button"
      class="read back"
      disabled={!canTakeBack}
      onclick={() => {
        if (!isRepeated()) ontakeback();
      }}
      onkeydown={ignoreHeld}
    >
      Take back
    </button>
  {:else if isOver}
    <button onmousedown={keepFocus} type="button" class="post" onclick={oncopy}>
      <span>Copy your words</span>
      {#if isCopied}<b>Copied</b>{/if}
    </button>
  {:else}
    {#if hasText && !isGone && hasEye}
      <button
        onmousedown={keepFocus}
        type="button"
        class={{ read: true, sign: true, lit: reading }}
        disabled={!canRead}
        onclick={onread}
      >
        <!-- On a phone "New post" with its pen stands right below. -->
        <Icon name={reading && !isPhone ? 'pen' : 'eye'} size={18} />{reading ? 'Write' : 'Read it'}
      </button>
    {/if}
    {const isLate = $derived(foot.says === 'late')}
    {const isRetry = $derived(!isLate && (canRetry || foot.says === 'unconfirmed'))}
    <button
      onmousedown={keepFocus}
      type="button"
      class={{ post: true, pale: leadsBack, open: swarm === null }}
      disabled={isRetry || isLate ? !canRetry : !hasText || (!canPost(foot) && !leadsBack)}
      {@attach notAsItWakes}
      onclick={() => {
        if (!isRepeated()) (isRetry || isLate ? onretry : onpost)();
      }}
      onkeydown={ignoreHeld}
    >
      <!-- It keeps its width whatever it says. -->
      <span>
        Post{#if swarm !== null}<span class={{ spoken: isShort }}>{` to ${swarm}`}</span>{/if}
      </span>
      {#if isRetry}<b>Retry</b>{:else if foot.says === 'posting'}<b>Posting</b>{/if}
    </button>
  {/if}
</footer>

<style>
  footer {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    min-height: 48px;
  }

  .says {
    display: grid;
    flex: 1;
    grid-template-columns: auto 1fr;
    gap: 2px 12px;
    align-items: center;
    min-width: 0;
    font-size: 13px;
    line-height: 18px;

    > p:last-child {
      grid-column: 1 / -1;
      min-height: 18px;
      text-wrap: balance;
    }
  }

  .one > p:last-child {
    display: none;
  }

  /* Its button stands beside the others whatever is missing, or it would move once that is known. */
  .left {
    grid-template-columns: 1fr auto;

    > p:last-child {
      grid-column: 1;
    }

    &:not(.one) > .tell {
      grid-area: 1 / 2 / span 2;
    }
  }

  .first {
    padding: 4px 0;
    font-size: 14.5px;
    line-height: 20px;
    text-wrap: balance;
  }

  b {
    color: var(--text-1);
    font-weight: 600;
  }

  /* It breaks before the name, and in it only if that alone is longer than a line. */
  .whole {
    display: inline-block;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .either {
    display: grid;
    align-items: center;

    > * {
      grid-area: 1 / 1;
    }
  }

  .why {
    color: var(--text-1);
    font-weight: 500;
  }

  button {
    flex: none;
    white-space: nowrap;
  }

  .first :global(:is(b, button)) {
    color: var(--text-1);
    font-weight: 600;
  }

  .first :global(button) {
    display: flex;
  }

  .tell {
    justify-self: start;
    height: 28px;
    padding: 0 10px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
    font-size: 13px;
    font-weight: 500;

    &:hover {
      background: var(--on);
    }
  }

  .read {
    display: flex;
    align-items: center;
    gap: 7px;
    height: 32px;
    padding: 0 11px;
    border-radius: 8px;
    background: var(--on);
    color: var(--text-1);
    font-weight: 500;

    &:hover:enabled {
      background: var(--press);
    }

    &:disabled {
      color: var(--text-3);
      cursor: default;
    }
  }

  .post {
    display: grid;
    place-items: center;
    height: 34px;
    padding: 0 14px;
    border-radius: 9px;
    background: var(--new);
    color: var(--on-new);
    font-weight: 600;

    > * {
      grid-area: 1 / 1;
      color: inherit;
    }

    &:is(:disabled, .pale) {
      background: var(--on);
      color: var(--text-3);
    }

    &:disabled {
      cursor: default;
    }
  }

  /* As wide as with a swarm in it, so that nothing moves once it is chosen. */
  .open {
    min-width: 127px;
  }

  .post:has(b) span {
    visibility: hidden;
  }

  /* Only the sign. Its word is still there for whoever does not see it. */
  @container writing (width < 836px) {
    .sign {
      overflow: hidden;
      gap: 40px;
      width: 40px;
    }
  }

  :global([data-size='phone']) {
    footer {
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0 4px;
      padding: 10px 10px 8px 18px;
      border-top: 1px solid var(--edge);
    }

    .says {
      display: contents;

      > p:last-child {
        display: block;
        min-height: 21px;
      }
    }

    p {
      flex: 1 0 100%;
      padding: 0;
      font-size: 13px;
      line-height: 21px;
    }

    .first {
      min-height: 21px;
      font-size: 14px;
    }

    button {
      order: 1;
      height: 44px;
      margin-top: 8px;
      border-radius: 12px;
      font-size: 15px;
    }

    .tell {
      margin-right: auto;
      padding: 0 13px;
    }

    /* It stands where the button that posts stood. */
    .back {
      padding: 0 15px;
      font-weight: 600;
    }

    .name {
      display: flex;
      align-items: center;
      gap: 9px;
      margin-left: -8px;
      padding: 0 13px 0 8px;
      background: var(--on);
      box-shadow: none;
    }

    /* As many as fit whole. */
    .topics {
      display: flex;
      flex: 1 0 100%;
      flex-wrap: wrap;
      order: 1;
      height: 52px;
      margin-left: -14px;
      overflow: hidden;

      button {
        padding: 0 14px;
        color: var(--text-2);
      }

      .taken {
        background: var(--on);
        color: var(--text-1);
        font-weight: 500;
      }
    }

    .open {
      min-width: 0;
    }

    .sign {
      width: 44px;
      padding: 0 13px;

      &:not(.lit) {
        background: none;
      }
    }
  }
</style>
