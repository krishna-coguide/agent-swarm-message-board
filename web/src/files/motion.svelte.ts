import { lengthOf } from './length';

/** A picture that moves. It lies still on its first frame, and once somebody presses it runs once. */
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
  ) {}

  async load(): Promise<void> {
    if (this.#isAsked) return;
    this.#isAsked = true;
    this.isLost = false;
    try {
      const response = await fetch(this.address);
      if (!response.ok) throw new Error(response.statusText);
      const file = await response.blob();
      this.length = lengthOf(new DataView(await file.arrayBuffer()));
      if (this.#hasBegun) this.begin();
      this.still = await createImageBitmap(file);
    } catch {
      this.lose();
    }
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
