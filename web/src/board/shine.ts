// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

// Behind a photo a phone writes a second, small picture: how much brighter each place may shine on a
// screen that can. What says so is written anew here, and of its own notes only numbers are read.

const NUMBERS = [
  ...['GainMapMin', 'GainMapMax', 'Gamma', 'OffsetSDR', 'OffsetHDR'],
  ...['HDRCapacityMin', 'HDRCapacityMax'],
];
const FIXED: Record<string, string> = { Version: '1.0', BaseRenditionIsHDR: 'False' };

/** Null if they are not there, or if there is one that is not known: without it the photo would
 * shine wrongly. */
export function shineIn(notes: string): Record<string, string> | null {
  const found: Record<string, string> = {};
  for (const [, name = '', value = ''] of notes.matchAll(/\bhdrgm:(\w+)(?:="([^"]*)")?/g)) {
    if (NUMBERS.includes(name) && /^-?\d+(\.\d+)?(e-\d+)?$/.test(value))
      found[name] = String(Number(value));
    else if (FIXED[name] === value) found[name] = value;
    else return null;
  }
  return found.Version && found.GainMapMax && found.HDRCapacityMax ? found : null;
}

/** A piece of a JPEG of the kind that programs use for their own. */
function piece(marker: number, name: string, body: Uint8Array): Uint8Array {
  const head = new TextEncoder().encode(`${name}\0`);
  const whole = new Uint8Array(4 + head.length + body.length);
  new DataView(whole.buffer).setUint32(0, ((0xff00 | marker) << 16) | (whole.length - 2));
  whole.set(head, 4);
  whole.set(body, 4 + head.length);
  return whole;
}

const notesWith = (attributes: string, inside = '') =>
  piece(
    0xe1,
    'http://ns.adobe.com/xap/1.0/',
    new TextEncoder().encode(
      '<x:xmpmeta xmlns:x="adobe:ns:meta/">' +
        '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
        '<rdf:Description rdf:about="" xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/" ' +
        `${attributes}>${inside}</rdf:Description></rdf:RDF></x:xmpmeta>`,
    ),
  );

/** For the second picture. */
export const notesOf = (shine: Record<string, string>): Uint8Array =>
  notesWith(
    Object.entries(shine)
      .map(([name, value]) => `hdrgm:${name}="${value}"`)
      .join(' '),
  );

const item = (what: string) =>
  `<rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="image/jpeg" ${what}/></rdf:li>`;

/** For the first picture: that there is a second one, and how long it is. */
export const notesOnSecond = (length: number): Uint8Array =>
  notesWith(
    'xmlns:Container="http://ns.google.com/photos/1.0/container/" ' +
      'xmlns:Item="http://ns.google.com/photos/1.0/container/item/" hdrgm:Version="1.0"',
    `<Container:Directory><rdf:Seq>${item('Item:Semantic="Primary"')}` +
      `${item(`Item:Semantic="GainMap" Item:Length="${length}"`)}</rdf:Seq></Container:Directory>`,
  );

export const PLACES_LENGTH = 90;

/** The list of both pictures for the first one: how long each is and where it begins. `at` is where
 * this piece itself begins, because the places are counted from inside it. */
export function placesOf(at: number, first: number, second: number): Uint8Array {
  const list = new Uint8Array(82);
  const view = new DataView(list.buffer);
  list.set(new TextEncoder().encode('MM\0*'));
  view.setUint32(4, 8);
  view.setUint16(8, 3);
  const entry = (index: number, tag: number, type: number, count: number, value: number) => {
    const start = 10 + 12 * index;
    view.setUint16(start, tag);
    view.setUint16(start + 2, type);
    view.setUint32(start + 4, count);
    view.setUint32(start + 8, value);
  };
  // The version is the text 0100. Two pictures, and 16 bytes on each of them at 50.
  entry(0, 0xb000, 7, 4, 0x30313030);
  entry(1, 0xb001, 4, 1, 2);
  entry(2, 0xb002, 7, 32, 50);
  view.setUint32(50, 0x030000);
  view.setUint32(54, first);
  view.setUint32(70, second);
  view.setUint32(74, first - (at + 8));
  return piece(0xe2, 'MPF', list);
}
