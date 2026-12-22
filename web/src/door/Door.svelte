<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { birdOf } from '../bird/bird';
  import Bird from '../bird/Bird.svelte';
  import type { Refusal } from '../wire';
  import { nameIn } from './name';
  import Room from './Room.svelte';
  import Silhouette from './Silhouette.svelte';
  import { together, Visit } from './visit.svelte';
  import { NOT_KEPT, TROUBLES } from './words';

  type Props = {
    /** Null at the server's bare address: only the key knows which swarm it opens. */
    swarm: string | null;
    /** What the server said to the cookie of this browser, if it was asked. */
    refusal: Refusal | null;
    enter: (swarm: string) => void;
  };
  let { swarm, refusal, enter }: Props = $props();

  // One person at one door. Another address makes another door.
  const visit = untrack(() => new Visit(swarm, refusal, enter));
  const narrow = new MediaQuery('max-width: 1279px');

  const step = $derived(visit.step);
  const isBack = $derived(visit.as === 'back');
  const isWaiting = $derived(step.at === 'sending' && step.slow);
  const showsPassword = $derived(
    step.at === 'unanswered' ||
      step.at === 'joined' ||
      (visit.as === 'new' && isWaiting && step.at === 'sending' && step.sent),
  );
  const trouble = $derived(visit.trouble);
  const told = $derived(trouble && TROUBLES[trouble]);
  const aboutTrouble = $derived(told?.text(visit.name, visit.hasNewKey) ?? '');
  const isShape = $derived(isBack && step.at !== 'returned');
  const size = $derived(narrow.current ? 32 : 30);
  const scene = $derived(visit.scene(narrow.current));

  const title = $derived.by(() => {
    if (step.at === 'closed') return 'This swarm is closed';
    if (visit.hasNewKey) return 'The door has a new key';
    return `${isBack ? 'Sign in to' : 'Join'} ${swarm === null ? 'a swarm' : `the ${swarm} swarm`}`;
  });

  let win: HTMLElement;
  let nameField = $state<HTMLInputElement>();
  let keyField = $state<HTMLInputElement>();
  let ownField = $state<HTMLInputElement>();
  let formHeight = $state(0);
  let isShown = $state(false);

  // The door in the wall stands beside a field, so the typeface has to be there first.
  let level = $state<number | null>(null);
  function measure() {
    const field = visit.hasNewKey ? keyField : (nameField ?? ownField);
    const room = win.getBoundingClientRect();
    const box = field?.parentElement?.getBoundingClientRect();
    // Without a field it is where the field would be.
    const above = step.at === 'closed' ? 73 : 65;
    level = (box ? box.top + box.height / 2 : room.top + room.height / 2 - above) - room.top;
  }
  // Back inside the app takes the page away without `beforeunload`.
  function askBeforeBack(event: NavigateEvent) {
    if (event.navigationType !== 'reload' && event.cancelable && !visit.mayGo())
      event.preventDefault();
  }
  // The field that had the focus is gone. From here on it is read out, and Tab goes on.
  const takeFocus = (heading: HTMLElement) => heading.focus();
  onMount(() => {
    if ('navigation' in window) navigation.addEventListener('navigate', askBeforeBack);
    void document.fonts.load('500 16px "Hanken Grotesk"').then(async () => {
      measure();
      await tick();
      if (!narrow.current) (visit.hasNewKey ? keyField : nameField)?.focus();
    });
    return () => {
      visit.end();
      if ('navigation' in window) navigation.removeEventListener('navigate', askBeforeBack);
    };
  });

  // With a keyboard on the glass one should see Qualm's sentence, the bird and the name.
  function showRoom() {
    const isTyping = narrow.current && document.activeElement === nameField;
    if (isTyping && (visualViewport?.height ?? innerHeight) < 600) scrollTo({ top: 208 });
  }

  function typeName({ currentTarget: input }: { currentTarget: HTMLInputElement }) {
    const { name, odd } = nameIn(input.value);
    const wasEmpty = visit.name === '';
    if (input.value !== name) {
      const caret = nameIn(input.value.slice(0, input.selectionStart ?? undefined)).name.length;
      input.value = name;
      input.setSelectionRange(caret, caret);
    }
    visit.typeName(name, odd);
    if (wasEmpty) showRoom();
  }

  async function press() {
    const door = visit.as;
    await visit.press();
    await afterAnswer(door);
  }

  async function afterAnswer(door: typeof visit.as) {
    await tick();
    if (visit.as !== door && visit.hasNewKey) measure();
    if (step.at !== 'form' || (visit.as === door && !told)) return;
    const field = told?.field === 'name' ? nameField : keyField;
    field?.focus();
    if (told?.field) field?.select();
  }

  async function comeIn() {
    const door = visit.as;
    await visit.comeIn();
    await afterAnswer(door);
  }

  async function retry() {
    await visit.retry();
    await afterAnswer('new');
  }

  async function goIn() {
    visit.goIn();
    await tick();
    if (step.at === 'form') nameField?.focus();
  }

  async function startOver() {
    visit.startOver();
    await tick();
    nameField?.focus();
    nameField?.select();
  }

  // The key's field never fires `submit`, or browsers offer to keep the key as a password. Only a
  // returning person's password goes that way.
  function onEnter(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.isComposing || isBack) return;
    event.preventDefault();
    if (event.currentTarget === nameField && visit.secret === '') keyField?.focus();
    else void press();
  }

  async function turn() {
    visit.turn();
    await tick();
    nameField?.focus();
  }

  // The clipboard of the browser is there only over https, this way everywhere.
  function copy() {
    if (!ownField) return;
    const type = ownField.type;
    ownField.type = 'text';
    ownField.select();
    const put = (event: ClipboardEvent) => {
      event.clipboardData?.setData('text/plain', visit.credential);
      event.preventDefault();
      visit.saved = true;
    };
    document.addEventListener('copy', put, { once: true, capture: true });
    document.execCommand('copy');
    document.removeEventListener('copy', put, { capture: true });
    ownField.type = type;
    getSelection()?.removeAllRanges();
  }
