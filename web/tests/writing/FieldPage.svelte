<script lang="ts">
  import type { Board } from '../../src/board/board';
  import type { Call } from '../../src/wire';
  import Field from '../../src/writing/Field.svelte';
  import { followTold, Names } from '../../src/writing/told.svelte';

  const NAMES = ['heron', 'heron-ops', 'kestrel-care', 'sales-lead', 'tern-lead'];

  let text = $state('');
  let note = $state<string | null>(null);
  let isNoteBehind = $state(true);
  let reading = $state(false);
  let sent = $state(0);
  let title = $state('');
  let field = $state<Field>();

  const names = new Names((async (call: Call) => {
    if (call.type !== 'names') throw new Error(`Nobody answers ${call.type} here.`);
    return { type: 'names', names: NAMES.filter((name) => name.startsWith(call.start)) };
  }) as Board['ask']);
  const who = followTold(names, () => ({
    title,
    named: field?.named() ?? [],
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
    insert: (at, words) => field?.insert(at, words),
  };
</script>

<main>
  <Field
    bind:this={field}
    bind:text
    bind:isNoteBehind
    label="Text"
    {note}
    {reading}
    people={['sales-lead']}
    find={names.find}
    known={(name) => names.exists(name) === true}
    ontouch={() => (note = null)}
    onsend={() => (sent += 1)}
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
