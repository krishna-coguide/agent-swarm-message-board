<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { isRepeated, letThrough, notAtOnce } from '../parts/double';
  import { pointsAt } from './pointsAt';

  /** A button whose word changes under her hand, and with it what a press does. The second press of a
   * double one never meets the next word, and nothing shows it. It is the same button through all its
   * words, and never `disabled`: then no browser says when a press began. How it looks, whoever shows it
   * says. */
  type Props = {
    word: string;
    /** It takes no press, and stays where it is. */
    isResting?: boolean;
    /** What this press does is said to her already, where it must not happen unsaid. */
    isSaid?: boolean;
    /** `wasSaid`: also when the press began. A hand that trembles can make it be said in the middle. */
    onpress: (wasSaid: boolean) => void;
    /** Her pointer or the focus of her keyboard has come to it, or gone. Not a finger, which comes with
     * each tap, and not when it has moved under a pointer that lies still. */
    onpoint?: (isHere: boolean) => void;
  };
  let { word, isResting = false, isSaid = true, onpress, onpoint }: Props = $props();

  type Pressed = MouseEvent & { currentTarget: HTMLElement };
  type Begun = { word: string; isSaid: boolean; isKey: boolean };
  /** How it stood when her pointer or a key went down, and has not come up yet. */
  let begun: Begun | null = null;
  const begin = (isKey: boolean) => (begun = { word, isSaid, isKey });
  const forget = () => (begun = null);

  let isOver = false;
  let hasFocus = false;
  /** The word that stood there when she came. The next one is under her hand by itself, and that this
   * trembles does not say it: she leaves and comes back, or a press asks first. */
  let said: string | null = null;
  function point(over: boolean, focused: boolean): void {
    [isOver, hasFocus] = [over, focused];
    const isHere = over || focused;
    if (isHere === (said !== null)) return;
    said = isHere ? word : null;
    onpoint?.(isHere);
  }

  function press({ detail, currentTarget }: Pressed): void {
    // A screen reader presses without either, as a key does, and what was begun before is not its own.
    const own = begun?.isKey === (detail === 0) ? begun : null;
    forget();
    if (isResting || (own && own.word !== word)) return;
    // The second one of a double click, also of one so slow that the half second is over. A finger has no
    // such number in Firefox and Safari.
    if (detail === 2 || isRepeated()) return;
    const wasSaid = isSaid && (own?.isSaid ?? true);
    // The next press can do more than this one.
    if (!wasSaid) letThrough(currentTarget);
    onpress(wasSaid);
  }

  function hearKey(event: KeyboardEvent): void {
    // What `notAtOnce` has stopped does not begin anything: held down, a key comes again and again.
    if (!event.defaultPrevented && (event.key === 'Enter' || event.key === ' ')) begin(true);
  }

  const calm = (button: HTMLElement) => {
    void word;
    return notAtOnce(button);
  };
  /** Said by a press, here or beside it, and not because she has come to it. */
  const calmOnceAsked = (button: HTMLElement) => {
    if (isSaid && said !== word) letThrough(button);
  };
</script>

<!-- The pointer stays over it while the button takes none, so the ground stays, and the focus too. -->
<span
  role="presentation"
  onpointermove={(event) => pointsAt(event) && point(true, hasFocus)}
  onpointerleave={() => point(false, hasFocus)}
  onmousedown={(event) => event.target === event.currentTarget && event.preventDefault()}
>
  <button
    type="button"
    aria-disabled={isResting}
    onpointerdown={({ pointerType }) => {
      // First, or the press that makes it said would count as one that knew.
      begin(false);
      // It can have come to lie under a mouse that has not moved since. The focus that it gets from this
      // press would else say that she has gone.
      if (pointerType === 'mouse') point(true, hasFocus);
    }}
    onfocus={({ currentTarget }) => point(isOver, currentTarget.matches(':focus-visible'))}
    onblur={() => {
      forget();
      point(isOver, false);
    }}
    onclick={press}
    onkeydown={hearKey}
    {@attach calm}
    {@attach calmOnceAsked}
  >
    {word}
  </button>
</span>

<style>
  span {
    display: inline-flex;
    /* For the ring round the button, which takes it from here. */
    border-radius: inherit;
  }
</style>
