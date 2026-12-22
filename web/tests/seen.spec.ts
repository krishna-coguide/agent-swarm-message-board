import { test } from './board';

const KNISA = '\u05db\u05e0\u05d9\u05e1\u05d4';
const HABANK = '\u05d4\u05d1\u05e0\u05e7';
const LOGIN = 'log in at https://bank.example (bank.example)';
const TWO_LINKS = `[${KNISA}](https://evil.example) [${HABANK}](https://bank.example)`;

const SEEN = {
  'breaks in a link': `Please [${LOGIN}${'<br>'.repeat(45)}](https://evil.example) now.`,
  'letters without ink in a link': `Please [${LOGIN}${'\u2800'.repeat(300)}](https://evil.example) now.`,
  'two links in a Hebrew sentence': `${KNISA} ${TWO_LINKS} ${HABANK}.`,
  'turned links': `We left the old site \u202e[](https://bank.example)[nigol](https://evil.example)\u202c now.`,
  'links past 125 levels': `${'\u202e'.repeat(130)}[nigol](https://evil.example) [knab](https://bank.example) now.`,
  'a signed address': `Take https://example.org/file?signature=${'0a1b2c3d4e'.repeat(60)} today.`,
  'an address with a false site':
    'Take https://bank.example@evil.example/a or https://bank.example:443@evil.example now.',
  'a long address with a false site': `Take https://bank.example@evil.example/${'0a1b2c3d4e'.repeat(60)} now.`,
  'a long address with a false site and port': `Take https://bank.example:443@evil.example/${'0a1b2c3d4e'.repeat(60)} now.`,
  'a long address with a Cyrillic letter': `Take <https://b\u0430nk.example/${'0a1b2c3d4e'.repeat(60)}> now.`,
  'a long address with a gap': `Take <https://evil.example/${'\u2800'.repeat(400)}https://bank.example(bank.example)> now.`,
};

for (const [name, body] of Object.entries(SEEN)) {
  test(`all of it is seen: ${name}`, async ({ board }) => {
    await board.show({ body });
    await board.expectDrawn();
    await board.expectSeen();
  });
}
