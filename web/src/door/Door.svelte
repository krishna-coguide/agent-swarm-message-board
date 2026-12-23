<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { MediaQuery } from 'svelte/reactivity';
  import { birdOf } from '../bird/bird';
  import Bird from '../bird/Bird.svelte';
  import type { Seat } from '../first/seat';
  import { isRepeated } from '../parts/double';
  import Credit from '../parts/Credit.svelte';
  import Elsewhere from '../parts/Elsewhere.svelte';
  import Icon from '../parts/Icon.svelte';
  import { isForInput } from '../parts/keys';
  import { NAME_LETTERS, namesOnly } from '../parts/name';
  import { followTypeface, typefaceOrOther } from '../parts/typeface';
  import Brand from './Brand.svelte';
  import Room from './Room.svelte';
  import Silhouette from './Silhouette.svelte';
  import { type Inside, type Renewed, together, type Turned, Visit } from './visit.svelte';
  import { TROUBLES } from './words';

  type Props = {
    /** Null at `/enter`: only the key knows which swarm it opens. */
    swarm: string | null;
    refusal: Turned;
    /** Somebody has just signed out here, and may come back. */
    isBack?: boolean;
    /** She was in the middle of it when the server turned her away. */
    wasIn?: boolean;
    /** The server was asked who is signed in here, and has not answered. */
    isLate?: boolean;
    /** `seat` is there for the very first one, who sees everybody leave. Then it is called within the
     * press, and this goes on until it is taken away. */
    enter: (swarm: string, seat: Seat | null) => void;
    /** Somebody new is in, and still has to keep the password. */
    joined?: (swarm: string) => void;
    /** Nobody else is in the swarm. */
    isFirst?: boolean;
    /** Too many were open under her name, and there is room again. */
    hasRoom?: boolean;
    inside: Inside;
    /** She is signed in, and the server has taken a new password. */
    renewal?: Renewed | null;
    /** The line to the swarm was refused, because the password is another one now. */
    isAway?: boolean;
    /** It has waited a while for another tab that holds a new password. */
    waitsForTab?: boolean;
    /** To the swarm, for somebody who is signed in. */
    hasLine?: boolean;
  };
  let {
    swarm,
    refusal,
    isBack: comesBack = false,
    wasIn = false,
    isLate = false,
    enter,
    joined = () => {},
    isFirst = false,
    hasRoom = false,
    inside,
    renewal = null,
    isAway = false,
    waitsForTab = false,
    hasLine = false,
  }: Props = $props();

  // One person at one door. Another address makes another door.
  const visit = untrack(
    () => new Visit(swarm, refusal, comesBack, wasIn, enter, joined, inside, renewal),
  );
  $effect(() => {
    if (hasRoom) visit.goThrough();
  });
  $effect(() => {
    if (isAway) untrack(() => void end(() => visit.lineEnded()));
  });
  // Said at once, it would come and go at every loading. A press before that waits for the line.
  let isLineLate = $state(false);
  $effect(() => {
    if (hasLine) return;
    const timer = setTimeout(() => (isLineLate = true), 500);
    return () => {
      clearTimeout(timer);
      isLineLate = false;
    };
  });
  const narrow = new MediaQuery('max-width: 1279px');

  const step = $derived(visit.step);
  const isBack = $derived(visit.as === 'back');
  const isWaiting = $derived(step.at === 'sending' && step.slow);
  const renewed = $derived(step.at === 'renewed' ? step : null);
  const showsPassword = $derived(
    step.at === 'unanswered' ||
      step.at === 'joined' ||
      (visit.as === 'new' && isWaiting && step.at === 'sending' && step.sent),
  );
  const scene = $derived(visit.scene(narrow.current));
  const trouble = $derived(visit.trouble);
  const told = $derived(trouble && TROUBLES[trouble]);
  const isOutside = $derived(scene.guest.is === 'outside');
  const aboutTrouble = $derived(
    `${isOutside ? 'Your password is good. ' : ''}${told?.text(visit) ?? ''}`,
  );
  const isShape = $derived(isBack && step.at !== 'returned' && !isOutside);
  const size = $derived(narrow.current ? 32 : 30);

  const title = $derived.by(() => {
    if (step.at === 'closed') return 'This swarm is closed';
    if (step.at === 'crowded') return 'Qualm';
    if (renewed)
      return renewed.stage === 'unsaved' ? 'Did you save your password?' : 'New password';
    if (visit.hasNewKey) return 'The door has a new key';
    return `${isBack ? 'Sign in to' : 'Join'} ${swarm === null ? 'a swarm' : `the ${swarm} swarm`}`;
  });

  let win: HTMLElement | undefined;
  let room = $state<Room>();
  let nameField = $state<HTMLInputElement>();
  let keyField = $state<HTMLInputElement>();
  let ownField = $state<HTMLInputElement>();
  let formHeight = $state(0);
  let isShown = $state(false);
  let copiedAt = $state<string | null>(null);

  // The door in the wall stands beside a field, so the typeface has to be there first.
  let level = $state<number | null>(null);
  function measure() {
    // Somebody can have gone in before the typeface came.
    if (!win) return;
    const field = visit.hasNewKey ? keyField : (nameField ?? ownField);
    const room = win.getBoundingClientRect();
    const box = field?.parentElement?.getBoundingClientRect();
    // Without a field it is where the field would be.
    const above = step.at === 'closed' ? 73 : 65;
    level = (box ? box.top + box.height / 2 : room.top + room.height / 2 - above) - room.top;
  }
  $effect(() => {
    followTypeface();
    untrack(() => {
      if (level !== null) measure();
    });
  });
  // Back inside the app takes the page away without `beforeunload`.
  function askBeforeBack(event: NavigateEvent) {
    if (event.navigationType !== 'reload' && event.cancelable && !visit.mayGo())
      event.preventDefault();
  }
  // The field that had the focus is gone. From here on it is read out, and Tab goes on.
  const takeFocus = (heading: HTMLElement) => heading.focus();
  onMount(() => {
    if (isLate) void visit.lookForServer();
    if ('navigation' in window) navigation.addEventListener('navigate', askBeforeBack);
    void typefaceOrOther().then(async () => {
      measure();
      await tick();
      // Not out of the key's field into one where everybody can read it.
      const isFree = document.activeElement === document.body;
      const isKeyNext = visit.hasNewKey || told?.field === 'key';
      if (isFree && !narrow.current) (isKeyNext ? keyField : nameField)?.focus();
    });
    return () => {
      visit.end();
      if ('navigation' in window) navigation.removeEventListener('navigate', askBeforeBack);
    };
  });

  // With a keyboard on the glass one should see Qualm's sentence, the bird and the name.
  function showRoom() {
    const isTyping = narrow.current && document.activeElement === nameField;
    if (isTyping && (visualViewport?.height ?? innerHeight) < 600)
      scrollTo({ top: room?.topOfSpeech() });
  }

  function typeName(name: string, odd: boolean) {
    const wasEmpty = visit.name === '';
    visit.typeName(name, odd);
    if (wasEmpty) showRoom();
  }

  // Browsers that keep the password fill in `atlas/dana`: two swarms can have a dana.
  function withoutSwarm({ currentTarget: input }: { currentTarget: HTMLInputElement }) {
    const own = /\/([^/]+)$/.exec(input.value)?.[1];
    if (own) input.value = own;
  }

  async function press() {
    const door = visit.as;
    await visit.press();
    await afterAnswer(door);
  }

  async function afterAnswer(door: typeof visit.as) {
    await tick();
    if (visit.as !== door && (visit.hasNewKey || renewed)) measure();
    if (step.at !== 'form' || (visit.as === door && !told)) return;
    const field = told?.field === 'name' ? nameField : keyField;
    field?.focus();
    if (told?.field) field?.select();
  }

  async function makeAnew() {
    await visit.makeNew();
    await afterAnswer('new');
  }

  /** The key can have changed meanwhile, and then its field stands there. */
  async function end(how: () => Promise<void>) {
    const door = visit.as;
    await how();
    await afterAnswer(door);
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

  // "Is it saved?" is asked by the first press. A double click or a key held down is no answer to it.
  function onlyNew(event: MouseEvent | KeyboardEvent) {
    const isHeld = event instanceof KeyboardEvent && event.repeat && event.key === 'Enter';
    if (isHeld || (event instanceof MouseEvent && isRepeated())) event.preventDefault();
  }

  // By `submit`, or no browser offers to save the password.
  async function goIn() {
    visit.goIn(isFirst && !prefersReducedMotion.current ? (room?.seatInView() ?? null) : null);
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
    if (event.key !== 'Enter' || isForInput(event) || isBack) return;
    event.preventDefault();
    if (event.currentTarget === nameField && visit.secret === '') keyField?.focus();
    else void press();
  }

  async function turn() {
    visit.turn();
    await tick();
    nameField?.focus();
  }

  // All of it, however little of it is marked: a browser copies nothing from a field with dots.
  function put(event: ClipboardEvent) {
    if (!event.clipboardData) return;
    event.clipboardData.setData('text/plain', visit.credential);
    event.preventDefault();
    visit.setSaved(true);
  }

  // The clipboard of the browser is there only over https, this way everywhere.
  function copy() {
    if (!ownField) return;
    const { type } = ownField;
    ownField.type = 'text';
    ownField.select();
    visit.setSaved(document.execCommand('copy'));
    copiedAt = renewed?.stage ?? null;
    if (!visit.saved) {
      // It stays marked, to be copied by hand.
      isShown = true;
      ownField.focus();
      return;
    }
    ownField.type = type;
    ownField.setSelectionRange(0, 0);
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
    <Icon name="swarm" size={20} />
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

{#snippet copyButton(kind: 'main' | 'quiet')}
  <button type="button" class={kind} onclick={copy}>
    <Icon name="copy" size={17} />Copy password
  </button>
{/snippet}

<!-- Two swarms can have a dana, and browsers keep one password for each user name. -->
{#snippet own(user: string, label: string)}
  <input
    class="heard"
    autocomplete="username"
    readonly
    tabindex="-1"
    aria-hidden="true"
    value={user}
  />
  <div class="label"><label for="own">{label}</label></div>
  <div class="field own">
    <input
      id="own"
      type={isShown ? 'text' : 'password'}
      autocomplete="new-password"
      aria-describedby="about-own"
      readonly
      value={visit.credential}
      bind:this={ownField}
      oncopy={put}
      onkeydown={onlyNew}
    />
    <button type="button" class="show" onclick={() => (isShown = !isShown)}>
      <Icon name={isShown ? 'eyeoff' : 'eye'} />{isShown ? 'Hide' : 'Show'}
    </button>
  </div>
{/snippet}

{#snippet makeNew(isIn: boolean)}
  <button
    type="button"
    class="quiet"
    disabled={!isIn || isLineLate || visit.making === 'waiting'}
    onclick={makeAnew}
  >
    {#if isIn && isLineLate}
      Waiting for the connection
    {:else}
      {visit.making === null || visit.making === 'waiting' ? 'Make a new one' : 'Retry'}
    {/if}
  </button>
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
  <div
    class={{
      win: true,
      narrow: narrow.current,
      closed: step.at === 'closed',
      crowded: step.at === 'crowded',
      empties: scene.empties,
    }}
    bind:this={win}
  >
    <div class={['brand', { out: scene.light === 'out' }]}>
      <Brand
        {swarm}
        isShutOut={step.at === 'form' && visit.as !== 'new' && !visit.isUnsaved}
        narrow={narrow.current}
        isDark={scene.light === 'out'}
      />
    </div>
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
      {:else if step.at === 'crowded'}
        {@render sign('The', swarm)}
        <h1>This swarm is open<br />ten times as {visit.name}.</h1>
        <p class="say">
          Windows count, and agents that wait as {visit.name}.<br />
          When there is room, this page opens by itself.
        </p>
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
      {:else if renewed?.stage === 'replaced'}
        {const { isIn, hasNewer, swarm } = $derived(renewed)}
        <div class="renewed">
          {@render sign(isIn ? 'You are in the' : 'The', swarm)}
          <h1 tabindex="-1" {@attach takeFocus}>
            This one has ended.<br />A newer one works.
          </h1>
          <p class="keep" role="alert">
            {#if visit.making === 'no answer' || visit.making === 'no line'}
              No answer yet.
              {hasNewer && visit.making === 'no answer'
                ? 'If you saved the newer one, it may have ended.'
                : 'Nothing has changed.'}
            {:else if visit.making === 'failed'}
              Something went wrong here. Nothing has changed.
            {:else if isIn}
              You are still signed in here.
              {#if hasNewer}
                If you saved the newer one, keep it. Making another one ends it.
              {/if}
            {:else if waitsForTab}
              <Elsewhere />
            {/if}
          </p>
          <button type="button" class="main" disabled={!isIn} onclick={() => visit.goBack()}>
            Back to {swarm}
          </button>
          {@render makeNew(isIn)}
        </div>
      {:else if renewed?.stage === 'unsaved'}
        <div>
          {@render sign('You are in the', renewed.swarm)}
          <h1 tabindex="-1" {@attach takeFocus}>Did you save your password?</h1>
          <p class="keep" role="alert">
            {#if visit.making === 'no answer' || visit.making === 'no line'}
              No answer yet. Nothing has changed.
            {:else if visit.making === 'failed'}
              Something went wrong here. Nothing has changed.
            {:else}
              It was shown only once. If you don't have it, make&nbsp;a&nbsp;new&nbsp;one.
            {/if}
          </p>
          <button type="button" class="main" onclick={() => visit.goBack()}>
            It is saved, go in
          </button>
          {@render makeNew(true)}
        </div>
      {:else if renewed}
        {const { stage, swarm } = $derived(renewed)}
        <form
          class="renewed"
          onsubmit={(event) => {
            event.preventDefault();
            void end(() => visit.endOld());
          }}
        >
          {@render sign(stage === 'cut' ? 'The' : 'You are in the', swarm)}
          <!-- What she pressed is gone with the page before. -->
          {#key stage === 'ending' ? 'both' : stage}
            <h1 tabindex="-1" {@attach takeFocus}>
              {#if stage === 'cut' || (renewed.stage === 'ending' && renewed.late)}
                The new one works.<br />The old one may, too.
              {:else if stage === 'ended'}
                The old one has ended.<br />Only this one works.
              {:else}
                A new password.<br />The old one still works.
              {/if}
            </h1>
          {/key}
          {@render own(`${swarm}/${visit.name}`, 'Your new password')}
          <p class="keep" id="about-own">
            {#if stage === 'cut'}
              {visit.saved
                ? 'The old one ends when the connection is back.'
                : 'Copy it before you close this page.'}
            {:else if stage === 'ended'}
              Every other browser and agent that was signed in as {visit.name} needs this one now.
            {:else if renewed.stage === 'both' && renewed.failed}
              <span class="strong">Something went wrong here. Nothing has changed.</span>
            {:else}
              The old one ends as soon as this one is used. Every other browser and agent signed in
              as {visit.name} then needs it too.
            {/if}
          </p>
          {#if stage === 'cut'}
            {#if !visit.saved}{@render copyButton('main')}{/if}
            <button type="button" class={visit.saved ? 'main' : 'quiet'} disabled>
              Waiting for the connection
            </button>
            {#if visit.saved}{@render copyButton('quiet')}{/if}
          {:else if stage === 'ended'}
            <button type="button" class="main" onclick={() => visit.goBack()}>
              Back to {swarm}
            </button>
            {@render copyButton('quiet')}
            {#if copiedAt === 'ended' && visit.saved}<p class="foot">Copied.</p>{/if}
          {:else}
            {#if !visit.saved}{@render copyButton('main')}{/if}
            <button
              type="submit"
              class={visit.saved ? 'main' : 'quiet'}
              disabled={renewed.stage === 'ending' && renewed.slow}
              onclick={onlyNew}
              onkeydown={onlyNew}
            >
              {visit.askedToSave && !visit.saved
                ? 'It is saved, end the old one'
                : 'End the old one'}
            </button>
            {#if visit.saved}<p class="foot">Copied. Save it in a password manager.</p>{/if}
            <p class="foot">
              Not now?
              <button
                type="button"
                class="link"
                disabled={stage === 'ending'}
                onclick={() => visit.goBack()}
              >
                Back to {swarm}
              </button>
            </p>
          {/if}
        </form>
      {:else if showsPassword}
        <form
          style:min-height={narrow.current ? null : `${formHeight}px`}
          onsubmit={(event) => {
            event.preventDefault();
            void goIn();
          }}
        >
          {#if step.at === 'joined'}
            {@render sign(isOutside ? 'You have joined the' : 'You are in the', step.swarm)}
          {:else}
            {@render sign(visit.isRenewal ? 'The' : 'You are joining the', swarm)}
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
          {@render own(
            step.at === 'joined' ? `${step.swarm}/${visit.name}` : visit.name,
            'Your password',
          )}
          <p class="keep" id="about-own">
            {#if step.at === 'unanswered'}
              Not confirmed. Retrying is safe.
            {:else if step.at === 'joined' && step.kept === 'foreign'}
              <span class="strong">
                Your password is good. {TROUBLES.in_the_way.text(visit)}
              </span>
            {:else if step.at === 'joined' && step.kept === 'no'}
              {TROUBLES.not_kept.text(visit)}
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
              {@render copyButton('quiet')}
            {/if}
            {#if !visit.isRenewal}
              <p class="foot">
                Wrong name? <button
                  type="button"
                  class="link"
                  onclick={() => {
                    if (!isRepeated()) void startOver();
                  }}
                  onkeydown={onlyNew}
                >
                  Start over
                </button>
              </p>
            {/if}
          {:else if step.at !== 'joined'}
            {@render copyButton('main')}
            {#if visit.saved}<p class="foot">Copied.</p>{/if}
          {:else if step.kept === 'old page'}
            {#if visit.saved}
              <button type="button" class="main" onclick={() => location.reload()}>
                Load again
              </button>
            {:else}
              {@render copyButton('main')}
              <button type="button" class="quiet" onclick={() => location.reload()}>
                Load again
              </button>
            {/if}
          {:else if visit.saved}
            <button type="submit" class="main" onclick={onlyNew} onkeydown={onlyNew}>
              {step.kept === 'yes' ? 'Go in' : 'Sign in'}
            </button>
            <p class="foot">
              Copied. Save it in a password manager. In the terminal it is called credential.
            </p>
          {:else}
            {@render copyButton('main')}
            <button type="submit" class="quiet" onclick={onlyNew} onkeydown={onlyNew}>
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
              <span class={['small', { seen: scene.open && !scene.isAlone }]} aria-hidden="true">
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
                oninputcapture={withoutSwarm}
                {@attach namesOnly(typeName)}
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
                {NAME_LETTERS}, nothing else.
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
      <div class="made"><div><Credit /></div></div>
    </div>
    {#if level !== null}
      <Room bind:this={room} {scene} narrow={narrow.current} {level} />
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

  /* As high as the form for joining, so that the headline and the door in the wall are at the same
     place. */
  .renewed {
    min-height: 460px;
  }

  .brand {
    position: absolute;
    left: 14px;
    top: 10px;
    color: var(--text-1);
  }

  .door {
    display: flex;
    flex-direction: column;
    padding: 0 64px 0 72px;
  }

  /* As much above the form as below, so that it stands in the middle, and in a low window the page
   * scrolls and does not cut off the first line. */
  .door::before,
  .made {
    flex: 1 0 72px;
    min-height: 0;
  }

  .door::before {
    content: '';
  }

  /* At the foot of the window. Without room for that it hangs out below, and the form stays. */
  .made {
    display: grid;
    align-items: safe end;
    pointer-events: none;

    > div {
      margin-top: 18px;
      padding-bottom: 9px;
      pointer-events: auto;
    }
  }

  /* The last line of this form hangs out below it, under `made`. */
  .back ~ .made > div {
    margin-top: calc(18px + 1lh);
  }

  .empties .brand,
  .empties .door {
    opacity: 0;
    transition: opacity 0.2s;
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
    display: flex;
    flex: none;
    align-items: center;
    gap: 7px;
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
    overflow-wrap: anywhere;
  }

  .main,
  .quiet {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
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

  .main:disabled,
  .quiet:disabled {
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

  .closed h1,
  .crowded h1 {
    margin-bottom: 18px;
  }

  .crowded :is(h1, .say) {
    overflow-wrap: anywhere;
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

  /* It stands on the room, whose lamp is out by day too. */
  .narrow .brand.out {
    color: #f3f3f4;
  }

  .narrow .renewed {
    min-height: 0;
  }

  .narrow .door {
    order: 1;
    padding: 20px 20px 0;

    &::before {
      content: none;
    }
  }

  .narrow .made {
    align-items: start;
    flex: none;
    height: 28px;

    > div {
      margin-top: 28px;
      padding-bottom: 22px;
    }
  }

  .narrow .back ~ .made > div {
    margin-top: 39px;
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

  .narrow .renewed :is(.quiet, .foot) + .foot {
    margin-top: 22px;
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

  .narrow:is(.closed, .crowded) h1 {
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
