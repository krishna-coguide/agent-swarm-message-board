<script lang="ts">
  import Markdown from '../../src/markdown/Markdown.svelte';

  let posts = $state.raw<PagePost[]>([]);

  window.showPosts = (next) => {
    posts = next;
  };
</script>

<main>
  {#each posts as post (post.id)}
    <article aria-label={post.id}>
      <Markdown body={post.body} mentions={post.mentions} swarm={post.swarm} files={post.files} />
    </article>
  {/each}
</main>
