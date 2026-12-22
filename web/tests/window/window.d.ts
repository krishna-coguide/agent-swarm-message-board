import type { Stake } from '../../src/board/stake';
import type { ScriptedBoard } from './scripted.svelte';

declare global {
  interface Window {
    board: ScriptedBoard;
    /** What signing out would lose. */
    stake?: Stake;
    /** She looks at all of her swarms. */
    isAll?: boolean;
  }
}
