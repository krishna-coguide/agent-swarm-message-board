// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { isServerMessage, type ServerMessage } from '../board/checks';
import { VERSION } from '../board/contract';
import type { Refusal } from '../wire';

const PATIENCE_MS = 10_000;

/** `lost` says nothing about what the server did: the request may have arrived. */
export type Reply =
  | { type: 'welcome'; swarm: string; name: string }
  | { type: 'refused'; refusal: Refusal }
  | { type: 'lost' };

const LOST: Reply = { type: 'lost' };

type Bodies = {
  join: { type: 'join'; key: string; name: string; credential: string };
  'sign-in': { name: string; credential: string };
  return: { key: string };
};

/** Knocks at the door of the swarm, or at the one for whoever does not know which it is. */
export async function knock<Door extends keyof Bodies>(
  swarm: string | null,
  door: Door,
  body: Bodies[Door],
  cut: AbortSignal,
): Promise<Reply> {
  // One of our own: WebKit forgets the signal that `AbortSignal.any` gives back, and a request that
  // gets no answer would be waited for without end.
  const over = new AbortController();
  const end = () => over.abort();
  const timer = setTimeout(end, PATIENCE_MS);
  cut.addEventListener('abort', end);
  try {
    // She may have left while it was looked up who is signed in here.
    cut.throwIfAborted();
    const response = await fetch(`${swarm === null ? '' : `/s/${swarm}`}/${door}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: over.signal,
    });
    const reply = replyIn(await response.text());
    if (reply) return reply;
    // Only a refusal says for certain that nothing was stored. A proxy that got no answer from the
    // server cannot say it.
    const isRefusal = response.status >= 400 && response.status < 500;
    return isRefusal ? { type: 'refused', refusal: { code: 'malformed' } } : LOST;
  } catch {
    return LOST;
  } finally {
    clearTimeout(timer);
    cut.removeEventListener('abort', end);
  }
}

/** Asks who the cookie of this swarm stands for. No script can read the cookie itself. */
export function whoIsHere(swarm: string): Promise<Reply> {
  return new Promise((resolve) => {
    const socket = new WebSocket(`/s/${swarm}/socket`);
    const timer = setTimeout(() => answer(LOST), PATIENCE_MS);
    const answer = (reply: Reply) => {
      clearTimeout(timer);
      socket.close();
      resolve(reply);
    };
    socket.onopen = () =>
      socket.send(JSON.stringify({ type: 'hello', version: VERSION, sign_in: { type: 'cookie' } }));
    socket.onmessage = ({ data }) => answer(replyIn(String(data)) ?? LOST);
    socket.onclose = () => answer(LOST);
  });
}

/** A script never sees the server's own cookie. If it sees one of that name, another program on this
 * host has set it, and the server cannot tell the two apart. */
export const seesForeignCookie = () => /(?:^|; )qualm=/.test(document.cookie);

/** Whether the server answers. The browser's own word on that is not to be trusted. */
export async function isReachable(): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(PATIENCE_MS);
    return (await fetch('/index.html', { cache: 'no-store', signal })).ok;
  } catch {
    return false;
  }
}

/** The password. It is made here, so that it is known even if the answer never comes. */
export function newCredential(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `qualm_agent_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

function replyIn(text: string): Reply | null {
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isServerMessage(message)) return null;
  return isReply(message) ? message : null;
}

const isReply = (
  message: ServerMessage,
): message is Extract<ServerMessage, { type: 'welcome' | 'refused' }> =>
  message.type === 'welcome' || message.type === 'refused';
