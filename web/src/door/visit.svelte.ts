// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { limits } from '../../../crates/wire/examples.json';
import type { Seat } from '../first/seat';
import { holdLines } from '../board/connection';
import { isMarked, mark, openedLast, remember, rememberOpen, swarms } from '../remembered';
import { untilOf } from '../parts/refusal';
import type { Refusal } from '../wire';
import {
  isReachable,
  knock,
  newCredential,
  seesForeignCookie,
  whoIsHere,
  type Reply,
} from './doors';
import type { NoneMade, Renewal } from './renewal';
import type { Guest, Scene } from './scene';
import { meaningOf, SAYS, TROUBLES, type Trouble } from './words';

const ASK_AGAIN_MS = 3_000;
// A quick answer comes first, so that the form does not flicker at every wrong key.
const QUICK_MS = 250;
const LATE_MS = 1000;
const WALL_MS = 420;

/** What the server said to the cookie of this browser, if it was asked and it was no yes. `foreign`:
 * it welcomed another name than the one remembered here. */
export type Turned = Refusal | 'foreign' | null;

/** Whether the browser is signed in after the yes. `foreign`: by the cookie of another program. */
type Kept = 'yes' | 'no' | 'foreign' | 'old page';

/** Where somebody is on the way in. */
type Step =
  | { at: 'form'; trouble: Trouble | null }
  /** Others are signed in here already. Nothing is sent before the answer. */
  | { at: 'asking'; others: string[] }
  /** `sent` is false while it is still asked who is signed in here. */
  | { at: 'sending'; sent: boolean; slow: boolean }
  | { at: 'unanswered' }
  | { at: 'joined'; swarm: string; kept: Kept; seated: boolean }
  | { at: 'returned'; seated: boolean }
  /** She is known, and as many are open under her name as may be. The page goes on asking. */
  | { at: 'crowded' }
  | ({ at: 'renewed'; swarm: string } & Stage)
  | { at: 'closed' };

/** She is signed in, and has a new password in her hand. */
type Stage =
  /** Both work until somebody uses the new one. `failed`: the server could not end the old one. */
  | { stage: 'both'; failed: boolean }
  /** `late`: the server may have ended the old one by now, and only its answer be on the way. */
  | { stage: 'ending'; slow: boolean; late: boolean }
  /** No answer. The new one works, and the old one may have ended. */
  | { stage: 'cut' }
  | { stage: 'ended' }
  /** Another one was made after it. `isIn`: the server has let her in again since. `hasNewer`: as
   * far as this browser knows, nobody has used that one. */
  | { stage: 'replaced'; isIn: boolean; hasNewer: boolean }
  /** She may have lost the only copy: the page was loaded anew before she had saved it. */
  | { stage: 'unsaved' };

/** Who stands before the door. */
type As =
  | 'new'
  | 'back'
  /** The key has changed. The cookie or the password just typed says who it is. */
  | 'known by cookie'
  | 'known by password';

/** What the page then says. */
export const NOT_IN = { no: 'not_kept', foreign: 'in_the_way', 'old page': 'old_page' } as const;

/** Somebody who is signed in, and what the server has just taken for her. Without it she is asked
 * whether she saved the password she has. */
export type Renewed = { swarm: string; name: string; made: Renewal | null };

/** What the page does with the line to the swarm while somebody at the door is signed in already. */
export type Inside = {
  /** Before the server ends it. */
  rest: () => void;
  /** With the cookie as it is now. Null once she is let in. */
  open: () => Promise<Turned>;
  /** For `name`. The same password again until the server has taken it. `refusal`: she is not let in
   * any more. */
  make: (name: string) => Promise<Renewal | NoneMade | { refusal: Turned }>;
  /** She does not want it any more. */
  drop: () => void;
  /** Whoever pressed as `name` may come in, but the swarm is closed. True if her own words are about to
   * stand here in place of the door. */
  closed: (name: string) => boolean;
};

