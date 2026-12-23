<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import type { Board } from '../../src/board/board';
  import { Upload } from '../../src/board/uploads.svelte';
  import type { Call } from '../../src/wire';
  import Text from '../../src/writing/Text.svelte';
  import { followTold, Names } from '../../src/writing/told.svelte';

  const NAMES = ['heron', 'heron-ops', 'kestrel-care', 'sales-lead', 'tern-lead'];

  let text = $state('');
  let note = $state<string | null>(null);
  let isNoteBehind = $state(true);
  let reading = $state(false);
  let sent = $state(0);
  let title = $state('');
  let field = $state<Text>();

  /** Every file is there at once. */
  class ScriptedUploads {
    had = $state.raw<string[]>([]);
    wanted = $state.raw<readonly string[]>([]);
    get names() {
      return this.had;
    }
    get list() {
      return this.wanted.map((name) => ({ upload: this.#upload(name), state: 'there' as const }));
    }
    shown = [];
    keep = (names: readonly string[]) => {
      this.wanted = names;
    };
    add = async (files: readonly File[]) => {
      this.had = [...this.had, ...files.map(({ name }) => name)];
      return files.map(({ name }) => this.#upload(name));
    };
    again = async () => {};
    #upload = (name: string) =>
      new Upload(name, name.endsWith('.png'), { name, size: 1, file: '', kind: null, remarks: [] });
  }
  const uploads = new ScriptedUploads();

  let asked = 0;
  const names = new Names((async (call: Call) => {
    if (call.type !== 'names') throw new Error(`Nobody answers ${call.type} here.`);
    if (call.start === 'lost') {
      asked += 1;
      // At last no answer comes, or a page that asks on and on would hang and not turn the test red.
      if (asked < 20) throw new Error('The question failed.');
      await new Promise(() => {});
    }
    return { type: 'names', names: NAMES.filter((name) => name.startsWith(call.start)) };
  }) as Board['ask']);
  const who = followTold(names, () => ({
    title,
    named: field?.named() ?? [],
    beside: field?.namedBeside() ?? [],
    unfinished: field?.unfinished() ?? null,
  }));

  window.writing = {
    get text() {
      return text;
    },
    set text(next) {
      text = next;
    },
    set note(next: string | null) {
      note = next;
    },
    set reading(next: boolean) {
      reading = next;
    },
    get asked() {
      return asked;
    },
    insert: (at, words) => field?.insert(at, words),
    enclose: (...files) => field?.enclose(files.map((name) => new File(['1'], name))),
  };
</script>

<main>
  <Text
    bind:this={field}
    bind:text
    bind:isNoteBehind
    label="Text"
    {note}
    {uploads}
    swarm="platform"
    isStuck={false}
    {reading}
    people={() => ['sales-lead']}
    find={names.find}
    known={(name) => names.exists(name) === true}
    ontouch={() => (note = null)}
    onsend={() => (sent += 1)}
    onfiles={(chosen, at) => field?.enclose(chosen, at)}
  />
</main>
<label>Title <input bind:value={title} /></label>
<p>Sent {sent}. {isNoteBehind ? '' : note}</p>
<p>Told: {who.told.join(', ')}. Nobody: {who.nobody.join(', ')}.</p>

<style>
  main {
    max-width: 710px;
    max-height: 80vh;
    margin: 40px auto;
    padding: 0 10px;
    overflow-y: auto;
    font-size: 19px;
    line-height: 31px;
  }
</style>
