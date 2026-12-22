// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { lengthOf } from './length';

// About what a screen shows.
const STILL_MAX_PIXELS = 4_000_000;

/** A browser lets go of an `<img>` when it needs room, and never of this: ten photos of a phone would
 * take half a gigabyte. */
async function lighter(picture: ImageBitmap): Promise<ImageBitmap> {
  const { width, height } = picture;
  const scale = Math.sqrt(STILL_MAX_PIXELS / (width * height));
  if (scale >= 1) return picture;
  const light = await createImageBitmap(picture, {
    resizeWidth: Math.max(1, Math.round(width * scale)),
    resizeHeight: Math.max(1, Math.round(height * scale)),
    resizeQuality: 'high',
  });
  picture.close();
  return light;
}

/** A picture that moves. It lies still on its first frame, and once somebody presses it runs once.
 * Also one that is drawn from its own bytes, because the server may not have it: that lies still. */
export class Motion {
  /** The first frame. */
  still = $state.raw<ImageBitmap | null>(null);
  /** In milliseconds. Null if the file does not say it: then it runs until it is stopped. */
  length = $state<number | null>(null);
  /** Where it runs from. Null while it lies still. */
  running = $state<string | null>(null);
  isLost = $state(false);
  #isAsked = false;
  #runs = 0;
  #hasBegun = false;
  #end: ReturnType<typeof setTimeout> | undefined;

  constructor(
    readonly address: string,
    readonly onlost: () => void,
    readonly source: Blob | null = null,
  ) {}

  async load(): Promise<void> {
    if (this.#isAsked) return;
    this.#isAsked = true;
    this.isLost = false;
    try {
      this.still = this.source
        ? await lighter(await createImageBitmap(this.source))
        : await createImageBitmap(await this.#fetch());
    } catch {
      this.lose();
    }
  }

  async #fetch(): Promise<Blob> {
    const response = await fetch(this.address);
    if (!response.ok) throw new Error(response.statusText);
    const file = await response.blob();
    this.length = lengthOf(new DataView(await file.arrayBuffer()));
    if (this.#hasBegun) this.begin();
    return file;
  }

  lose(): void {
    this.stop();
    this.isLost = true;
    this.#isAsked = false;
    this.onlost();
  }

  /** The same address would go on in the middle, or not move at all any more. */
  play(): void {
    if (this.isLost) return;
    this.#runs += 1;
    this.running = this.#runs === 1 ? this.address : `${this.address}?${this.#runs}`;
  }

  /** Called when it is seen to run, for each place where it is shown. The first one counts. */
  begin(): void {
    this.#hasBegun = true;
    if (this.length !== null) this.#end ??= setTimeout(() => this.stop(), this.length);
  }

  stop(): void {
    clearTimeout(this.#end);
    this.#end = undefined;
    this.#hasBegun = false;
    this.running = null;
  }
}
