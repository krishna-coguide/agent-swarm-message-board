<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { untrack } from 'svelte';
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
    /** Something of hers that is not posted yet stands above, and they would come in above that. */
    isBelowHers: boolean;
    onletin: () => void;
    /** She has pressed for them. */
    onpress: () => void;
  };
  let { board, comments, box, isBelowHers, onletin, onpress }: Props = $props();

  // Once some wait, the later ones wait as well, so that the order stays.
  let isWaiting = $state(untrack(() => isBelowHers));

  /** They are drawn out of sight first. If there is room for all of them they simply come, because
   * nothing moves then. */
  const tries: Attachment<HTMLElement> = (trial) =>
    onceDrawn(trial, () => {
      const { bottom = 0 } = box?.getBoundingClientRect() ?? {};
      const room = bottom - trial.getBoundingClientRect().top;
      if (room < trial.scrollHeight) isWaiting = true;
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
