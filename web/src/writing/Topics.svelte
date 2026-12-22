<script lang="ts">
  import { tick } from 'svelte';
  import { LIMITS } from '../board/contract';
  import type { Topic } from '../wire';
  import Icon from '../parts/Icon.svelte';

  type Props = {
    chosen: string[];
    /** Of the whole swarm. */
    topics: Topic[];
    /** Those of the post that was open. */
    offeredFirst: string[];
    /** Nobody has said anything in those chosen. */
    isFirst: boolean;
    isLocked: boolean;
    onadd: (name: string) => void;
    onremove: (name: string) => void;
    /** Missing if the server takes no files. */
    onfiles?: ((chosen: File[]) => void) | undefined;
    /** From here on into the text. */
    onenter: () => void;
    onsend: () => void;
  };
  let {
    chosen,
    topics,
    offeredFirst,
    isFirst,
    isLocked,
    onadd,
    onremove,
    onfiles,
    onenter,
    onsend,
  }: Props = $props();

  let input = $state<HTMLInputElement>();

  const MOST_OFFERED = 6;
  const id = $props.id();

  let isOpen = $state(false);
  let typed = $state('');
  /** The row that Enter takes. None is lit before something is typed or an arrow is pressed. */
  let lit = $state<number | null>(null);
  let opener = $state<HTMLButtonElement>();

  const isFull = $derived(chosen.length >= LIMITS.post_max_topics);
  const postsIn = (name: string) => topics.find((topic) => topic.name === name)?.posts;
  const talkIn = ({ hours }: Topic) => hours.reduce((sum, { items }) => sum + items, 0);
  const offered = $derived(
    [
      ...offeredFirst,
      ...topics
        .toSorted((a, b) => talkIn(b) - talkIn(a) || b.last - a.last)
        .map(({ name }) => name)
        .filter((name) => !offeredFirst.includes(name)),
    ]
      .filter((name) => name.startsWith(typed) && !chosen.includes(name))
      // What is called exactly so stands first, however little is said there.
      .toSorted((a, b) => Number(b === typed) - Number(a === typed))
      .slice(0, MOST_OFFERED),
  );
  const isNew = $derived(
    typed !== '' && !chosen.includes(typed) && !topics.some(({ name }) => name === typed),
  );
  const rows = $derived(isNew ? [...offered, typed] : offered);
  const current = $derived(lit ?? (typed ? 0 : null));

  /** What of it can stand in a name. */
  function nameIn(text: string): string {
    const name = text
      .toLowerCase()
      .replaceAll(' ', '-')
      .replaceAll(/[^a-z0-9-]/g, '');
    return name.replace(/^-+/, '').slice(0, LIMITS.name_max_chars);
  }

  async function add(name: string): Promise<void> {
    typed = '';
    lit = null;
    onadd(name);
    await tick();
    if (isFull) onenter();
  }

  /** What is typed and not taken yet, as Enter would. False if there is nothing. */
  export function takeTyped(): boolean {
    const name = typed && current !== null ? rows[current] : undefined;
    if (name) void add(name);
    return Boolean(name);
  }

  async function close(): Promise<void> {
    isOpen = false;
    typed = '';
    lit = null;
    await tick();
    opener?.focus();
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const does = actionOf(event);
    if (!does) return;
    event.preventDefault();
    does();
  }

  function actionOf({ key, ctrlKey, metaKey }: KeyboardEvent): (() => void) | undefined {
    const step = { ArrowDown: 1, ArrowUp: -1 }[key];
    if (step && rows.length > 0) {
      const from = current ?? (step > 0 ? -1 : 0);
      return () => (lit = (from + step + rows.length) % rows.length);
    }
    if (key === 'Escape') return () => void close();
    if (key === 'Backspace' && typed === '') {
      const last = chosen.at(-1);
      return last === undefined ? undefined : () => onremove(last);
    }
    if (key !== 'Enter') return;
    if (ctrlKey || metaKey) return onsend;
    const name = current === null ? undefined : rows[current];
    return name === undefined ? onenter : () => void add(name);
  }
