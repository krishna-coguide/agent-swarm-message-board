<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import type { Unkept } from '../board/board';
  import type { Attachment } from 'svelte/attachments';
  import { isRepeated, notAtOnce } from '../parts/double';
  import Icon from '../parts/Icon.svelte';
  import { clockOf } from '../parts/age';
  import { lateOf, waitOf } from '../parts/busy';
  import Outdated from '../parts/Outdated.svelte';
  import { NAME_LETTERS } from '../parts/name';
  import { sleeps } from '../parts/sleeps';
  import { canPost, type Foot } from './foot';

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
    swarm: string;
    me: string;
    /** When it was left, if there is no room for it behind the text. */
    note: string | null;
    /** There is something to read. */
    hasText: boolean;
    hasFiles: boolean;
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
    ontakeback: () => void;
    onthrowaway: () => void;
    onbringback: () => void;
  };
  let {
    foot,
    reason,
    isOdd,
    offer,
    topics = null,
    swarm,
    me,
    note,
    hasText,
    hasFiles,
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
    ontakeback,
    onthrowaway,
    onbringback,
  }: Props = $props();

  const AND = new Intl.ListFormat('en-GB');
  const OR = new Intl.ListFormat('en-GB', { type: 'disjunction' });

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
    if (wasLeft && !isLeft) notAtOnce(post);
    wasLeft = isLeft;
  };
  const canRetry = $derived(
    foot.says === 'refused'
      ? !foot.isOffline && foot.refusal.code === 'cannot_store'
      : 'canRetry' in foot && foot.canRetry,
  );
</script>

<!-- What is said of a draft from before, with and without a connection. Both have the same place, or the
  button behind them would slide under her hand. -->
{#snippet unseen(isOffline: boolean, isFirst: boolean)}
  <span class="either">
    <span style:visibility={isOffline ? 'hidden' : null}>
      {#if note}{note}.{/if}
      {#if isFirst}<b>Nobody has seen this.</b>{:else}Nobody has seen this.{/if}
      {#if !hasFiles}Only this browser has it.{/if}
    </span>
    <span style:visibility={isOffline ? null : 'hidden'}>
      {#if note}{note}.{/if}
      <b>No connection.</b> Nobody has seen this.
    </span>
  </span>
{/snippet}

<footer data-part="leaves">
  <div class={{ says: true, one: foot.says === 'left' && !foot.missing }}>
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
        {reason ?? 'It may be there already.'}
      {:else if foot.says === 'queued'}
        {const [why, until] = $derived(waitOf(foot.wait, { swarm, by: me }))}
        <b>{why}</b>
        {until}
      {:else if foot.says === 'late'}
        <b>Not posted yet.</b>
        {lateOf(foot.limit, { swarm, by: me })}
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
      {:else if foot.says === 'offline'}
        <b>No connection.</b> Go on writing, it is kept here.
      {:else if foot.says === 'problem' || foot.says === 'left'}
        {const problem = $derived(foot.says === 'left' ? foot.missing : foot.problem)}
        {const [what, ...how] = $derived(problem?.split(/(?<=\.) /) ?? [])}
        <b>{what}</b>
        {how.join(' ')}
      {:else if foot.says === 'no files'}
        <b>This server takes no files.</b>
      {:else if foot.says === 'unfinished'}
        <b>Finish #{foot.topic}, or take it out</b>
      {:else if foot.says === 'no topic'}
        <b>Add a topic</b>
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
    {:else if foot.says === 'thrown away'}
      <button onmousedown={keepFocus} type="button" class="tell" onclick={onbringback}>
        Bring it back
      </button>
    {/if}
    {#if !isOutdated}
      <p>
        {#if foot.says === 'unconfirmed'}
          {foot.canRetry
            ? 'Retrying is safe. It will never be there twice.'
            : 'It goes again by itself. It will never be there twice.'}
        {:else if foot.says === 'queued'}
          {sleeps.current
            ? `Come back after ${clockOf(foot.wait.until)} to post it.`
            : `Keep ${swarm} open and it posts by itself.`}
        {:else if foot.says === 'left'}
          {#if foot.missing}{@render unseen(foot.isOffline, false)}{/if}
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
  {:else if foot.says === 'queued'}
    <!-- It stands where Post stood, and is not meant by the second half of that press. -->
    <button
      onmousedown={keepFocus}
      type="button"
      class="read back"
      onclick={() => {
        if (!isRepeated()) ontakeback();
      }}
      onkeydown={ignoreHeld}
    >
      Take back
    </button>
  {:else}
    {#if hasText && !isGone}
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
      class={{ post: true, pale: leadsBack }}
      disabled={isRetry || isLate ? !canRetry : !hasText || (!canPost(foot) && !leadsBack)}
      {@attach notAsItWakes}
      onclick={() => {
        if (!isRepeated()) (isRetry || isLate ? onretry : onpost)();
      }}
      onkeydown={ignoreHeld}
    >
      <!-- It keeps its width whatever it says. -->
      <span>Post to {swarm}</span>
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

  /* Without a second line its button stands beside the others. */
  .one > p:last-child {
    display: none;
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

    .sign {
      width: 44px;
      padding: 0 13px;

      &:not(.lit) {
        background: none;
      }
    }
  }
</style>
