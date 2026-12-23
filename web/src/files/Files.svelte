<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte';
  import Large from './Large.svelte';
  import { Motion } from './motion.svelte';
  import Picture from './Picture.svelte';
  import type { Taking as Became } from '../board/takings.svelte';
  import Row from './Row.svelte';
  import { isLoose } from '../markdown/words';
  import type { File } from '../wire';
  import { getOwner, inPieces, isReadable, lineOf, type Shown } from './shown';
  import Taking from './Taking.svelte';

  /** Files that stand directly after one another. */
  type Props = {
    shown: Shown[];
    /** Draws them where there is less room than in a post, each with `one`. */
    arranged?: Snippet<
      [
        openNamed: (name: string) => void,
        one: Snippet<[it: Shown, isSmall?: boolean, extras?: Snippet]>,
      ]
    >;
  };
  let { shown, arranged }: Props = $props();

  const owner = getOwner();
  const takingOf = (file?: File) => (file && owner?.taking?.(file)) ?? null;
  /** It stays, even if it goes while somebody looks at it. But what the server says when she takes it
   * back stands in the post, so then it closes. */
  let opened = $state.raw<{ name: string; taking: Became | null; at: number } | null>(null);
  const large = $derived.by(() => {
    const found = shown.find(({ file }) => file.name === opened?.name);
    return [null, 'asked', opened?.taking].includes(takingOf(found?.file)) ? found : undefined;
  });

  function open({ file }: Shown, at = 0): void {
    opened = { name: file.name, taking: takingOf(file), at };
  }

  function openNamed(name: string): void {
    const found = shown.find(({ file }) => file.name === name);
    if (found) open(found);
  }

  function step(by: 1 | -1) {
    const at = shown.findIndex(({ file }) => file.name === opened?.name);
    const others = by === 1 ? shown.slice(at + 1) : shown.slice(0, at).reverse();
    const next = others.find(({ file }) => file.kind.type === 'picture' && file.state === 'there');
    if (next) open(next);
  }

  let motions: ReadonlyMap<string, Motion> = new Map();
  function motionOf({ file, address }: Shown): Motion | null {
    if (file.kind.type !== 'picture') return null;
    // Whatever runs needs its address.
    const source = file.kind.moves && address ? null : (owner?.sourceOf?.(file.name) ?? null);
    if (!file.kind.moves && !source) return null;
    const known = motions.get(file.name);
    if (known) return known;
    const made = new Motion(address, () => owner?.readAgain(), source);
    motions = new Map([...motions, [file.name, made]]);
    return made;
  }
  onDestroy(() => motions.forEach((motion) => motion.stop()));
</script>

{#snippet one(it: Shown, isSmall = false, extras?: Snippet)}
  {#if it.file.state !== 'there'}
    <div class={{ gone: true, alone: !it.sentence }}>
      {#if it.sentence}<p class={{ loose: isLoose(it.sentence) }}>{it.sentence}</p>{/if}
      <p class="small">{lineOf(it.file)}</p>
      <Taking file={it.file} />
    </div>
  {:else if it.file.kind.type === 'picture'}
    <Picture
      file={it.file}
      address={it.address}
      sentence={it.sentence}
      width={it.file.kind.width}
      height={it.file.kind.height}
      {isSmall}
      waits={it.waits}
      motion={motionOf(it)}
      onlarge={(at) => open(it, at)}
      {extras}
    />
  {:else}
    {#if it.sentence}
      <p class={{ above: true, loose: isLoose(it.sentence) }}>{it.sentence}</p>
    {/if}
    <Row
      address={it.address}
      name={it.file.name}
      size={it.file.size}
      isTooLarge={it.file.kind.type === 'too_large'}
      opens={isReadable(it.file) ? owner?.pageOf?.(it.file) : undefined}
      onsave={owner?.readAgain}
    />
    <div class="below"><Taking file={it.file} /></div>
  {/if}
{/snippet}

<div class="files">
  {#if arranged}
    {@render arranged(openNamed, one)}
  {:else}
    <!-- No two files of a post have the same name. -->
    {#each inPieces(shown) as { first, small } (first.file.name + (small ? ' and those after it' : ''))}
      {#if small}
        <div class={{ few: true, said: first.sentence }}>
          {#each small as it (it.file.name)}{@render one(it, true)}{/each}
        </div>
        {#each small as { file } (file.name)}
          {#if owner?.taking?.(file)}<div class="below"><Taking {file} isNamed /></div>{/if}
        {/each}
      {:else}
        {@render one(first)}
      {/if}
    {/each}
  {/if}
  <!-- In here, or the text around gives it the distance of a paragraph. -->
  {#if large}
    <Large
      shown={large}
      motion={motionOf(large)}
      {step}
      author={owner?.author}
      readAgain={owner?.readAgain}
      at={opened?.at ?? 0}
      onclose={() => (opened = null)}
    />
  {/if}
</div>

<style>
  /* The margins of what stands first in here join that of the text around it. */
  .files > :global(figure),
  .gone {
    margin-top: 16px;
  }

  .files > :global(figure + figure) {
    margin-top: 18px;
  }

  .files:first-child > :global(:first-child) {
    margin-top: 0;
  }

  .above:not(:first-child) {
    margin-top: 16px;
  }

  .few {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 16px;

    &.said {
      display: block;
    }
  }

  /* A picture with its sentence has 4 above and below it, one without has not. */
  .few:not(.said) + :is(.said, .gone),
  :is(.said, .gone) + .few:not(.said) {
    margin-top: 20px;
  }

  .said + .gone {
    margin-top: 16px;
  }

  .small {
    margin-top: 4px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  .below {
    --above: 8px;
  }

  .alone {
    margin-top: -3px;

    .small {
      margin: 0;
    }
  }

  .files > :global(* + .row),
  :global(*) + .alone {
    margin-top: 9px;
  }

  :global([data-width='phone']) .small {
    line-height: 26px;
  }
</style>
