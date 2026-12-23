// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

interface Window {
  writing: {
    text: string;
    note: string | null;
    reading: boolean;
    insert(at: number, words: string): void;
    /** Puts files where the caret is. */
    enclose(...names: string[]): Promise<void> | undefined;
  };
}
