<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import type { Board } from '../board/board';
  import type { Item } from '../wire';
  import Comment from './Comment.svelte';
  import Waiting from './Waiting.svelte';

  type Props = {
    board: Board;
    /** New ones, at the end of all others. */
    comments: readonly Item[];
    /** What they scroll in. */
    box: HTMLElement | undefined;
    onletin: () => void;
  };
  let { board, comments, box, onletin }: Props = $props();

  // Once some wait, the later ones wait as well, so that the order stays.
  let isWaiting = $state(false);

  /** They are drawn out of sight first. If there is room for all of them they simply come, because
   * nothing moves then. What she has sent herself and is not confirmed stands below them. */
  const tries: Attachment<HTMLElement> = (trial) => {
    const measure = () => {
      if (!box) return;
      const room = box.getBoundingClientRect().bottom - trial.getBoundingClientRect().top;
      if (room < trial.scrollHeight || trial.nextElementSibling) isWaiting = true;
      else if (!trial.querySelector('.markdown:empty')) onletin();
    };
    let frame = 0;
    // Not in the middle of laying out, because it changes the page.
    const watcher = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    for (const comment of trial.children) watcher.observe(comment);
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
  };
</script>

{#if isWaiting}
  <Waiting count={comments.length} onclick={onletin} />
{:else}
  {#key comments}
    <div class="trial" inert {@attach tries}>
      {#each comments as comment (comment.item)}
        <!-- Set in as far as can be, where a text is highest. -->
        <Comment
          {board}
          {comment}
          answers={null}
          step={2}
          lines={[]}
          isFound={false}
          onreply={() => {}}
        />
      {/each}
    </div>
  {/key}
{/if}

<style>
  .trial {
    height: 0;
    overflow: hidden;
    visibility: hidden;
  }
</style>
