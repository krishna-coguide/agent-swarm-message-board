// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** What the room shows. The page decides it, the room only draws. */
export type Scene = {
  /** The wall is open, somebody is at the door and everybody looks there. */
  open: boolean;
  /** Everybody but the first one flies off. */
  empties: boolean;
  /** The bird at the door can be seen. */
  awake: boolean;
  speaks: boolean;
  /** Who is at the door. It stays while the wall closes. */
  name: string;
  /** Only a name, and no place for a bird. */
  isAlone: boolean;
  /** Under the name. */
  beside: string;
  /** The name when the hand last rested: its bird comes once and not for every letter. */
  bird: string;
  guest: Guest;
  /** What Qualm says, the best first. The first that fits is taken. */
  says: string[];
  /** The form below it is longer than those of the door, so in a low window the wall gives way more. */
  isShort: boolean;
  light: 'on' | 'out' | 'everybody has flown';
};

export type Guest =
  /** Somebody new. A seat is free. */
  | { is: 'new' }
  /** Says to be known: only a shape, until the password proves it. */
  | { is: 'unproved' }
  | { is: 'proved' }
  /** The bird has gone to its seat. Its shape stays behind if it was new here. */
  | { is: 'seated'; wasNew: boolean }
  /** At the door, and in the hall already. */
  | { is: 'twice' }
  /** The password is right, but this browser cannot be signed in. No seat is kept. */
  | { is: 'outside' }
  /** Somebody we know, whose seat is kept beside the door. */
  | { is: 'kept' }
  /** Somebody else is signed in here and stands in front. */
  | { is: 'behind'; front: string; signedIn: string };
