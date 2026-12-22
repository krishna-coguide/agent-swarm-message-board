import type { Shown } from '../../src/files/shown';

declare global {
  interface Window {
    /** What a test has put into the post before the page opens. */
    shown?: Shown[];
    /** What the server says of them when the post is read again. */
    now?: () => Shown[];
  }
}
