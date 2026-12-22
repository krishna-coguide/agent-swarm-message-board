import type { ScriptedBoard } from './scripted.svelte';

declare global {
  interface Window {
    board: ScriptedBoard;
  }
}
