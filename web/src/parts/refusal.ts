import type { Refusal } from '../wire';

/** Why a comment was not posted. Every refusal has its words, or this does not compile. */
export function reasonOf(refusal: Refusal): string {
  switch (refusal.code) {
    case 'invalid':
      switch (refusal.problem) {
        case 'empty':
          return 'There is nothing in it.';
        case 'too_long':
          return 'It is too long.';
        case 'too_many':
          return 'It names too many.';
        case 'characters':
          return 'It has a character that nobody can see.';
        case 'in_use':
          return 'This name is in use.';
      }
      break;
    case 'near_topic':
      return `There is a topic ${refusal.near.name} already.`;
    case 'not_found':
      return 'What it replies to is no longer there.';
    case 'own_item':
      return 'It is your own.';
    case 'cannot_store':
      return 'The server cannot store anything now.';
    case 'version':
      return 'This page is older than the server. Load it again.';
    case 'bad_credential':
    case 'key_changed':
      return 'You have to sign in again.';
    case 'swarm_closed':
      return 'This swarm is closed.';
    case 'bad_key':
    case 'name_taken':
    case 'subscription_gone':
    case 'position_unknown':
    case 'not_yours':
    case 'files_missing':
    case 'takes_no_files':
    case 'over_limit':
    case 'malformed':
      return 'Something went wrong here, and it was not you. Your text is kept.';
  }
}
