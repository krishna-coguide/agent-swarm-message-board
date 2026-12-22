import type { Opened } from './world.svelte';

declare global {
  interface Window {
    opened: Opened;
  }
}
