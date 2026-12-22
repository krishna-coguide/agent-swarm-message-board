<script lang="ts">
  import { flushSync } from 'svelte';
  import type { Board } from '../../src/board/board';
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
  let files = $state.raw<string[]>([]);
  let field = $state<Text>();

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
    enclose(...lines) {
      files = [...files, ...lines.map(({ name }) => name)];
      flushSync();
      field?.enclose(lines);
    },
  };
</script>

<main>
  <Text
    bind:this={field}
    bind:text
    bind:isNoteBehind
    label="Text"
    {note}
    {files}
    {reading}
    people={['sales-lead']}
    find={names.find}
    known={(name) => names.exists(name) === true}
    ontouch={() => (note = null)}
    onsend={() => (sent += 1)}
  >
    {#snippet enclosure(file, { isMarked, words, takeOut })}
      <figure class={{ marked: isMarked }} aria-label={file.name}>
        {#if file.words !== null}{@render words()}{/if}
        <button type="button" onclick={takeOut}>Take out</button>
      </figure>
    {/snippet}
  </Text>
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

  figure {
    margin: 14px 0 16px;
    padding: 10px;
    border: 1px solid var(--edge-strong);
  }

  .marked {
    border-color: var(--ring);
  }
</style>
