<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import Markdown from '../../src/markdown/Markdown.svelte';
  import Paper from '../../src/markdown/Paper.svelte';
  import Prose from '../../src/parts/Prose.svelte';

  let width = $state(innerWidth);
  let posts = $state.raw<PagePost[]>([]);
  let paper = $state.raw<PagePaper | null>(null);
  let title = $state<string | null>();
  let hasFailed = $state(false);

  window.showPosts = (next) => {
    posts = next;
  };
  window.showPaper = (next) => {
    paper = next;
    title = undefined;
    hasFailed = false;
  };
</script>

<svelte:window bind:innerWidth={width} />

<!-- Drawn as in the application, or the tests would not see what the look undoes. -->
<main data-width={width > 760 ? 'wide' : 'phone'}>
  {#each posts as post (post.id)}
    <article aria-label={post.id}>
      <Prose>
        <Markdown body={post.body} mentions={post.mentions} swarm={post.swarm} files={post.files} />
      </Prose>
    </article>
  {/each}
  {#if paper}
    <h1>{hasFailed ? 'It could not be drawn' : title}</h1>
    <article aria-label="paper">
      <Prose>
        <Paper
          text={paper.text}
          swarm="platform"
          files={paper.files ?? []}
          bind:title
          onfail={() => (hasFailed = true)}
        />
      </Prose>
    </article>
  {/if}
</main>

<style>
  /* As on the phone. */
  main {
    padding: 0 18px;
  }

  /* As between two comments. */
  article {
    margin-bottom: 22px;
  }
</style>
