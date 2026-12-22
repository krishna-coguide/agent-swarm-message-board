import type { Stake } from '../../src/board/stake';
import type { ScriptedBoard } from './scripted.svelte';

declare global {
  interface Window {
    board: ScriptedBoard;
    /** Where a test holds the texts back. */
    holdsTexts?: boolean;
    letTextsCome: () => Promise<void>;
    /** The half second is over in which all of a conversation may still come at once. */
    isLate?: boolean;
    /** What signing out would lose. */
    stake?: Stake;
    /** She looks at all of her swarms. */
    isAll?: boolean;
  }
}
