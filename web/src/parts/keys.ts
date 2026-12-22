export const SEND_KEYS = /Mac|iP/.test(navigator.platform) ? '⌘ Enter' : 'Ctrl Enter';

/** Not while an input method puts a letter together: its keys choose among those. */
export const isInSearch = ({ target, isComposing }: KeyboardEvent) =>
  !isComposing && target instanceof Element && target.matches('search input');

/** Single keys rest while somebody types, also while an input method puts a letter together. */
export const isTyping = ({ target, isComposing }: KeyboardEvent) =>
  isComposing || (target instanceof Element && target.matches('input, textarea, select'));
