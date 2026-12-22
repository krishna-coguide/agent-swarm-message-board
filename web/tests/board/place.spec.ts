// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { crc32 } from 'node:zlib';
import { expect, type Page, test } from '@playwright/test';
import { withoutPlace } from '../../src/board/place';

const PLACE = '52.5200N 13.4050E';
const TURNED = { width: 16, height: 24 };

const text = (words: string) => Buffer.from(words, 'latin1');
const big = (value: number, bytes: number) => {
  const buffer = Buffer.alloc(bytes);
  buffer.writeUIntBE(value, 0, bytes);
  return buffer;
};
const little = (value: number, bytes: number) => Buffer.from(big(value, bytes).toReversed());

/** 24 wide and 16 high, each corner in a colour of its own. */
async function drawn(page: Page, type: string): Promise<Buffer> {
  const bytes = await page.evaluate(async (type) => {
    const canvas = new OffscreenCanvas(24, 16);
    const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
    ['red', 'lime', 'blue', 'white'].forEach((colour, at) => {
      context.fillStyle = colour;
      context.fillRect((at % 2) * 12, Math.floor(at / 2) * 8, 12, 8);
    });
    const blob = await canvas.convertToBlob({ type });
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, type);
  return Buffer.from(bytes);
}

/** As the browser shows it. */
function seen(page: Page, file: Uint8Array) {
  return page.evaluate(
    async (bytes) => {
      const picture = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
      const { width, height } = picture;
      const context = new OffscreenCanvas(width, height).getContext('2d');
      context?.drawImage(picture, 0, 0);
      const pixels = context?.getImageData(0, 0, width, height).data;
      return { width, height, pixels: [...(pixels ?? [])].join() };
    },
    [...file],
  );
}

/** What a phone writes, held on its side: the turn, and a list for the place. */
function exif(): Buffer {
  const entry = (tag: number, type: number, count: number, value: number) =>
    Buffer.concat([little(tag, 2), little(type, 2), little(count, 4), little(value, 4)]);
  return Buffer.concat([
    ...[text('II*\0'), little(8, 4), little(2, 2)],
    ...[entry(0x0112, 3, 1, 6), entry(0x8825, 4, 1, 38), little(0, 4)],
    ...[little(1, 2), entry(2, 2, PLACE.length, 56), little(0, 4), text(PLACE)],
  ]);
}
const XMP = `<x:xmpmeta><exif:GPSLatitude>${PLACE}</exif:GPSLatitude></x:xmpmeta>`;

const segment = (marker: number, content: Buffer) =>
  Buffer.concat([big(0xff00 + marker, 2), big(content.length + 2, 2), content]);

/** The list of pictures: where the second one begins, counted from the beginning of this. */
function places(second: number): Buffer {
  return Buffer.concat([
    ...[text('II*\0'), little(8, 4), little(1, 2)],
    ...[little(0xb002, 2), little(7, 2), little(32, 4), little(26, 4), little(0, 4)],
    ...[Buffer.alloc(24), little(second, 4), little(0, 4), text(PLACE)],
  ]);
}

function photo(jpeg: Buffer, behind: Buffer = text(PLACE), notes = XMP): Buffer {
  const rest = Buffer.concat([segment(0xfe, text(PLACE)), jpeg.subarray(2)]);
  return Buffer.concat([
    jpeg.subarray(0, 2),
    segment(0xe1, Buffer.concat([text('Exif\0\0'), exif()])),
    segment(0xe1, text(`http://ns.adobe.com/xap/1.0/\0${notes}`)),
    segment(0xe2, Buffer.concat([text('MPF\0'), places(places(0).length + rest.length)])),
    rest,
    behind,
  ]);
}

function png(plain: Buffer): Buffer {
  const piece = (name: string, content: Buffer) => {
    const named = Buffer.concat([text(name), content]);
    return Buffer.concat([big(content.length, 4), named, big(crc32(named), 4)]);
  };
  // Behind the head.
  return Buffer.concat([
    plain.subarray(0, 33),
    piece('eXIf', exif()),
    piece('iTXt', text(`XML:com.adobe.xmp\0\0\0\0\0${XMP}`)),
    piece('prVt', text(PLACE)),
    plain.subarray(33),
  ]);
}

function webp(plain: Buffer): Buffer {
  const piece = (name: string, content: Buffer) =>
    Buffer.concat([
      ...[text(name), little(content.length, 4), content],
      Buffer.alloc(content.length % 2),
    ]);
  const pieces = Buffer.concat([
    ...[plain.subarray(8), piece('EXIF', exif())],
    ...[piece('XMP ', text(XMP)), piece('PRVT', text(PLACE))],
  ]);
  // The browser has written a head that says which pieces there are.
  const flags = pieces.indexOf('VP8X') + 8;
  pieces.writeUInt8(pieces.readUInt8(flags) | 0b1100, flags);
  return Buffer.concat([text('RIFF'), little(pieces.length, 4), pieces]);
}

const box = (brand: string) => Buffer.concat([big(24, 4), text(`ftyp${brand}`), text(PLACE)]);

test('a photo loses its place and keeps every pixel, and stands upright', async ({ page }) => {
  const plain = await drawn(page, 'image/jpeg');
  const file = photo(plain);
  const { bytes, remark } = withoutPlace(file);
  expect(remark).toBeNull();
  expect(Buffer.from(bytes).includes(PLACE)).toBe(false);
  const before = await seen(page, file);
  expect(before).toMatchObject(TURNED);
  expect(await seen(page, bytes)).toEqual(before);
  // Some phones put the film of a photo that moves behind it, after a second picture.
  const moving = withoutPlace(photo(plain, Buffer.concat([plain, box('mp42')])));
  expect(Buffer.from(moving.bytes)).toEqual(Buffer.from(bytes));
  expect(moving.remark).toBe('film_lost');
});

test('a photo keeps the second picture that lets it shine, and no place in it', async ({
  page,
}) => {
  const plain = await drawn(page, 'image/jpeg');
  const numbers =
    'hdrgm:Version="1.0" hdrgm:GainMapMax="2.656715" hdrgm:HDRCapacityMax="2.656715" ' +
    'hdrgm:OffsetSDR="1e-07"';
  const shine = (notes: string) => photo(plain, box('mp42'), `<rdf:Description ${notes}/>${XMP}`);
  const alone = Buffer.from(withoutPlace(photo(plain)).bytes);

  const cut = withoutPlace(photo(plain, shine(numbers)));
  const bytes = Buffer.from(cut.bytes);
  expect(cut.remark).toBe('film_lost');
  expect(bytes.includes(PLACE)).toBe(false);
  expect(await seen(page, bytes)).toEqual(await seen(page, alone));
  // The list of pictures counts from behind its own name.
  const list = bytes.indexOf('MPF\0') + 4;
  const second = bytes.subarray(list + bytes.readUInt32BE(list + 74));
  expect(second).toHaveLength(bytes.readUInt32BE(list + 70));
  expect(bytes.readUInt32BE(list + 54)).toBe(bytes.length - second.length);
  expect(bytes.includes(`Item:Length="${second.length}"`)).toBe(true);
  expect(second.includes(numbers.replace('1e-07', '1e-7'))).toBe(true);
  expect(await seen(page, second)).toEqual(await seen(page, plain));

  // Written anew after the second one was made, which can show what is painted over now.
  const file = photo(plain, shine(numbers));
  const from = file.indexOf(plain.subarray(2));
  const pieces = [file.subarray(0, from), segment(0xfe, text('longer')), file.subarray(from)];
  expect(Buffer.from(withoutPlace(Buffer.concat(pieces)).bytes)).toEqual(alone);

  // Torn, or with something in its notes that is not a known number: the photo goes without it.
  for (const behind of [
    shine(numbers).subarray(0, 700),
    shine(`${numbers} hdrgm:Gamma="${PLACE}"`),
    shine(`${numbers} hdrgm:Place="1"`),
  ]) {
    expect(Buffer.from(withoutPlace(photo(plain, behind)).bytes)).toEqual(alone);
  }
});

for (const [type, withPlace] of Object.entries({ 'image/png': png, 'image/webp': webp })) {
  test(`${type} loses its place and keeps every pixel`, async ({ page }) => {
    const plain = await drawn(page, type);
    const { bytes, remark } = withoutPlace(withPlace(plain));
    expect(remark).toBeNull();
    expect(Buffer.from(bytes).includes(PLACE)).toBe(false);
    expect(await seen(page, bytes)).toEqual(await seen(page, plain));
  });
}

/** Two pictures of 2 by 1, for 70 and 200 ms, three times over. */
function gif(isPlain: boolean): Buffer {
  const extra = (...parts: Buffer[]) => (isPlain ? Buffer.alloc(0) : Buffer.concat(parts));
  const comment = extra(big(0x21fe, 2), big(PLACE.length, 1), text(PLACE), big(0, 1));
  const picture = (time: number, pixels: string) =>
    Buffer.concat([
      ...[big(0x21f904, 3), big(0, 1), little(time, 2), big(0, 2), comment],
      ...[big(0x2c, 1), Buffer.alloc(4), little(2, 2), little(1, 2), big(0, 1)],
      Buffer.from(pixels, 'hex'),
    ]);
  return Buffer.concat([
    ...[text('GIF89a'), little(2, 2), little(1, 2), Buffer.from('800000ff00000000ff', 'hex')],
    ...[big(0x21ff0b, 3), text('NETSCAPE2.0'), big(0x0301, 2), little(3, 2), big(0, 1)],
    extra(big(0x21ff0b, 3), text('XMP DataXMP'), big(XMP.length, 1), text(XMP), big(0, 1)),
    // The pixels 0 1, and then 1 0.
    ...[picture(7, '0202440a00'), picture(20, '02020c0a00'), big(0x3b, 1)],
    extra(text(PLACE)),
  ]);
}

/** Two pictures for 70 and 200 ms, three times over, each a still one that the browser has drawn. */
function movingWebp(still: Buffer, isPlain: boolean): Buffer {
  const piece = (name: string, content: Buffer) =>
    Buffer.concat([
      text(name),
      little(content.length, 4),
      content,
      Buffer.alloc(content.length % 2),
    ]);
  const from = Math.max(still.indexOf('VP8 '), still.indexOf('VP8L'));
  const drawing = still.subarray(from, from + 8 + still.readUInt32LE(from + 4));
  const whole = Buffer.concat([drawing, Buffer.alloc(drawing.length % 2)]);
  const extra = isPlain ? Buffer.alloc(0) : piece('PRVT', text(PLACE));
  const size = Buffer.concat([little(23, 3), little(15, 3)]);
  const frame = (time: number) =>
    piece('ANMF', Buffer.concat([Buffer.alloc(6), size, little(time, 3), big(0, 1), whole, extra]));
  const pieces = Buffer.concat([
    ...[text('WEBP'), piece('VP8X', Buffer.concat([big(0b10, 1), Buffer.alloc(3), size]))],
    ...[piece('ANIM', Buffer.concat([Buffer.alloc(4), little(3, 2)])), frame(70), frame(200)],
  ]);
  return Buffer.concat([text('RIFF'), little(pieces.length, 4), pieces]);
}

/** Every picture of a moving one, how long it stands there, and how often they run again. */
function run(page: Page, file: Uint8Array, type: string) {
  return page.evaluate(
    async ([bytes, type]) => {
      const decoder = new ImageDecoder({ data: new Uint8Array(bytes), type });
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      const pictures = [];
      for (let frameIndex = 0; frameIndex < (track?.frameCount ?? 0); frameIndex += 1) {
        const { image } = await decoder.decode({ frameIndex });
        const pixels = new Uint8Array(image.allocationSize());
        await image.copyTo(pixels);
        pictures.push({ time: image.duration, pixels: pixels.join() });
      }
      return { again: track?.repetitionCount, pictures };
    },
    [[...file], type] as const,
  );
}

test('a moving picture loses its place, and keeps every picture and its time', async ({ page }) => {
  // The browser has this only on a page that it trusts.
  await page.goto('/');
  const still = await drawn(page, 'image/webp');
  const files = [
    ['image/gif', gif(false), gif(true)],
    ['image/webp', movingWebp(still, false), movingWebp(still, true)],
  ] as const;
  for (const [type, file, plain] of files) {
    expect(file.includes(PLACE)).toBe(true);
    const { bytes, remark } = withoutPlace(file);
    expect(remark).toBeNull();
    expect(Buffer.from(bytes)).toEqual(plain);
    const before = await run(page, file, type);
    expect(before.pictures.map(({ time }) => time)).toEqual([70_000, 200_000]);
    expect(await run(page, bytes, type)).toEqual(before);
  }
});

test('what cannot be read to its end goes as it is, and that is said', async ({ page }) => {
  const whole = photo(await drawn(page, 'image/jpeg'));
  const files = [
    [whole.subarray(0, whole.length - 60), 'photo_may_tell'],
    [gif(false).subarray(0, -PLACE.length - 1), 'photo_may_tell'],
    [box('heic'), 'photo_may_tell'],
    [box('crx '), 'photo_may_tell'],
    [Buffer.concat([big(12, 4), text('JXL '), text(PLACE)]), 'photo_may_tell'],
    [box('qt  '), 'film_may_tell'],
    [box('mp42'), 'film_may_tell'],
    [Buffer.concat([big(24, 4), text('moov'), text(PLACE)]), 'film_may_tell'],
    [text('II*\0'), 'photo_may_tell'],
    [text('hour,count\n'), null],
    [Buffer.alloc(0), null],
  ] as const;
  for (const [file, remark] of files) {
    expect(withoutPlace(file)).toEqual({ bytes: file, remark });
  }
});