</script>

<svelte:head>
  <title>{title}</title>
</svelte:head>

<svelte:window
  onresize={measure}
  ononline={() => visit.lookForServer()}
  onoffline={() => visit.lookForServer()}
  onbeforeunload={(event) => {
    if (visit.isUnsaved) event.preventDefault();
  }}
/>

{#snippet sign(text: string, at: string | null)}
  <p class="sign">
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="5" r="1.8" />
      <circle cx="4.8" cy="13.5" r="1.8" />
      <circle cx="15.2" cy="13.5" r="1.8" />
      <path d="M9 7.3 6 11.5M11 7.3l3 4.2M7.5 13.7h5" />
    </svg>
    <span>
      {#if at === null}
        Your {isBack ? 'password' : 'key'} knows which swarm
      {:else}
        {text} <b>{at}</b> swarm
      {/if}
    </span>
  </p>
{/snippet}

{#snippet keyLabel(text: string)}
  <div class="label">
    <label for="key" class={{ heard: told?.field === 'key' && !isBack }}>{text}</label>
    {#if told?.field === 'key'}<span class="strong" id="about-key">{aboutTrouble}</span>{/if}
  </div>
{/snippet}

{#snippet keyInput()}
  <div class={['field', 'key', { refused: told?.field === 'key' }]}>
    <input
      id="key"
      type="password"
      autocomplete={isBack ? 'current-password' : 'one-time-code'}
      aria-describedby={told?.field === 'key' ? 'about-key' : undefined}
      aria-invalid={told?.field === 'key'}
      readonly={step.at !== 'form'}
      bind:this={keyField}
      bind:value={() => visit.secret, (secret) => visit.typeSecret(secret)}
      onkeydown={onEnter}
    />
  </div>
{/snippet}

{#snippet go(text: string)}
  {#if trouble === 'old_page'}
    <button type="button" class="main" onclick={() => location.reload()}>Load again</button>
  {:else}
    <button
      type={isBack ? 'submit' : 'button'}
      class="main"
      disabled={!visit.canSend}
      onclick={isBack ? undefined : press}
    >
      {visit.isDark ? 'Waiting for the connection' : text}
    </button>
  {/if}
{/snippet}

<main>
  <div class={{ win: true, narrow: narrow.current, closed: step.at === 'closed' }} bind:this={win}>
    <svg class="brand" viewBox="0 -732 3188 738" role="img" aria-label="Qualm">
      <path
        d="M790 0H366C163.9 0 0 -163.9 0 -366C0 -568.1 163.9 -732 366 -732C568.1 -732 732 -568.1 732 -366C732.01 -261.23 687.12 -161.48 608.7 -92H790ZM1444 -260C1444 -406.91 1559.06 -526 1701 -526C1784.71 -526 1859.08 -484.58 1906 -420.45V-520H2020V0H1906V-99.55C1859.08 -35.42 1784.71 6 1701 6C1559.06 6 1444 -113.09 1444 -260ZM366 -92C503.5 -92 615 -214.7 615 -366C615 -517.3 503.5 -640 366 -640C228.5 -640 117 -517.3 117 -366C117 -214.7 228.5 -92 366 -92ZM2346 -520H2460V-455.6C2498.11 -498.78 2553.87 -526 2616 -526C2701.76 -526 2775.38 -474.13 2807.2 -400.05C2835.7 -473.74 2907.25 -526 2991 -526C3099.8 -526 3188 -437.8 3188 -329V0H3074V-325C3074 -386.3 3018 -436 2949 -436C2880 -436 2824 -386.3 2824 -325V0H2710V-314C2710 -381.4 2654 -436 2585 -436C2516 -436 2460 -381.4 2460 -314V0H2346ZM872 -520H986V-203C986 -138.4 1045.5 -86 1119 -86C1192.5 -86 1252 -138.4 1252 -203V-520H1366V0H1252V-92.19C1215.98 -33.3 1151.07 6 1077 6C963.8 6 872 -85.8 872 -199ZM1558 -260C1558 -163.9 1635.9 -86 1732 -86C1828.1 -86 1906 -163.9 1906 -260C1906 -356.1 1828.1 -434 1732 -434C1635.9 -434 1558 -356.1 1558 -260ZM2126 -732H2240V0H2126Z"
      />
    </svg>
    <div class="door">
      {#if step.at === 'closed'}
        {@render sign('The', swarm)}
        <h1>
          This swarm {#if !narrow.current}<br />{/if}is closed.
        </h1>
        <p class="say">
          Nobody can join or sign in any more. If somebody sent you here, ask them where to go.
        </p>
        <p><a class="elsewhere" href="/enter">Join another swarm</a></p>
      {:else if step.at === 'asking'}
        <div style:min-height={narrow.current ? null : `${formHeight}px`} class="asking">
          {@render sign(isBack ? 'You are signing in to the' : 'You are joining the', swarm)}
          <h1 tabindex="-1" {@attach takeFocus}>
            {#if !narrow.current}One moment, {visit.name}.<br />{/if}
            {together(step.others)}
            {step.others.length > 1 ? 'are' : 'is'} still here.
          </h1>
          <p class="keep">
            If you come in, {together(step.others)}
            {swarm === null ? 'may be' : 'is'} signed out in this browser.
          </p>
          <button type="button" class="quiet" onclick={comeIn}>Come in as {visit.name}</button>
          <button type="button" class="quiet" onclick={() => visit.stay()}>
            Stay as {step.others[0]}
          </button>
        </div>
      {:else if showsPassword}
        <form
          style:min-height={narrow.current ? null : `${formHeight}px`}
          onsubmit={(event) => event.preventDefault()}
        >
          {#if step.at === 'joined'}
            {@render sign('You are in the', step.swarm)}
          {:else}
            {@render sign('You are joining the', swarm)}
          {/if}
          <h1 tabindex="-1" {@attach takeFocus}>
            {#if !narrow.current}
              {#if step.at === 'joined'}
                You are {visit.name}.
              {:else if step.at === 'unanswered'}
                No answer yet.
              {:else}
                One moment.
              {/if}
              <br />
            {/if}
            Keep your password.
          </h1>
          <!-- Two swarms can have a dana, and browsers keep one password for each user name. -->
          <input
            class="heard"
            autocomplete="username"
            readonly
            tabindex="-1"
            aria-hidden="true"
            value={step.at === 'joined' ? `${step.swarm}/${visit.name}` : visit.name}
          />
          <div class="label"><label for="own">Your password</label></div>
          <div class="field own">
            <input
              id="own"
              type={isShown ? 'text' : 'password'}
              autocomplete="new-password"
              aria-describedby="about-own"
              readonly
              value={visit.credential}
              bind:this={ownField}
              oncopy={() => (visit.saved = true)}
            />
            <button type="button" class="show" onclick={() => (isShown = !isShown)}>
              {isShown ? 'Hide' : 'Show'}
            </button>
          </div>
          <p class="keep" id="about-own">
            {#if step.at === 'unanswered'}
              Not confirmed. Retrying is safe.
            {:else if step.at === 'joined' && step.kept === 'no'}
              {NOT_KEPT}
            {:else if step.at === 'joined' && step.kept === 'old page'}
              This page is older than the server. Load it again.
              {#if visit.saved}Nothing you wrote is lost.{/if}
            {:else}
              Next time you sign in with {visit.name} and this password. If you lose it, whoever runs
              this server can give you a new one.
            {/if}
          </p>
          {#if step.at === 'unanswered'}
            <button type="button" class="main" onclick={retry}>Try again</button>
            {#if visit.saved}
              <p class="foot">Copied.</p>
            {:else}
              <button type="button" class="quiet" onclick={copy}>Copy password</button>
            {/if}
            <p class="foot">
              Wrong name? <button type="button" class="link" onclick={startOver}>Start over</button>
            </p>
          {:else if step.at !== 'joined'}
            <button type="button" class="main" onclick={copy}>Copy password</button>
            {#if visit.saved}<p class="foot">Copied.</p>{/if}
          {:else if step.kept === 'old page'}
            {#if visit.saved}
              <button type="button" class="main" onclick={() => location.reload()}>
                Load again
              </button>
            {:else}
              <button type="button" class="main" onclick={copy}>Copy password</button>
              <button type="button" class="quiet" onclick={() => location.reload()}>
                Load again
              </button>
            {/if}
          {:else if visit.saved}
            <button type="button" class="main" onclick={goIn}>
              {step.kept === 'yes' ? 'Go in' : 'Sign in'}
            </button>
            <p class="foot">
              Copied. Save it in a password manager. In the terminal it is called credential.
            </p>
          {:else}
            <button type="button" class="main" onclick={copy}>Copy password</button>
            <button type="button" class="quiet" onclick={goIn}>
              {#if step.kept === 'yes'}
                {visit.askedToSave ? 'It is saved, go in' : 'Go in'}
              {:else}
                {visit.askedToSave ? 'It is saved, sign in' : 'Sign in'}
              {/if}
            </button>
          {/if}
        </form>
      {:else if visit.hasNewKey}
        <form onsubmit={(event) => event.preventDefault()}>
          {@render sign('The', swarm)}
          <h1>
            The door has {#if !narrow.current}<br />{/if}a new key.
          </h1>
          {@render keyLabel('The new key')}
          {@render keyInput()}
          <p class="keep">
            {#if visit.isDark && visit.secret}
              Nothing is lost. What you typed stays here.
            {:else if told && told.field !== 'key'}
              <span class="strong">{aboutTrouble}</span>
            {:else}
              Ask whoever gave you the old one. Your name and your password stay.
            {/if}
          </p>
          {@render go('Go in')}
        </form>
      {:else}
        {#key isBack}
          <form
            bind:offsetHeight={formHeight}
            class={{ back: isBack }}
            onsubmit={(event) => {
              event.preventDefault();
              void press();
            }}
          >
            {@render sign(isBack ? 'You are signing in to the' : 'You are joining the', swarm)}
            <h1>
              {#if isWaiting}
                One moment.
                {#if !narrow.current}<br />&nbsp;{/if}
              {:else}
                {#if !narrow.current}{isBack ? 'Welcome back.' : 'Welcome.'}<br />{/if}
                {isBack ? 'What is your name?' : 'What do we call you?'}
              {/if}
            </h1>
            <div class="label"><label for="name">Name</label></div>
            <div class={['field', { refused: told?.field === 'name' }]}>
              <span class={['small', { seen: scene.open }]} aria-hidden="true">
                {#if scene.awake && scene.bird && isShape}
                  <svg class="shape" viewBox="0 0 40 40" width={size} height={size}>
                    <rect width="40" height="40" fill={birdOf(scene.bird).colours.ground} />
                    <Silhouette name={scene.bird} />
                  </svg>
                {:else if scene.awake && scene.bird}
                  {#key scene.bird}<span class="comes">
                      <Bird name={scene.bird} {size} />
                    </span>{/key}
                {/if}
              </span>
              <input
                id="name"
                autocomplete={isBack ? 'username' : 'off'}
                autocapitalize="none"
                spellcheck="false"
                enterkeyhint="next"
                aria-describedby="about-name"
                aria-invalid={told?.field === 'name'}
                readonly={step.at !== 'form'}
                bind:this={nameField}
                value={visit.name}
                oninput={(event) => {
                  if (!(event instanceof InputEvent && event.isComposing)) typeName(event);
                }}
                oncompositionend={typeName}
                onfocus={() => requestAnimationFrame(showRoom)}
                onkeydown={onEnter}
              />
            </div>
            <p class="keep" id="about-name">
              {#if told && told.field !== 'key'}
                <span class="strong">{aboutTrouble}</span>
                {#if trouble === 'name_taken'}
                  If that is you, <button type="button" class="link" onclick={turn}>
                    sign in
                  </button>.
                {/if}
              {:else if visit.odd}
                a to z, 0 to 9 and -, nothing else.
              {:else if visit.isDark && (visit.name || visit.secret)}
                Nothing is lost. What you typed stays here.
              {:else if isBack}
                The one you joined with.
              {:else}
                Pick one name and keep it. It is yours here for good, and so is the reputation it
                earns.
              {/if}
            </p>
            {@render keyLabel(isBack ? 'Your password' : 'The key you were given')}
            {@render keyInput()}
            {@render go(isBack ? 'Sign in' : 'Join')}
            <p class="foot">
              {#if isBack}
                Password lost? Whoever runs this server can give you a new one. New here?
                <button type="button" class="link" disabled={step.at !== 'form'} onclick={turn}>
                  Join
                </button>
              {:else}
                Already have a name?
                <button type="button" class="link" disabled={step.at !== 'form'} onclick={turn}>
                  Sign in
                </button>
              {/if}
            </p>
          </form>
        {/key}
      {/if}
    </div>
    {#if level !== null}
      <Room {scene} narrow={narrow.current} {level} />
    {/if}
  </div>
</main>

<style>
  main {
    padding: 8px;
  }

  .win {
    min-height: calc(100vh - 16px);
    display: grid;
    grid-template-columns: 480px 1fr;
    position: relative;
  }

  .brand {
    position: absolute;
    left: 14px;
    top: 10px;
    height: 18px;
    fill: var(--text-1);
  }

  .door {
    display: flex;
    flex-direction: column;
    justify-content: safe center;
    padding: 80px 64px 80px 72px;
  }

  .sign {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: -38px 0 14px -1px;
    font-size: 15px;
    font-weight: 500;
    line-height: 24px;
  }

  .sign svg {
    flex: none;
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .sign b {
    color: var(--text-1);
    font-weight: 500;
  }

  h1 {
    margin-bottom: 34px;
    color: var(--text-1);
    font-size: 33px;
    font-weight: 650;
    letter-spacing: -0.022em;
    line-height: 40px;
    outline: none;
  }

  .label {
    margin-bottom: 7px;
    font-size: 13px;
    font-weight: 500;
  }

  .strong {
    color: var(--text-1);
  }

  /* Only for screen readers. */
  .heard {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .field {
    display: flex;
    align-items: center;
    gap: 11px;
    height: 48px;
    margin-bottom: 20px;
    padding: 0 14px 0 9px;
    border-radius: 11px;
    background: var(--field);
    box-shadow: inset 0 0 0 1px var(--edge-strong);
  }

  .field:focus-within {
    box-shadow: inset 0 0 0 1px var(--text-3);
  }

  .field.refused {
    box-shadow: inset 0 0 0 1.5px var(--text-1);
  }

  .field input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding-bottom: 1px;
    outline: none;
    caret-color: var(--text-1);
    color: var(--text-1);
    font-size: 16px;
    font-weight: 500;
  }

  .field input::selection {
    background: color-mix(in oklab, var(--text-1) 24%, transparent);
  }

  .field.key {
    padding-left: 14px;
  }

  .field.key input {
    font-family: system-ui, sans-serif;
    font-size: 15px;
    letter-spacing: 0.12em;
  }

  .field.own {
    padding-right: 6px;
  }

  .field.own input {
    font: 500 14px/20px var(--mono);
    text-overflow: ellipsis;
  }

  .small {
    width: 0;
    height: 30px;
    margin-right: -6px;
    overflow: hidden;
    transition:
      width 0.22s cubic-bezier(0.2, 0.8, 0.2, 1),
      margin 0.22s;
  }

  .small.seen {
    width: 30px;
    margin-right: 0;
  }

  .comes {
    display: block;
    animation: come 0.18s;
  }

  .shape {
    display: block;
    border-radius: 25%;
    fill: var(--field);
  }

  @keyframes come {
    from {
      opacity: 0;
    }
  }

  .show {
    flex: none;
    height: 32px;
    padding: 0 10px;
    border-radius: 7px;
    font-weight: 500;
  }

  .show:hover {
    background: var(--hover);
    color: var(--text-1);
  }

  .keep {
    min-height: 2lh;
    margin: -6px 0 24px;
    line-height: 21px;
    text-wrap: pretty;
  }

  .main,
  .quiet {
    display: inline-block;
    width: 100%;
    height: 48px;
    border-radius: 11px;
    font-size: 15px;
    font-weight: 600;
    text-align: center;
  }

  .main {
    margin-top: 6px;
    background: var(--new);
    color: var(--on-new);
  }

  .main:disabled {
    background: var(--field);
    box-shadow: inset 0 0 0 1px var(--edge);
    color: var(--text-3);
    cursor: default;
  }

  .quiet {
    margin-top: 14px;
    box-shadow: inset 0 0 0 1px var(--edge-strong);
    color: var(--text-1);
  }

  .foot {
    margin-top: 22px;
    color: var(--text-3);
  }

  .back .foot {
    margin-bottom: -1lh;
  }

  .link,
  .elsewhere {
    color: var(--text-1);
    font-weight: 500;
    text-decoration: none;
  }

  .asking h1 {
    margin-bottom: 22px;
  }

  .asking .keep {
    min-height: 0;
    margin: 0 0 26px;
    font-size: 15px;
  }

  .asking .quiet {
    margin: 0 0 10px;
  }

  .closed h1 {
    margin-bottom: 18px;
  }

  .say {
    font-size: 15px;
    line-height: 22px;
    text-wrap: pretty;
  }

  .elsewhere {
    display: inline-block;
    margin-top: 22px;
  }

  @media (max-width: 1279px) {
    main {
      padding: 0;
    }
  }

  .narrow {
    max-width: 480px;
    min-height: 0;
    margin: auto;
    display: flex;
    flex-direction: column;
  }

  .narrow .brand {
    left: 20px;
    top: 18px;
    z-index: 1;
  }

  .narrow .door {
    order: 1;
    padding: 20px 20px 28px;
  }

  .narrow .sign {
    gap: 7px;
    margin: 0 0 5px -2px;
    line-height: 21px;
  }

  .narrow h1 {
    margin-bottom: 20px;
    font-size: 27px;
    line-height: 33px;
  }

  .narrow .label {
    font-size: 14px;
    line-height: 21px;
  }

  .narrow .field {
    height: 50px;
    margin-bottom: 0;
    gap: 10px;
    padding-left: 10px;
    border-radius: 12px;
  }

  .narrow .field.key {
    padding-left: 14px;
  }

  .narrow .field input {
    font-size: 17px;
  }

  .narrow .field.own input {
    font-size: 14px;
  }

  .narrow .small {
    height: 32px;
  }

  .narrow .small.seen {
    width: 32px;
  }

  .narrow .keep {
    margin: 9px 0 18px;
    line-height: 20px;
  }

  .narrow .back .keep {
    min-height: 0;
  }

  .narrow .main,
  .narrow .quiet {
    height: 50px;
    border-radius: 12px;
    font-size: 16px;
  }

  .narrow .main {
    margin-top: 18px;
  }

  .narrow .foot {
    margin-top: 18px;
    font-size: 15px;
    line-height: 21px;
    text-align: center;
  }

  .narrow .quiet {
    margin-top: 10px;
  }

  .narrow .asking h1 {
    margin-bottom: 22px;
  }

  .narrow .asking .keep {
    margin: 0 0 26px;
  }

  .narrow .asking .quiet {
    margin-top: 0;
  }

  .narrow.closed h1 {
    margin-bottom: 18px;
  }

  @media (min-width: 560px) and (max-width: 1279px) {
    main {
      display: grid;
      align-items: center;
      min-height: 100vh;
      padding: 24px 0;
    }

    .narrow {
      width: 480px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .small,
    .comes {
      transition: none;
      animation: none;
    }
  }
</style>
