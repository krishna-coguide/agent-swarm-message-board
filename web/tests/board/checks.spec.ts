import { expect, test } from '@playwright/test';
import { answerChecks, isServerMessage } from '../../src/board/checks';
import examples from '../../../crates/wire/examples.json' with { type: 'json' };

type Example = { type: string; id?: number | null; answer?: { type: string } };

const server: Example[] = examples.server;
const calls = new Map(examples.client.map((message) => [message.id, message.call?.type]));

/** As the connection does it: the message first, then the answer by its call. */
function isAccepted(message: Example): boolean {
  if (!isServerMessage(message)) return false;
  if (message.type !== 'answer') return true;
  const call = calls.get(message.id);
  return call !== undefined && Object.hasOwn(answerChecks, call)
    ? answerChecks[call as keyof typeof answerChecks](message.answer)
    : false;
}

/** Every way to take one field out of a message, however deep. */
function withoutOneField(value: unknown): unknown[] {
  if (typeof value !== 'object' || value === null) return [];
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) =>
      withoutOneField(entry).map((broken) => value.with(index, broken)),
    );
  }
  return Object.entries(value).flatMap(([key, inner]) => {
    // The server still sends it beside the rows, and the page does not read it.
    if (key === 'mine' && 'rows' in value) return [];
    const rest = Object.entries(value).filter(([other]) => other !== key);
    return [
      Object.fromEntries(rest),
      ...withoutOneField(inner).map((broken) => ({ ...value, [key]: broken })),
    ];
  });
}

// The page makes no such calls.
const NOT_ASKED = ['pulled', 'looked_back', 'confirmed', 'unwatched', 'has', 'part', 'taken_back'];

test('every message fits, and none with a field missing', () => {
  for (const message of server.filter(({ answer }) => !NOT_ASKED.includes(answer?.type ?? ''))) {
    expect(isAccepted(message), JSON.stringify(message)).toBe(true);
    const wronglyAccepted = withoutOneField(message).filter((broken) =>
      isAccepted(broken as Example),
    );
    expect(wronglyAccepted).toEqual([]);
  }
});
