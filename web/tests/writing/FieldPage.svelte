<script lang="ts">
  import Field from '../../src/writing/Field.svelte';

  const NAMES = ['heron', 'heron-ops', 'kestrel-care', 'sales-lead', 'tern-lead'];

  let text = $state('');
  let note = $state<string | null>(null);
  let isNoteBehind = $state(true);
  let reading = $state(false);
  let sent = $state(0);
  let field: Field;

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
    insert: (at, words) => field.insert(at, words),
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
    find={async (start) => NAMES.filter((name) => name.startsWith(start))}
    known={(name) => NAMES.includes(name)}
    ontouch={() => (note = null)}
    onsend={() => (sent += 1)}
  />
</main>
<p>Sent {sent}. {isNoteBehind ? '' : note}</p>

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
