<script lang="ts">
  import Bird from '../bird/Bird.svelte';
  import Icon from '../parts/Icon.svelte';
  import { reasonOf } from '../parts/refusal';
  import { canPost, type Foot } from './foot';

  type Props = {
    foot: Foot;
    /** What a thumb can take: a name, with its bird, or something to do. */
    offer: { bird: string | null; words: string; take: () => void } | null;
    swarm: string;
    /** When it was left, if there is no room for it behind the text. */
    note: string | null;
    /** There is something to read. */
    hasText: boolean;
    reading: boolean;
    onread: () => void;
    ontell: (name: string) => void;
    onpost: () => void;
    onretry: () => void;
    /** Posts it with this topic in place of the one that looks like another. */
    onpostin: (name: string, isNew: boolean) => void;
    onthrowaway: () => void;
    onbringback: () => void;
  };
  let {
    foot,
    offer,
    swarm,
    note,
    hasText,
    reading,
    onread,
    ontell,
    onpost,
    onretry,
    onpostin,
    onthrowaway,
    onbringback,
  }: Props = $props();

  const AND = new Intl.ListFormat('en-GB');
  const OR = new Intl.ListFormat('en-GB', { type: 'disjunction' });

  // The foot stands right under what is open above it. If a press closed that first, the button would
  // move away under it, and no click would come. On a phone the keyboard stays as well.
  const keepFocus = (event: MouseEvent) => event.preventDefault();

  // From the press on nothing of it can be changed, and nobody knows whether others see it already.
  const isGone = $derived(foot.says === 'posting' || foot.says === 'unconfirmed');
  const canRetry = $derived(
    foot.says === 'unconfirmed'
      ? foot.canRetry
      : foot.says === 'refused' && foot.refusal.code === 'cannot_store',
  );
</script>

{#snippet names(list: string[], format: Intl.ListFormat)}
  {#each format.formatToParts(list) as { type, value }, index (index)}
    {#if type === 'element'}<b>{value}</b>{:else}{value}{/if}
  {/each}
{/snippet}

<footer data-part="leaves">
  <div class="says">
    <p class="first" role="status">
      {#if foot.says === 'posting' || foot.says === 'told'}
        {const told = $derived(foot.says === 'told' ? foot.names : foot.told)}
        {#if told.length > 0}<span>{@render names(told, AND)} will be told</span>{/if}
      {:else if foot.says === 'unconfirmed'}
        <b>Not confirmed.</b>
        {foot.refusal ? reasonOf(foot.refusal) : 'It may be there already.'}
      {:else if foot.says === 'near'}
        <b>Did you mean #{foot.near.name}?</b>
        It has {foot.near.posts}
        {foot.near.posts === 1 ? 'post' : 'posts'}.
      {:else if foot.says === 'refused'}
        <b>Not posted.</b> {reasonOf(foot.refusal)}
      {:else if foot.says === 'left'}
        {#if note}{note}.{/if}
        <b>Nobody has seen this.</b> Only this browser has it.
      {:else if foot.says === 'thrown away'}
        <b>Thrown away.</b>
      {:else if foot.says === 'offline'}
        <b>No connection.</b> Go on writing, it is kept here.
      {:else if foot.says === 'problem'}
        {const [what, ...how] = $derived(foot.problem.split(/(?<=\.) /))}
        <b>{what}</b>
        {how.join(' ')}
      {:else if foot.says === 'no topic'}
        <b>Add a topic</b>
      {:else if foot.says === 'nobody'}
        <span>Nobody here is called {@render names(foot.names, OR)}</span>
      {:else if foot.name}
        <b>{foot.name} may miss this</b>
      {:else}
        <b>Nobody named yet.</b> Tell somebody with @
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
    <p>
      {#if foot.says === 'unconfirmed'}
        {foot.canRetry
          ? 'Retrying is safe. It will never be there twice.'
          : 'It goes again by itself. It will never be there twice.'}
      {:else if !isGone && foot.says !== 'left'}
        Nobody sees this yet. It stays for good, so no secrets.
      {/if}
    </p>
  </div>
  {#if foot.says === 'near'}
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
  {:else}
    {#if hasText && !isGone}
      <button onmousedown={keepFocus} type="button" class="read sign" onclick={onread}>
        <Icon name={reading ? 'pen' : 'eye'} size={18} />{reading ? 'Write' : 'Read it'}
      </button>
    {/if}
    {#if canRetry || foot.says === 'unconfirmed'}
      <button
        onmousedown={keepFocus}
        type="button"
        class="post"
        disabled={!canRetry}
        onclick={onretry}
      >
        Retry
      </button>
    {:else}
      <button
        onmousedown={keepFocus}
        type="button"
        class={{ post: true, pale: foot.says === 'left', posting: foot.says === 'posting' }}
        disabled={!canPost(foot) && foot.says !== 'left'}
        onclick={onpost}
      >
        <!-- It keeps its width while it says "Posting". -->
        <span>Post to {swarm}</span>
        {#if foot.says === 'posting'}<b>Posting</b>{/if}
      </button>
    {/if}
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

    > :last-child {
      grid-column: 1 / -1;
      min-height: 18px;
    }
  }

  .first {
    padding: 4px 0;
    font-size: 14.5px;
    line-height: 20px;
  }

  b {
    color: var(--text-1);
    font-weight: 600;
  }

  button {
    flex: none;
    white-space: nowrap;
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

    &:hover {
      background: var(--press);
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

  .posting span {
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

    .name {
      display: flex;
      align-items: center;
      gap: 9px;
      margin-left: -8px;
      padding: 0 13px 0 8px;
      background: var(--on);
      box-shadow: none;
    }

    .sign {
      width: 44px;
      padding: 0 13px;
      background: none;
    }
  }
</style>
