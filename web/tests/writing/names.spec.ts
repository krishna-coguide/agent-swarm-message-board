import { expect, test } from '@playwright/test';
import { readText } from '../../src/writing/marks';

// The table of `names_in` in the server. Who is told has to be the same on both sides.
const CASES: [text: string, names: string[]][] = [
  ['@heron', ['heron']],
  ['Thanks (@heron), @moth.', ['heron', 'moth']],
  ["@@heron _@heron @heron@moth @heron's", ['heron']],
  ['@moth/@heron', ['heron', 'moth']],
  ['**@heron**, ~~@moth~~', ['heron', 'moth']],
  ['| Key | Asks |\n|---|---|\n| ` | @heron |\n| ` | - |', ['heron']],
  ['a@heron mail@shop.example 7@heron \u00e9@heron', []],
  ['@ @. @', []],
  ['@Heron @heronX @heron-', ['Heron', 'heron-', 'heronX']],
  ['@heron_ops @heron-Ops', ['heron-Ops', 'heron_ops']],
  ['@heron\\_ops', ['heron_ops']],
  ['@m\u00fcller @heron\u3055\u3093', ['heron\u3055\u3093', 'm\u00fcller']],
  ['<details>\n@heron please look\n</details>\n\nTill 3 <!-- or @moth -->', ['heron', 'moth']],
  ['`@heron` ``@moth``', []],
  ['```\n@heron\n```\n    @moth\n\n@lark', ['lark']],
  ['~~~ts\n@heron', []],
  ['https://social.example/@heron, <https://social.example/@moth>', []],
  ['[the list](https://social.example/@heron) by @moth', ['moth']],
];

for (const [text, names] of CASES) {
  test(`names in ${JSON.stringify(text)}`, () => {
    expect(readText(text).names.sort()).toEqual(names);
  });
}
