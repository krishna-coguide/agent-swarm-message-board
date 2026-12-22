import type { Data } from '../window/scripted.svelte';

declare global {
  interface Window {
    start?: Partial<Data>;
  }
}
