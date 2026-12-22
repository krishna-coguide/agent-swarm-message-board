<script lang="ts">
  import { getNow } from '../parts/clock.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { Follows } from '../wire';
  import { keepsRoom } from './keepsRoom';
  import Naming from './Naming.svelte';
  import Sentence from './Sentence.svelte';
  import type { Shaping } from './shaping.svelte';
  import { smallLineOf, spokenLine } from './smallLine';

  type Props = {
    shaping: Shaping;
    /** Where she came from, and what it is called. */
    back: { href: string; name: string };
    /** The word above or below the marked one in the names she chooses from. Null: there is none. */
    beside: (by: 1 | -1) => Follows | null;
    /** Escape, with nothing open any more. */
    onleave: () => void;
  };
  let { shaping, back, beside, onleave }: Props = $props();

  let sentence: Sentence;

  function putBack(part: Follows, isByKey: boolean): void {
    shaping.putBack(part);
    // The button is gone with that. A finger would get a keyboard.
    if (isByKey) sentence.focus();
  }

  const now = getNow();
  const moment = $derived(shaping.momentAt(now()));
  const small = $derived(smallLineOf(moment, now()));

  /** What she has just done to a word. */
  let word = $state('');
  const isOfWords = $derived(!moment.naming && !moment.last && moment.hand?.type !== 'ends');
</script>

<header>
  <a href={back.href}><Icon name="back" size={16} />{back.name}</a>
  <!-- While she chooses, no name slips away from under her hand. -->
  <div {@attach shaping.choosing && keepsRoom}>
    <div class="all">
      <Sentence
        bind:this={sentence}
        {shaping}
        {beside}
        {onleave}
        line={spokenLine(small)}
        bind:before={word}
      />
      <Naming {shaping} {moment} {small} before={isOfWords ? word : ''} onback={putBack} />
    </div>
  </div>
</header>

<style>
  header {
    padding: 14px 20px 14px 24px;
  }

  .all {
    display: flow-root;
  }

  a {
    display: flex;
    align-items: center;
    gap: 3px;
    width: fit-content;
    height: 24px;
    margin: 0 0 6px -5px;
    color: var(--text-2);
    font-size: 13px;
    font-weight: 500;
    text-decoration: none;

    &:hover {
      color: var(--text-1);
    }
  }

  :global(:is([data-width='middle'], [data-width='narrow'])) header {
    padding-inline: 20px 14px;
  }

  :global([data-width='phone']) {
    header {
      padding: 0 18px 14px;
    }

    a {
      height: 48px;
      margin-bottom: 2px;
      font-size: 15px;
    }
  }
</style>
