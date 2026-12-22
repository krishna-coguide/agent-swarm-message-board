<script lang="ts">
  import { notAtOnce } from '../parts/double';
  import { pointsAt } from './pointsAt';

  /** A button whose word changes under her hand, and with it what a press does. The second press of a
   * double one never meets the next word, and nothing shows it. It is the same button through all its
   * words, and never `disabled`: then no browser says when a press began. How it looks, whoever shows it
   * says. */
  type Props = {
    word: string;
    /** It takes no press, and stays where it is. */
    isResting?: boolean;
    onpress: () => void;
    /** Her pointer or the focus of her keyboard has come to it, or gone. Not a finger, which comes with
     * each tap, and not when it has moved under a pointer that lies still. */
    onpoint?: (isHere: boolean) => void;
  };
  let { word, isResting = false, onpress, onpoint }: Props = $props();

  /** What stood there when her pointer or a key went down, and has not come up yet. */
  let begun: { word: string; isKey: boolean } | null = null;
  const forget = () => (begun = null);

  let isOver = false;
  let hasFocus = false;
  /** The word she was at when it was last said. The next one is said when she moves again. */
  let said: string | null = null;
  function point(over: boolean, focused: boolean): void {
    [isOver, hasFocus] = [over, focused];
    const at = over || focused ? word : null;
    if (at === said) return;
    said = at;
    onpoint?.(at !== null);
  }

  function press({ detail }: MouseEvent): void {
    const { word: meant = word, isKey = false } = begun ?? {};
    forget();
    // A screen reader presses without either, as a key does, and what was begun before is not its own.
    const isOld = meant !== word && isKey === (detail === 0);
    // The second one of a slow double click. A third one is meant.
    if (!isResting && !isOld && detail !== 2) onpress();
  }

  function hearKey(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    // Held down it presses again and again.
    if (event.repeat) event.preventDefault();
    else begun = { word, isKey: true };
  }

  const calm = (button: HTMLElement) => {
    void word;
    return notAtOnce(button);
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
    onpointerdown={() => (begun = { word, isKey: false })}
    onfocus={({ currentTarget }) => point(isOver, currentTarget.matches(':focus-visible'))}
    onblur={() => {
      forget();
      point(isOver, false);
    }}
    onclick={press}
    onkeydown={hearKey}
    {@attach calm}
  >
    {word}
  </button>
</span>

<style>
  span {
    display: inline-flex;
  }
</style>