/** One person at the door, from the first letter until going in. */
export class Visit {
  as = $state<As>('new');
  name = $state('');
  /** The key or, for somebody who comes back, the password. Only as long as it stands there. */
  secret = $state('');
  /** The password made here. It is on the page from the moment it is sent. */
  credential = $state('');
  step = $state<Step>({ at: 'form', trouble: null });
  /** A letter was typed that no name has. */
  odd = $state(false);
  saved = $state(false);
  /** When the swarm takes new names again. */
  until = $state('');
  askedToSave = $state(false);
  dark = $state(false);
  /** What became of the press on "Make a new one". */
  making = $state<'waiting' | NoneMade | null>(null);

  /** The last name that was not empty: it stays while the wall closes. */
  #called = $state('');
  /** The name when the hand last rested. */
  #rested = $state('');
  #awake = $state(false);
  #leaving = $state(false);
  #empties = $state(false);
  #lightIsBack = $state(false);
  #opened = 0;
  #resting: ReturnType<typeof setTimeout> | undefined;
  #slowly: ReturnType<typeof setTimeout> | undefined;
  #timers: ReturnType<typeof setTimeout>[] = [];
  #looking: Promise<void> | null = null;
  #gone = false;
  readonly #cut = new AbortController();
  /** The key or password on its way. */
  #sent = '';
  /** Once there is a connection, what stands in the form is sent again by itself. */
  #sendAgain = false;
  /** The name of a join that may have gone through. Its password belongs to it alone. */
  #unconfirmed = $state('');
  /** Typed at sign-in, before the new key was asked for. */
  #password = '';
  /** The server knew a cookie of this browser before the press. */
  #keepsCookies = false;
  /** Said once that whoever is signed in here may lose the place. */
  #agreed = false;
  /** The swarm in which the password on this page is a new one for somebody who has a name there. */
  #renewsIn = $state<string | null>(null);
  #letGo = () => {};

  constructor(
    readonly swarm: string | null,
    refusal: Turned,
    comesBack: boolean,
    wasIn: boolean,
    readonly enter: (swarm: string, seat: Seat | null) => void,
    readonly joined: (swarm: string) => void,
    readonly inside: Inside,
    renewed: Renewed | null,
  ) {
    if (renewed) this.show(renewed);
    else this.#meet(refusal, comesBack, wasIn);
  }

