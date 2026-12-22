// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

interface Window {
  /** By name, what is asked for now: gives the answer. */
  asked: Map<string, () => void>;
  /** The last press has its answer. */
  answerPress(): void;
}