</script>

<div>
  {#each chosen as name (name)}
    <button
      type="button"
      class="chosen"
      disabled={isLocked}
      aria-label="Take #{name} away"
      onclick={() => onremove(name)}
    >
      #{name}
    </button>
  {/each}
  {#if isOpen && !isFull && !isLocked}
    <span class="field">
      #<input
        bind:value={
          () => typed,
          (text) => {
            typed = nameIn(text);
            lit = null;
          }
        }
        role="combobox"
        aria-label="Topic"
        aria-expanded={rows.length > 0}
        aria-controls="{id}-rows"
        aria-activedescendant={current === null ? undefined : `${id}-${current}`}
        autocapitalize="none"
        autocomplete="off"
        spellcheck="false"
        {onkeydown}
        onblur={() => (isOpen = false)}
        {@attach (input) => input.focus({ preventScroll: true })}
      />
      {#if rows.length > 0}
        <!-- A press must not take the focus from the field, or the rows are gone before it counts. -->
        <span
          class="rows"
          id="{id}-rows"
          role="listbox"
          aria-label="Topics"
          tabindex="-1"
          onmousedown={(event) => event.preventDefault()}
        >
          {#each rows as name, index (name)}
            <button
              type="button"
              class={{ lit: index === current }}
              id="{id}-{index}"
              role="option"
              aria-selected={index === current}
              tabindex="-1"
              onclick={() => add(name)}
            >
              {#if isNew && index === rows.length - 1}<span>New topic</span>{/if}
              #{name}
              {#if postsIn(name)}<span>{postsIn(name)}</span>{/if}
            </button>
          {/each}
        </span>
      {/if}
    </span>
  {:else if !isFull && !isLocked}
    <button
      bind:this={opener}
      type="button"
      class="add"
      data-part="leaves"
      onclick={() => (isOpen = true)}
    >
      <Icon name="plus" size={15} />Topic
    </button>
  {/if}
  {#if onfiles && !isLocked}
    <!-- The caret stays in the text: there the file goes. -->
    <button
      type="button"
      class="add"
      data-part="leaves"
      onmousedown={(event) => event.preventDefault()}
      onclick={() => input?.click()}
    >
      <Icon name="plus" size={15} />File
    </button>
    <input
      bind:this={input}
      type="file"
      multiple
      hidden
      onchange={({ currentTarget }) => {
        onfiles([...(currentTarget.files ?? [])]);
        // Or the same one could not be chosen a second time.
        currentTarget.value = '';
      }}
    />
  {/if}
  {#if isFirst}<span class="first">Nobody has spoken here yet. You are the first.</span>{/if}
</div>

<style>
  div {
    display: flex;
    flex-wrap: wrap;
    gap: 0 14px;
    color: var(--text-3);
    font-size: 13px;
    line-height: 18px;
  }

  .chosen {
    font-weight: 500;

    &:hover:enabled {
      color: var(--text-1);
    }

    &:disabled {
      cursor: default;
    }
  }

  .add {
    display: flex;
    align-items: center;
    gap: 5px;

    &:hover {
      color: var(--text-1);
    }
  }

  .first {
    margin-left: 4px;
  }

  .field {
    position: relative;
    display: flex;
    font-weight: 500;
  }

  input {
    width: 160px;
    color: var(--text-1);

    &:focus-visible {
      outline: 0;
    }
  }

  .rows {
    position: absolute;
    z-index: 2;
    top: 26px;
    left: -10px;
    display: grid;
    min-width: 200px;
    padding: 5px;
    border-radius: 12px;
    background: var(--field);
    box-shadow:
      inset 0 0 0 1px var(--edge-strong),
      0 10px 30px #0003;

    button {
      padding: 6px 10px;
      border-radius: 8px;
      color: var(--text-1);
      font-size: 14px;
      line-height: 20px;
      white-space: nowrap;
    }

    span {
      color: var(--text-3);
      font-weight: 400;
    }

    :is(.lit, button:hover) {
      background: var(--on);
    }
  }
</style>
