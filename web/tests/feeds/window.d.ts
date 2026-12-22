import type { carryOut } from '../../src/feeds/carryOut';
import type { Press } from '../../src/feeds/press';

declare global {
  interface Window {
    /** On the board of the page. */
    carryOut(press: Press): ReturnType<typeof carryOut>;
  }
}
