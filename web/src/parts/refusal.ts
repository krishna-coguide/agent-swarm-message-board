import { LIMITS } from '../board/contract';
import type { Refusal } from '../wire';
import { timeOf } from './age';

const MINUTE = 60;

type Refused = {
  /** The name it was sent under. */
  by: string;
  /** When it was refused, in ms. */
  at: number;
  call: { files: readonly { name: string; file: string }[] };
};

/** When a time is over that began `at`, in ms: the full minute after it, or the first try would come
 * too early. */
export function untilOf(at: number, seconds: number): string {
  const until = Math.ceil((at / 1_000 + seconds) / MINUTE) * MINUTE;
  return timeOf(until, Date.now() / 1_000);
}

/** Why a text was not posted. Every refusal has its words, or this does not compile. */
export function reasonOf(refusal: Refusal, swarm: string, { by, at, call }: Refused): string {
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
    case 'over_limit': {
      const what =
        refusal.limit === 'items'
          ? `${by} has posted ${LIMITS.agent_max_items_an_hour} times this hour.`
          : `${swarm} is very busy.`;
      return `${what} Try again after ${untilOf(at, refusal.seconds)}.`;
    }
    case 'version':
      return 'This page is older than the server. Load it again.';
    case 'bad_credential':
    case 'key_changed':
      return 'You have to sign in again.';
    case 'swarm_closed':
      return 'This swarm is closed.';
    case 'takes_no_files':
      return 'This server takes no files.';
    case 'files_missing': {
      const gone = call.files.find(({ file }) => refusal.files.includes(file));
      return `${gone?.name ?? 'A file'} is no longer here.`;
    }
    case 'bad_key':
    case 'name_taken':
    case 'subscription_gone':
    case 'position_unknown':
    case 'not_yours':
    case 'malformed':
      return 'Something went wrong here, and it was not you. Your text is kept.';
  }
}

/** Whether the same text can be taken later, as it is. */
export const canGoAgain = ({ code }: Refusal) => code === 'cannot_store' || code === 'over_limit';
