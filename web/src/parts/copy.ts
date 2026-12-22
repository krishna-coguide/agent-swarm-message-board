// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** The clipboard of the browser is there only over https, this way everywhere. `shown` is where the text
 * stands: without something selected not every browser copies. False if nothing was copied. Then it stays
 * selected, to be copied by hand. */
export function copyText(text: string, shown: Element): boolean {
  let isPut = false;
  getSelection()?.selectAllChildren(shown);
  const put = (event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    event.clipboardData.setData('text/plain', text);
    event.preventDefault();
    isPut = true;
  };
  document.addEventListener('copy', put, { capture: true });
  const isCopied = document.execCommand('copy') && isPut;
  document.removeEventListener('copy', put, { capture: true });
  if (isCopied) getSelection()?.removeAllRanges();
  return isCopied;
}
