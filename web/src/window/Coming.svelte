<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import type { Board } from '../board/board';
  import type { Item } from '../wire';
  import Comment from './Comment.svelte';
  import { onceDrawn } from './drawn';
  import Waiting from './Waiting.svelte';

  type Props = {
    board: Board;
    /** New ones, at the end of all others. */
    comments: readonly Item[];
    /** What they scroll in. */
    box: HTMLElement | undefined;
    onletin: () => void;
    /** She has pressed for them. */
    onpress: () => void;
  };
  let { board, comments, box, onletin, onpress }: Props = $props();

  // Once some wait, the later ones wait as well, so that the order stays.
  let isWaiting = $state(false);

  /** They are drawn out of sight first. If there is room for all of them they simply come, because
   * nothing moves then. What she has sent herself and is not confirmed stands below them. */
  const tries: Attachment<HTMLElement> = (trial) =>
    onceDrawn(trial, () => {
      const { bottom = 0 } = box?.getBoundingClientRect() ?? {};
      const room = bottom - trial.getBoundingClientRect().top;
      if (room < trial.scrollHeight || trial.nextElementSibling) isWaiting = true;
      else onletin();
    });
</script>

{#if isWaiting}
  <Waiting count={comments.length} onclick={onpress} />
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
