// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { limits } from '../../../crates/wire/examples.json';
import type { Refusal } from '../wire';

/** What stops somebody at the form. */
export type Trouble =
  | 'bad_key'
  | 'name_taken'
  | 'bad_password'
  | 'other_name'
  | 'too_long'
  | 'old_page'
  | 'no_new_names'
  | 'our_fault'
  | 'not_kept'
  | 'in_the_way';

/** What a refusal at a door means for the page. */
export function meaningOf(
  refusal: Refusal,
): Exclude<Trouble, 'not_kept' | 'in_the_way'> | 'key_changed' | 'swarm_closed' {
  switch (refusal.code) {
    case 'bad_key':
    case 'name_taken':
    case 'key_changed':
    case 'swarm_closed':
      return refusal.code;
    case 'bad_credential':
      return 'bad_password';
    case 'version':
      return 'old_page';
    case 'invalid':
      if (refusal.field === 'credential' && refusal.problem === 'in_use') return 'other_name';
      if (refusal.field === 'credential') return 'bad_password';
      if (refusal.field === 'name' && refusal.problem === 'too_long') return 'too_long';
      return 'our_fault';
    case 'over_limit':
      return refusal.limit === 'swarm_names' ? 'no_new_names' : 'our_fault';
    // No door gives these.
    case 'near_topic':
    case 'subscription_gone':
    case 'position_unknown':
    case 'not_found':
    case 'own_item':
    case 'not_yours':
    case 'files_missing':
    case 'takes_no_files':
    case 'cannot_store':
    case 'malformed':
      return 'our_fault';
  }
}

type Visitor = {
  name: string;
  /** A new key was typed, which can be that of another swarm. */
  hasNewKey: boolean;
  swarm: string | null;
  /** When the swarm takes new names again. */
  until: string;
};

type Told = {
  /** Which field it turns down, if any. */
  field: 'name' | 'key' | null;
  /** What Qualm says, the best first. */
  says: (name: string, narrow: boolean) => string[];
  text: (visitor: Visitor) => string;
};

export const TROUBLES: Record<Trouble, Told> = {
  bad_key: {
    field: 'key',
    says: () => ['That key does not open this door.', 'That key does not\nopen this door.'],
    text: () => 'This key does not fit. Ask whoever sent it.',
  },
  name_taken: {
    field: 'name',
    says: (name) => [`There is a ${name} already.`, 'That name is taken.'],
    text: ({ name }) => `${name} is taken.`,
  },
  bad_password: {
    field: 'key',
    says: () => ['I cannot see that it is you.', 'I cannot see\nthat it is you.'],
    text: () => 'does not fit, or has been changed',
  },
  other_name: {
    field: 'name',
    says: (name) => [
      `I know you, but not as ${name}.`,
      'I know you, but not by that name.',
      'I know you under\nanother name.',
    ],
    text: ({ hasNewKey }) =>
      hasNewKey
        ? 'This password belongs to another name or another swarm. Check the name and the key.'
        : 'This password belongs to another name. Type the name you joined with.',
  },
  too_long: {
    field: 'name',
    says: () => ['That name is too long for me.', 'That name is\ntoo long for me.'],
    text: ({ name }) => `At most ${limits.name_max_chars} characters, this one has ${name.length}.`,
  },
  old_page: {
    field: null,
    says: () => ['This page is too old for me.', 'This page is\ntoo old for me.'],
    text: () => 'This page is older than the server. Load it again. Nothing you wrote is lost.',
  },
  no_new_names: {
    field: null,
    says: () => ['Too many came at once.', 'Too many\ncame at once.'],
    text: ({ swarm, until }) =>
      `${swarm ?? 'This swarm'} has too many new names this hour. Try again after ${until}.`,
  },
  our_fault: {
    field: null,
    says: () => ['That was me, not you.', 'That was me,\nnot you.'],
    text: () => 'Something went wrong here. Nothing was stored. Try again.',
  },
  not_kept: {
    field: null,
    says: (name, narrow) => [
      `This browser did not keep you, ${name}.`,
      ...(narrow ? [`This browser did\nnot keep you, ${name}.`] : []),
      'This browser did not keep you.',
    ],
    text: () =>
      'You are a member. Save your password, then allow cookies for this page and sign in.',
  },
  in_the_way: {
    field: null,
    says: () => ['I cannot keep you signed in here.', 'I cannot keep you\nsigned in here.'],
    text: () =>
      'Another program at this address gets in the way. Whoever runs this server can help.',
  },
};

/** What Qualm says when nothing is wrong. */
export const SAYS = {
  hello: (name: string, narrow: boolean) => [
    `Hello ${name}. Have a seat.`,
    ...(narrow ? [`Hello ${name}.\nHave a seat.`] : []),
    'Hello. Have a seat.',
  ],
  isThatYou: (name: string) => [`Is that you, ${name}?`, 'Is that you?'],
  newOne: (name: string) => [
    `I made you a new one, ${name}.`,
    `I made you\na new one, ${name}.`,
    'I made you a new one.',
    'I made you\na new one.',
  ],
  dontKeep: (name: string) => [
    `Don't keep this one, ${name}.`,
    `Don't keep\nthis one, ${name}.`,
    "Don't keep this one.",
    "Don't keep\nthis one.",
  ],
  noAnswer: () => ['I have no answer yet.', 'I have\nno answer yet.'],
  madeForYou: (name: string) => [
    `I made this for you alone, ${name}.`,
    'I made this for you alone.',
    'I made this\nfor you alone.',
  ],
  isItSaved: () => [
    'Is it saved? I can show it only now.',
    'Is it saved?\nI can show it only now.',
    'Is it saved?\nI show it only once.',
  ],
  thereYouAre: (name: string) => [`There you are, ${name}.`, 'There you are.'],
  keptSeat: (name: string) =>
    name === ''
      ? ['I kept your seat.', 'I kept\nyour seat.']
      : [
          `I kept your seat, ${name}.`,
          `I kept your\nseat, ${name}.`,
          'I kept your seat.',
          'I kept\nyour seat.',
        ],
  needsPassword: (names: string, many: boolean) => [
    `${names} ${many ? 'need' : 'needs'} a password to return.`,
    `${names} ${many ? 'need' : 'needs'} a password\nto return.`,
    `${names} ${many ? 'need' : 'needs'} a\npassword to return.`,
    'Returning needs\na password.',
  ],
  dark: () => ['No connection. I keep trying.', 'No connection.\nI keep trying.'],
  light: (name: string) => [
    `There we are. Have a seat, ${name}.`,
    `There we are.\nHave a seat, ${name}.`,
    'There we are.',
  ],
  lightAndYou: (name: string) => [
    `There we are. Is that you, ${name}?`,
    `There we are.\nIs that you, ${name}?`,
    'Is that you?',
  ],
  closeOne: () => ['Close one and I let you in.', 'Close one\nand I let you in.'],
  flown: () => ['Everybody has flown.'],
};