  #meet(refusal: Turned, comesBack: boolean, wasIn: boolean): void {
    if (comesBack) this.as = 'back';
    const meaning = refusal === 'foreign' ? 'in_the_way' : refusal && meaningOf(refusal);
    const known = swarms().find((seat) => seat.swarm === this.swarm)?.name ?? '';
    // Without a cookie, or with one that has expired. Whom this browser does not know is new here.
    if (meaning === null || (meaning === 'bad_password' && known === '')) return;
    // Whoever the foreign cookie names cannot stay here, so there is nobody to ask about.
    if (refusal === 'foreign') this.#agreed = this.#keepsCookies = true;
    if (meaning === 'swarm_closed') {
      this.step = { at: 'closed' };
      return;
    }
    if (isCrowd(refusal)) {
      this.name = this.#called = this.#rested = known;
      this.#awake = true;
      this.step = { at: 'crowded' };
      return;
    }
    this.as = meaning === 'key_changed' ? 'known by cookie' : 'back';
    // On opening the page nobody has a password that could be turned down.
    if (meaning !== 'key_changed' && (meaning !== 'bad_password' || wasIn))
      this.step = { at: 'form', trouble: meaning };
    this.name = this.#called = this.#rested = known;
    this.#awake = known !== '';
  }

  readonly isTooLong = $derived(this.name.length > limits.name_max_chars);
  readonly hasNewKey = $derived(this.as === 'known by cookie' || this.as === 'known by password');
  readonly trouble = $derived.by((): Trouble | null => {
    if (this.step.at !== 'form') return null;
    return this.isTooLong && !this.hasNewKey ? 'too_long' : this.step.trouble;
  });
  /** The dark speaks only while nothing can be lost. */
  readonly isDark = $derived(
    this.dark &&
      (['form', 'crowded'].includes(this.step.at) ||
        (this.step.at === 'sending' && this.as !== 'new')),
  );
  readonly canSend = $derived(
    this.step.at === 'form' &&
      !this.isDark &&
      (this.trouble === null ||
        ['our_fault', 'no_new_names', 'in_the_way'].includes(this.trouble)) &&
      this.secret !== '' &&
      (this.name !== '' || this.as === 'known by cookie'),
  );
  readonly isRenewal = $derived(this.#renewsIn !== null);
  /** She has asked for the old password to end, and there is no yes yet. */
  readonly isEnding = $derived(
    this.step.at === 'renewed' && (this.step.stage === 'ending' || this.step.stage === 'cut'),
  );

  /** Leaving now would lose the only copy of the password. */
  readonly isUnsaved = $derived(
    !this.saved &&
      !this.#leaving &&
      ((this.as === 'new' &&
        (this.#unconfirmed !== '' || ['sending', 'unanswered', 'joined'].includes(this.step.at))) ||
        // The old one may have ended, and the cookie with it.
        (this.#renewsIn !== null && (this.#unconfirmed !== '' || this.isEnding))),
  );

  scene(narrow: boolean): Scene {
    const { step, trouble } = this;
    const name = this.#called;
    let guest: Guest = { is: this.as === 'new' ? 'new' : 'unproved' };
    let beside = 'at the door';
    let says = this.as === 'new' ? SAYS.hello(name, narrow) : SAYS.isThatYou(name);
    if (this.#lightIsBack && name)
      says = this.as === 'new' ? SAYS.light(name) : SAYS.lightAndYou(name);
    if (this.hasNewKey) {
      guest = { is: 'kept' };
      says = SAYS.keptSeat(name);
    }
    if (trouble) says = TROUBLES[trouble].says(name, narrow);
    if (trouble === 'name_taken' || trouble === 'too_long') beside = '';
    // Before anybody has typed a password here none is proven.
    if (trouble === 'in_the_way' && this.as === 'back' && this.secret !== '')
      guest = { is: 'outside' };
    switch (step.at) {
      case 'asking':
        guest = { is: 'behind', front: step.others[0] ?? '', signedIn: together(step.others) };
        beside = 'signed in here';
        says = SAYS.needsPassword(together(step.others), step.others.length > 1);
        break;
      case 'unanswered':
        says = this.askedToSave && !this.saved ? SAYS.isItSaved() : SAYS.noAnswer();
        break;
      case 'joined':
        if (step.kept === 'foreign') {
          guest = { is: 'outside' };
          says =
            this.askedToSave && !this.saved
              ? SAYS.isItSaved()
              : TROUBLES.in_the_way.says(name, narrow);
          break;
        }
        guest = { is: 'seated', wasNew: true };
        if (!step.seated) break;
        beside = 'only you fit in';
        says = SAYS.madeForYou(name);
        if (step.kept !== 'yes') says = TROUBLES[NOT_IN[step.kept]].says(name, narrow);
        if (this.askedToSave && !this.saved) says = SAYS.isItSaved();
        break;
      case 'returned':
        guest = step.seated ? { is: 'seated', wasNew: false } : { is: 'proved' };
        says = SAYS.thereYouAre(name);
        break;
      case 'crowded':
        guest = { is: 'twice' };
        says = SAYS.closeOne();
        break;
      case 'renewed':
        // Her place in the hall is empty again as soon as only she fits in.
        guest = step.stage === 'ended' ? { is: 'new' } : { is: 'seated', wasNew: false };
        beside = 'signed in here';
        says = SAYS.newOne(name);
        if (step.stage === 'cut') {
          beside = 'at the door';
          says = SAYS.dark();
        }
        if (this.askedToSave && !this.saved) says = SAYS.isItSaved();
        if (step.stage === 'both' && step.failed) says = TROUBLES.our_fault.says(name, narrow);
        if (step.stage === 'ended' || step.stage === 'unsaved') {
          beside = 'only you fit in';
          says = SAYS.thereYouAre(name);
        }
        if (step.stage === 'replaced') {
          says = SAYS.dontKeep(name);
          if (!step.isIn) beside = '';
        }
        break;
      case 'closed':
        says = SAYS.flown();
        break;
      case 'form':
      case 'sending':
        break;
    }
    if (this.isDark) says = SAYS.dark();
    return {
      empties: this.#empties,
      open: !this.#leaving && (this.name !== '' || this.hasNewKey),
      awake: this.#awake,
      speaks:
        this.#awake || this.hasNewKey || trouble !== null || this.isDark || step.at === 'closed',
      name,
      isAlone: trouble === 'too_long' || trouble === 'name_taken',
      beside: name ? beside : '',
      bird: this.#rested,
      guest,
      says,
      isShort: step.at === 'renewed' && step.stage !== 'unsaved',
      light:
        step.at === 'closed'
          ? 'everybody has flown'
          : this.isDark || (step.at === 'renewed' && step.stage === 'cut')
            ? 'out'
            : 'on',
    };
  }

  typeName(name: string, odd: boolean): void {
    // It stays until there is time to read it.
    this.odd ||= odd;
    if (name === this.name) return;
    this.name = name;
    this.#touch();
    clearTimeout(this.#resting);
    if (name === '') {
      this.odd = odd;
      this.#awake = false;
      this.#opened = 0;
      return;
    }
    this.#called = name;
    if (this.#opened === 0) {
      this.#opened = performance.now();
      void this.lookForServer();
    }
    if (this.isTooLong) {
      this.#awake = false;
      return;
    }
    // The bird comes when the hand rests, and Qualm speaks when the last one has turned.
    const rest = Math.max(WALL_MS, this.#opened + 760 - performance.now());
    this.#resting = setTimeout(() => this.#wake(), rest);
  }

  typeSecret(secret: string): void {
    // Pasted with a space behind it, which nobody sees under the dots.
    this.secret = secret.trim();
    this.#touch();
  }

  /** The same door with other words. */
  turn(): void {
    if (this.step.at !== 'form') return;
    this.as = this.as === 'new' ? 'back' : 'new';
    this.secret = '';
    this.odd = false;
    this.#touch();
    clearTimeout(this.#resting);
    if (this.name === '') return;
    this.#opened ||= performance.now();
    this.#called = this.name;
    this.#wake();
  }

  async press(): Promise<void> {
    if (!this.canSend) return;
    clearTimeout(this.#resting);
    this.#wake();
    this.#startSending();
    const others = this.#agreed || this.hasNewKey ? [] : await this.#others();
    if (others.length > 0) this.step = { at: 'asking', others };
    else await this.#send();
  }

  async comeIn(): Promise<void> {
    this.#agreed = true;
    if (this.#renewsIn !== null) {
      this.#letGo = holdLines(this.#renewsIn);
      return this.#end(this.#renewsIn);
    }
    await this.#send();
  }

  stay(): void {
    const swarm = this.#renewsIn ?? this.swarm ?? openedLast();
    if (swarm !== null) this.enter(swarm, null);
  }

  /** The same join once more. */
  async retry(): Promise<void> {
    await this.#send();
  }

  /** Back to the form while a join is unconfirmed, for another name. The first time the password is
   * asked for: the join may have gone through. */
  startOver(): void {
    if (!this.saved && !this.askedToSave) {
      this.askedToSave = true;
      return;
    }
    this.secret = this.#sent;
    this.#sent = '';
    this.step = { at: 'form', trouble: null };
  }

  /** With a seat she is the first one here: everybody leaves, and she is handed over where she sits.
   * At once, because a phone shows its keyboard only within the press. */
  goIn(seat: Seat | null): void {
    if (this.step.at !== 'joined' || this.#leaving) return;
    if (!this.saved && !this.askedToSave) {
      this.askedToSave = true;
      return;
    }
    if (this.step.kept === 'yes') {
      // She has been asked, and says that it is saved.
      mark({ swarm: this.step.swarm, name: this.name }, 'unsaved', false);
      if (seat) {
        this.#leaving = this.#empties = true;
        this.#awake = false;
        this.enter(this.step.swarm, seat);
      } else this.#leave(this.step.swarm);
      return;
    }
    // Not signed in here after all.
    this.credential = '';
    this.saved = this.askedToSave = false;
    this.step = { at: 'form', trouble: null };
    this.turn();
  }

  /** There is room again. */
  goThrough(): void {
    if (this.step.at === 'crowded' && this.swarm !== null) this.#leave(this.swarm);
  }

  /** Puts a new password in her hand. The server has taken it, and the old one still works. */
  show({ swarm, name, made }: Renewed): void {
    this.as = 'back';
    this.name = this.#called = this.#rested = name;
    this.#awake = true;
    if (made === null) {
      this.step = { at: 'renewed', swarm, stage: 'unsaved' };
      return;
    }
    this.#renewsIn = swarm;
    this.credential = made.take();
    this.saved = this.askedToSave = this.#agreed = false;
    this.step = { at: 'renewed', swarm, stage: 'both', failed: false };
    mark({ swarm, name }, 'untried', true);
    // From now on, not only from the press: whoever uses it elsewhere ends all her lines at once.
    this.#letGo = holdLines(swarm);
  }

  async makeNew(): Promise<void> {
    const { step, name } = this;
    if (step.at !== 'renewed' || this.making === 'waiting') return;
    if (step.stage !== 'unsaved' && !(step.stage === 'replaced' && step.isIn)) return;
    this.making = 'waiting';
    const made = await this.inside.make(name);
    if (this.#gone || this.#leaving) return;
    this.making = typeof made === 'string' ? made : null;
    if (typeof made === 'string') return;
    if ('refusal' in made) this.#standOutside(made.refusal);
    else this.show({ swarm: step.swarm, name, made });
  }

  setSaved(isSaved: boolean): void {
    this.saved = isSaved;
    const { step, name } = this;
    if (isSaved && (step.at === 'renewed' || step.at === 'joined'))
      mark({ swarm: step.swarm, name }, 'unsaved', false);
  }

  /** Signs in with the new one, which ends the old one everywhere. */
  async endOld(): Promise<void> {
    if (this.step.at !== 'renewed' || this.step.stage !== 'both') return;
    if (!this.saved && !this.askedToSave) {
      this.askedToSave = true;
      return;
    }
    await this.#end(this.step.swarm);
  }

  /** Somebody has used the new one elsewhere, or replaced it. */
  async lineEnded(): Promise<void> {
    if (this.step.at === 'renewed' && this.step.stage === 'both') await this.#end(this.step.swarm);
  }

  async #end(swarm: string): Promise<void> {
    const { name, credential } = this;
    const renewed = { at: 'renewed', swarm } as const;
    this.step = { ...renewed, stage: 'ending', slow: false, late: false };
    this.#later(QUICK_MS, () => {
      if (this.step.at === 'renewed' && this.step.stage === 'ending')
        this.step = { ...this.step, slow: true };
    });
    this.#later(LATE_MS, () => {
      if (this.step.at === 'renewed' && this.step.stage === 'ending')
        this.step = { ...this.step, late: true };
    });
    this.inside.rest();
    const others = this.#agreed ? [] : await this.#others(swarm);
    if (this.#gone) return;
    if (others.length > 0) {
      // Her other pages do not wait for an answer to this.
      this.#letGo();
      this.step = { at: 'asking', others };
      return;
    }
    // If the page goes before the answer, the old one may have ended all the same.
    const wasUnsaved = isMarked({ swarm, name }, 'unsaved');
    if (!this.saved) mark({ swarm, name }, 'unsaved', true);
    for (;;) {
      const reply = await knock(swarm, 'sign-in', { name, credential }, this.#cut.signal);
      if (this.#gone) return;
      if (reply.type === 'welcome') return this.#letIn(reply);
      if (reply.type === 'refused') {
        const meaning = meaningOf(reply.refusal);
        if (meaning === 'bad_password') {
          // What she holds is dead, and whether she has the newer one nobody knows here.
          mark({ swarm, name }, 'unsaved', true);
          return this.#replaced(swarm);
        }
        if (meaning === 'key_changed') {
          // Not by the cookie: a try without an answer may have ended the old password.
          this.#password = credential;
          this.#unconfirmed = name;
          this.as = 'known by password';
          this.step = { at: 'form', trouble: null };
          return;
        }
        if (meaning === 'swarm_closed') return this.#turnAway(meaning);
        if (this.#unconfirmed === '') {
          mark({ swarm, name }, 'unsaved', wasUnsaved);
          this.step = { ...renewed, stage: 'both', failed: true };
          // If the line was refused just now, this would go round and round without a pause.
          this.#later(ASK_AGAIN_MS, () => {
            if (this.step.at === 'renewed' && this.step.stage === 'both') void this.inside.open();
          });
          return;
        }
      }
      if (this.#unconfirmed === '') {
        this.#unconfirmed = name;
        this.askedToSave = false;
        this.step = { ...renewed, stage: 'cut' };
      }
      await this.#sleep(ASK_AGAIN_MS);
      if (this.#gone) return;
    }
  }

  /** The new one is worth nothing any more. Whether she is still in, only the cookie says, and that can
   * take minutes: while another tab waits for its answer, this line waits for that tab. */
  async #replaced(swarm: string): Promise<void> {
    const { name } = this;
    const replaced = { at: 'renewed', swarm, stage: 'replaced' } as const;
    // At once, or its page would stand there with an empty field.
    this.step = { ...replaced, isIn: false, hasNewer: false };
    this.credential = this.#unconfirmed = '';
    this.saved = this.askedToSave = false;
    this.#renewsIn = null;
    // First, or this line would wait for its own page.
    this.#letGo();
    const refusal = await this.inside.open();
    if (this.#gone) return;
    if (refusal === null) {
      const hasNewer = isMarked({ swarm, name }, 'untried');
      this.step = { ...replaced, isIn: true, hasNewer };
      return;
    }
    this.#standOutside(refusal);
  }

  /** She was signed in until now. */
  #standOutside(refusal: Turned): void {
    this.step = { at: 'form', trouble: null };
    this.#meet(refusal, true, false);
  }

  #ended(swarm: string, kept: Kept): void {
    this.#renewsIn = null;
    this.#unconfirmed = '';
    if (kept === 'yes') {
      this.as = 'back';
      this.step = { at: 'renewed', swarm, stage: 'ended' };
      void this.inside.open();
      return;
    }
    // As after joining: the password stands there, and the page says what is wrong.
    this.as = 'new';
    this.step = { at: 'joined', swarm, kept, seated: true };
  }

  /** From any page where she is signed in, back into the window. */
  goBack(): void {
    const { step, name } = this;
    if (step.at !== 'renewed' || this.isEnding || this.#leaving) return;
    if (step.stage === 'replaced' && !step.isIn) return;
    this.inside.drop();
    // She says that it is saved, and is not asked again.
    if (step.stage === 'unsaved') mark({ swarm: step.swarm, name }, 'unsaved', false);
    this.#leave(step.swarm);
  }

  /** Whether somebody may go Back. The first time the password is asked for. */
  mayGo(): boolean {
    if (!this.isUnsaved || this.askedToSave) return true;
    this.askedToSave = true;
    if (this.step.at === 'form') {
      // Turned away on a second try. The password of the first is shown once more.
      this.name = this.#called = this.#rested = this.#unconfirmed;
      this.#awake = true;
      this.#sent = this.secret;
      this.step = { at: 'unanswered' };
    }
    return false;
  }

  /** Whether there is a connection is known from our own requests alone. */
  lookForServer(): Promise<void> {
    return (this.#looking ??= this.#lookForServer().finally(() => {
      this.#looking = null;
    }));
  }

  async #lookForServer(): Promise<void> {
    while (!this.#gone && !(await isReachable())) {
      this.dark = true;
      this.#lightIsBack = false;
      await this.#sleep(ASK_AGAIN_MS);
    }
    this.#lightIsBack ||= this.dark;
    this.dark = false;
  }

  /** The page is taken away. */
  end(): void {
    this.#gone = true;
    this.inside.drop();
    this.#letGo();
    this.#cut.abort();
    this.secret = this.credential = this.#sent = this.#password = '';
    clearTimeout(this.#resting);
    for (const timer of this.#timers) clearTimeout(timer);
  }

  #touch(): void {
    this.#lightIsBack = false;
    this.#sendAgain = false;
    if (this.step.at === 'form') this.step = { at: 'form', trouble: null };
  }

  #wake(): void {
    this.#rested = this.#called;
    this.#awake = this.#rested !== '' && !this.isTooLong;
  }

  /** Who would lose the place in this browser. Without a swarm nobody knows which it will be. */
  async #others(swarm = this.swarm): Promise<string[]> {
    if (swarm === null) {
      const last = openedLast();
      const seats = swarms().toSorted(
        (a, b) => Number(b.swarm === last) - Number(a.swarm === last),
      );
      const names = seats.map((seat) => seat.name);
      return names.filter((name, index) => names.indexOf(name) === index);
    }
    const here = await whoIsHere(swarm);
    this.#keepsCookies = here.type === 'welcome';
    const name =
      here.type === 'welcome'
        ? here.name
        : here.type === 'refused' && here.refusal.code === 'bad_credential'
          ? undefined
          : swarms().find((seat) => seat.swarm === swarm)?.name;
    return name === undefined || name === this.name ? [] : [name];
  }

  #startSending(): void {
    this.step = { at: 'sending', sent: false, slow: false };
    clearTimeout(this.#slowly);
    this.#slowly = this.#later(QUICK_MS, () => {
      if (this.step.at === 'sending') this.step = { ...this.step, slow: true };
    });
  }

  async #send(): Promise<void> {
    this.#sendAgain = false;
    if (this.step.at !== 'sending') this.#startSending();
    if (this.step.at === 'sending') this.step = { ...this.step, sent: true };
    this.#sent ||= this.secret;
    // Out of its field while it is on its way, or browsers offer to keep the key as a password.
    if (this.as !== 'back') this.secret = '';
    const reply = await this.#knock();
    if (this.#gone) return;
    switch (reply.type) {
      case 'welcome':
        this.#sent = '';
        // Until the cookie was looked at, leaving would lose a new password that is not copied.
        if (this.#renewsIn === null) this.#unconfirmed = '';
        await this.#letIn(reply);
        break;
      case 'refused':
        if (reply.refusal.code === 'over_limit')
          this.until = untilOf(Date.now(), reply.refusal.seconds);
        this.#turnAway(meaningOf(reply.refusal));
        break;
      case 'lost':
        if (this.as === 'new') {
          this.#unconfirmed = this.name;
          this.step = { at: 'unanswered' };
          break;
        }
        // Nothing can be lost here, so it is sent again, unless something is changed before.
        this.secret = this.#sent;
        this.#sent = '';
        this.step = { at: 'form', trouble: null };
        this.dark = true;
        this.#sendAgain = true;
        await this.#sleep(ASK_AGAIN_MS);
        await this.lookForServer();
        if (this.#sendAgain && this.step.at === 'form' && !this.#gone) await this.#send();
    }
  }

  #knock(): Promise<Reply> {
    const { swarm, name } = this;
    const { signal } = this.#cut;
    const key = this.#sent;
    switch (this.as) {
      case 'new': {
        if (this.#unconfirmed !== '' && this.#unconfirmed !== name) {
          this.credential = this.#unconfirmed = '';
          this.saved = this.askedToSave = false;
        }
        const credential = (this.credential ||= newCredential());
        return knock(swarm, 'join', { type: 'join', key, name, credential }, signal);
      }
      case 'back':
        return knock(swarm, 'sign-in', { name, credential: key }, signal);
      case 'known by cookie':
        return knock(swarm, 'return', { key }, signal);
      case 'known by password': {
        const credential = this.#password;
        return knock(swarm, 'join', { type: 'join', key, name, credential }, signal);
      }
    }
  }

  #turnAway(meaning: ReturnType<typeof meaningOf>): void {
    const sent = this.#sent;
    this.#sent = '';
    // The one refusal that also answers the first try: with its password the name would be ours.
    if (meaning === 'name_taken') this.#unconfirmed = '';
    // The password on this page opens nothing any more, so no other page has to wait for it.
    if (meaning === 'name_taken' || meaning === 'swarm_closed') this.#letGo();
    if (meaning === 'swarm_closed') {
      this.secret = this.credential = this.#password = this.#unconfirmed = '';
      this.#renewsIn = null;
      // It waits for them. That nobody can sign in is no answer to her.
      if (!this.inside.closed(this.name)) this.step = { at: 'closed' };
      return;
    }
    if (meaning === 'key_changed' && this.as === 'back') {
      this.#password = sent;
      this.secret = '';
      this.as = 'known by password';
      this.step = { at: 'form', trouble: null };
      return;
    }
    if (meaning === 'bad_password' && this.as === 'known by cookie') {
      // The cookie is worth nothing any more. Nobody has typed a password yet.
      this.as = 'back';
      this.step = { at: 'form', trouble: null };
      return;
    }
    this.secret = sent;
    // The bird belongs to somebody else who has that name.
    if (meaning === 'name_taken') this.#awake = false;
    this.step = { at: 'form', trouble: meaning === 'key_changed' ? 'our_fault' : meaning };
  }

  async #letIn({ swarm, name }: { swarm: string; name: string }): Promise<void> {
    // Only the socket shows whether the browser keeps the cookie. It can drop it without a word, and
    // another program on the same host can have set one that stands in its way.
    const here = await whoIsHere(swarm);
    // Not before: her other lines need the new cookie.
    this.#letGo();
    if (this.#gone) return;
    const kept = this.#keptBy(here, name);
    const isIn = kept === 'yes' || kept === 'old page';
    if (isIn) {
      remember({ swarm, name }, true);
      rememberOpen(swarm);
    }
    // With the new key alone nobody has shown a password.
    if (this.as !== 'known by cookie') {
      mark({ swarm, name }, 'untried', false);
      const isOnPage = this.as === 'new' || this.#renewsIn !== null;
      if (isIn) mark({ swarm, name }, 'unsaved', isOnPage && !this.saved);
    }
    if (this.#renewsIn !== null) {
      this.#ended(swarm, kept);
      return;
    }
    if (!isIn && this.as !== 'new') {
      this.step = { at: 'form', trouble: NOT_IN[kept] };
      return;
    }
    // A line that is open could still be that of the name before.
    if (this.as !== 'new' || kept === 'yes') this.joined(swarm);
    switch (this.as) {
      case 'new': {
        const joined = { at: 'joined', swarm, kept } as const;
        this.step = { ...joined, seated: false };
        this.#later(460, () => {
          this.step = { ...joined, seated: true };
        });
        break;
      }
      case 'back':
        this.step = { at: 'returned', seated: false };
        this.#later(900, () => {
          this.step = { at: 'returned', seated: true };
        });
        this.#later(1900, () => this.#leave(swarm));
        break;
      case 'known by cookie':
      case 'known by password':
        this.#leave(swarm);
    }
  }

  #keptBy(here: Reply, name: string): Kept {
    if (here.type === 'welcome') return here.name === name ? 'yes' : 'foreign';
    if (here.type === 'lost') return 'yes';
    if (here.refusal.code === 'version') return 'old page';
    if (here.refusal.code !== 'bad_credential') return 'yes';
    return this.#keepsCookies || seesForeignCookie() ? 'foreign' : 'no';
  }

  /** The wall closes, and then the window opens. */
  #leave(swarm: string): void {
    this.#leaving = true;
    this.#awake = false;
    this.#later(WALL_MS, () => this.enter(swarm, null));
  }

  #later(ms: number, then: () => void): ReturnType<typeof setTimeout> {
    const timer = setTimeout(then, ms);
    this.#timers.push(timer);
    return timer;
  }

  #sleep(ms: number): Promise<void> {
    return new Promise((resolve) => this.#later(ms, resolve));
  }
}

const isCrowd = (refusal: Turned) =>
  refusal !== null &&
  refusal !== 'foreign' &&
  refusal.code === 'over_limit' &&
  refusal.limit === 'connections';

export const together = (names: string[]) => new Intl.ListFormat('en').format(names);
