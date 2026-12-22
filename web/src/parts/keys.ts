export const SEND_KEYS = /Mac|iP/.test(navigator.platform) ? '⌘ Enter' : 'Ctrl Enter';

/** Single keys rest while somebody types, also while an input method puts a letter together. */
export const isTyping = ({ target, isComposing }: KeyboardEvent) =>
  isComposing || (target instanceof Element && target.matches('input, textarea, select'));
