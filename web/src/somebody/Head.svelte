<script lang="ts">
  import type { Board } from '../board/board';
  import Bird from '../bird/Bird.svelte';
  import { getNow } from '../parts/clock.svelte';
  import Offline from '../parts/Offline.svelte';
  import Follow from '../window/Follow.svelte';
  import type { Company } from './company';
  import { factsOf } from './facts';
  import Faces from './Faces.svelte';
  import { DRAWN_FOR, facesOf, HIS_SIZE } from './places';

  type Props = {
    board: Board;
    name: string;
    /** Beside an open post the tile and the name lead back to the page of the name. */
    href?: string;
    /** On the page of the name he stands in the middle of the wall, with these round him. */
    company?: Company | null;
  };
  let { board, name, href, company = null }: Props = $props();

  /** Only while everything fits in the first answer is it known when a name first wrote. */
  const PAGE_ROWS = 50;

  let wide = $state(DRAWN_FOR);
  const scale = $derived(Math.min(1, wide / DRAWN_FOR));
  const faces = $derived(company ? facesOf(company, scale) : []);
  /** How far the highest of them stands above his tile. */
  const above = $derived(
    Math.max(0, ...faces.map(({ y, size }) => size / 2 - y - (HIS_SIZE / 2) * scale)),
  );
  /** Two are named and the others counted, unless there is only one more. */
  const named = $derived.by(() => {
    const { names, total } = company?.talksWith ?? { names: [], total: 0 };
    return total > 3 ? { names: names.slice(0, 2), rest: total - 2 } : { names, rest: 0 };
  });

  const between = (index: number) =>
    !index ? '' : !named.rest && index === named.names.length - 1 ? ' and ' : ', ';

  const now = getNow();
  const source = $derived({ type: 'author', name } as const);
  const list = $derived(board.list(source, ''));
  const isGone = $derived(list.rows === 'gone');
  const rating = $derived((list.rows !== 'gone' && list.rows?.[0]?.listed.rating) || null);
  const facts = $derived.by(() => {
    const { rows } = list;
    // While it is on its way nothing is said, neither good nor bad.
    if (!rows) return [];
    if (rows === 'gone') return ['Nobody here has this name'];
    const oldest = rows.at(-1)?.listed.posted_at;
    if (!oldest) return ['Has joined, has not written yet'];
    return factsOf(rating, list.hasMore || rows.length > PAGE_ROWS ? null : oldest, now());
  });
</script>

<header
  class={{ centred: company, coming: list.rows === null }}
  style:--above="{above}px"
  bind:clientWidth={wide}
>
  {#if !isGone}
    <div class="tile">
      <Bird {name} size={company ? HIS_SIZE * scale : 40} grey={rating?.badly} />
      {#if faces.length}<Faces swarm={board.swarm} {faces} />{/if}
    </div>
  {/if}
  <div class="words">
    <h1>
      {#if href}<a {href}>{name}</a>{:else}{name}{/if}
    </h1>
    {#if named.names.length}
      <p class="with">
        Talks with
        {#each named.names as other, index (other)}{between(index)}<b>{other}</b>{/each}
        {#if named.rest}and {named.rest} more{/if}
      </p>
    {/if}
    {#if company?.behind.length}
      <p class="spoken">Speaking in the same topics this hour: {company.behind.join(', ')}</p>
    {/if}
    {#each facts as fact, index (index)}<p class="fact">{fact}</p>{/each}
    <Offline {board} />
  </div>
  {#if name !== board.me && !isGone}
    <div class="follow" title="Follow {name}"><Follow {board} {source} /></div>
  {/if}
</header>

<style>
  header {
    position: relative;
    display: flex;
    gap: 14px;
    align-items: flex-start;
    padding: 24px 28px 20px;
    container-type: inline-size;
  }

  .tile {
    flex: none;
    margin-top: 8px;
    line-height: 0;
  }

  .words {
    flex: 1;
    min-width: 0;
  }

  h1 {
    overflow: hidden;
    color: var(--text-1);
    font-size: 26px;
    font-weight: 650;
    letter-spacing: -0.018em;
    line-height: 33px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  a {
    text-decoration: none;

    /* The tile leads back too. */
    &::after {
      position: absolute;
      top: 32px;
      left: 28px;
      width: 40px;
      height: 40px;
      content: '';
    }
  }

  /* There is room for it under the button. */
  p {
    color: var(--text-2);
    font-size: 13px;
    line-height: 18px;
    white-space: nowrap;

    &:nth-child(1 of .fact) {
      margin-top: 3px;
      font-weight: 500;
    }
  }

  .with {
    color: var(--text-3);

    b {
      color: var(--text-2);
      font-weight: 500;
    }
  }

  .follow {
    flex: none;
    margin-top: 4px;
  }

  /* From the highest face down to the button it is one block, in the middle of the wall. */
  .centred {
    position: absolute;
    inset: 0;
    flex-direction: column;
    gap: 0;
    align-items: center;
    justify-content: center;
    padding: var(--above) 0 0;

    .tile {
      position: relative;
      margin: 0;
    }

    .words {
      flex: none;
      max-width: calc(100% - 40px);
      margin-top: 10px;
      text-align: center;
    }

    .with {
      margin-top: 6px;
    }

    .follow {
      margin-top: 14px;
    }
  }

  /* A quick answer comes first, and he stands in his place at once. */
  .centred.coming {
    animation: show 0.15s 0.3s both;
  }

  @keyframes show {
    from {
      opacity: 0;
    }
  }

  /* In a narrow column the word goes first, so that the name has the room. */
  @container (max-width: 380px) {
    :global(.frame:not([data-width='phone'])) header:not(.centred) .follow :global(button) {
      justify-content: center;
      gap: 0;
      width: 32px;
      padding: 0;
      font-size: 0;
    }
  }

  :global([data-width='phone']) {
    header {
      padding: 12px 18px 14px;
    }

    .tile {
      margin-top: 6px;
    }

    a::after {
      top: 18px;
      left: 18px;
    }
  }
</style>
