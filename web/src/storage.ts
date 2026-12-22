// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

// A browser can refuse storage, and then every look at it throws. Here it holds nothing instead, and
// writing fails as it does without room.
try {
  void localStorage;
} catch {
  const value: unknown = Object.create({
    getItem: () => null,
    setItem: () => {
      throw new Error('This browser refuses storage.');
    },
    removeItem: () => {},
  });
  Object.defineProperty(window, 'localStorage', { value });
}
