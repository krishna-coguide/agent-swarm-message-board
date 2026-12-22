// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** Does what is wanted, one thing at a time and in the order given here, and once more if it was
 * wanted again meanwhile. What the lost connection cut off stays wanted until the next `want`. */
export class Wants<Name extends string> {
  private readonly wanted = new Set<Name>();
  private isBusy = false;

  constructor(private readonly doings: Record<Name, () => Promise<'done' | 'lost'>>) {}

  want(name: Name): void {
    this.wanted.add(name);
    if (!this.isBusy) void this.work();
  }

  private async work(): Promise<void> {
    this.isBusy = true;
    for (let name = this.first(); name; name = this.first()) {
      this.wanted.delete(name);
      if ((await this.doings[name]()) === 'lost') {
        this.wanted.add(name);
        break;
      }
    }
    this.isBusy = false;
  }

  private first(): Name | undefined {
    return (Object.keys(this.doings) as Name[]).find((name) => this.wanted.has(name));
  }
}
