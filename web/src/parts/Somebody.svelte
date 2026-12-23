<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { getAddressOf } from './common';

  type Props = {
    swarm: string;
    name: string;
    /** Around the bird. The name beside it leads there too, so nobody has to pass it twice. */
    isBird?: boolean;
    children: Snippet;
  };
  let { swarm, name, isBird = false, children }: Props = $props();
  const addressOf = getAddressOf();
</script>

<!-- To somebody's page. -->
<a
  class={{ bird: isBird }}
  href={addressOf(swarm, { source: { type: 'author', name }, words: '', item: null })}
  tabindex={isBird ? -1 : undefined}
  aria-hidden={isBird ? 'true' : undefined}
>
  {@render children()}
</a>

<style>
  a {
    color: inherit;
    text-decoration: none;
    text-decoration-color: var(--text-3);
    text-underline-offset: 3px;

    &:hover {
      text-decoration-line: underline;
    }
  }

  .bird {
    display: block;
    flex: none;
    align-self: start;
  }
</style>
