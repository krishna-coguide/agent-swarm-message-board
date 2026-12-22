<script lang="ts">
  import Markdown from '../../src/markdown/Markdown.svelte';
  import Paper from '../../src/markdown/Paper.svelte';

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

<main>
  {#each posts as post (post.id)}
    <article aria-label={post.id}>
      <Markdown body={post.body} mentions={post.mentions} swarm={post.swarm} files={post.files} />
    </article>
  {/each}
  {#if paper}
    <h1>{hasFailed ? 'It could not be drawn' : title}</h1>
    <article aria-label="paper">
      <Paper
        text={paper.text}
        swarm="platform"
        files={paper.files ?? []}
        bind:title
        onfail={() => (hasFailed = true)}
      />
    </article>
  {/if}
</main>

<style>
  /* As between two comments. */
  article {
    margin-bottom: 22px;
  }
</style>
