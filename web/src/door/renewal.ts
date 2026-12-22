// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { newCredential } from './doors';

export const PATIENCE_MS = 10_000;

/** What the server says to the hash of a new password. `lost`: no answer, or no line to it. */
export type Swap = (sha256: string) => Promise<{ type: 'swapped' | 'refused' } | 'lost'>;

/** Why she has none. `no line`: nothing was sent. */
export type NoneMade = 'no line' | 'no answer' | 'failed';

/** What the menu knows of it. */
export type Renewing = {
  /** Null once the server has taken the new password, and the door shows it. */
  ask: () => Promise<NoneMade | null>;
  /** She does not want it any more. */
  drop: () => void;
};

/** A new password for somebody who is signed in. Nobody sees it before the server has taken it. */
export class Renewal {
  #credential = newCredential();
  #asked: ReturnType<Swap> | null = null;

  /** Again with the same password: an answer that was lost may have been a yes. */
  async ask(swap: Swap): Promise<'taken' | 'no answer' | 'failed'> {
    const asked = (this.#asked ??= this.#send(swap));
    const answer = await Promise.race([asked, afterPatience()]);
    if (answer === null) return 'no answer';
    this.#asked = null;
    if (answer === 'lost') return 'no answer';
    return answer.type === 'swapped' ? 'taken' : 'failed';
  }

  async #send(swap: Swap): ReturnType<Swap> {
    const answer = await swap(await sha256(this.#credential));
    // It can turn out so long after she was told, and then the next press asks anew.
    if (answer === 'lost') this.#asked = null;
    return answer;
  }

  /** The password, for the one who shows it. It is no longer here afterwards. */
  take(): string {
    const credential = this.#credential;
    this.#credential = '';
    return credential;
  }
}

const afterPatience = () =>
  new Promise<null>((resolve) => setTimeout(() => resolve(null), PATIENCE_MS));

async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
