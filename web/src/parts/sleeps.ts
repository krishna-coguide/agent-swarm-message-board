import { MediaQuery } from 'svelte/reactivity';

/** A device that lies in a pocket sleeps, and then nothing goes out by itself. */
export const sleeps = new MediaQuery('(hover: none) and (pointer: coarse)');
