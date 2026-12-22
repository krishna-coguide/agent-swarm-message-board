export const SEND_KEYS = /Mac|iP/.test(navigator.platform) ? '⌘ Enter' : 'Ctrl Enter';

/** Not while an input method puts a letter together: its keys choose among those. */
export const isInSearch = ({ target, isComposing }: KeyboardEvent) =>
  !isComposing && target instanceof Element && target.matches('search input');

const isField = (target: EventTarget | null) =>
  target instanceof Element && target.matches('input, textarea, select');

/** The last thing she did was to write in a field. If it goes away under her hands, the rest of her
 * word would be single keys, and vote: so they rest until she does something else herself. */
let isWriting = false;
for (const type of ['pointerdown', 'click', 'popstate'])
  addEventListener(type, () => (isWriting = false), true);
addEventListener(
  'keydown',
  ({ key, target, ctrlKey, metaKey }) => {
    // Where a text has lines, Enter and the arrows belong to writing it.
    const hasLines = target instanceof HTMLTextAreaElement;
    const isLeaving =
      ['Escape', 'Tab'].includes(key) ||
      (key.startsWith('Arrow') && !hasLines) ||
      (key === 'Enter' && (hasLines ? ctrlKey || metaKey : isField(target)));
    if (isLeaving) isWriting = false;
    else if (isField(target)) isWriting = true;
  },
  true,
);

/** Single keys rest while somebody types, also while an input method puts a letter together. */
export const isTyping = ({ target, isComposing }: KeyboardEvent) =>
  isComposing || isField(target) || isWriting;
