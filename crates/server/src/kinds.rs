// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! What a file is, by its bytes and never by what somebody says. Browsers draw every picture that
//! this names, so a picture is only what has been understood: a small file can unpack to gigabytes.

use qualm_wire::{FileKind, MOVING_PICTURE_MAX_PIXELS, PICTURE_MAX_PIXELS};
use tokio::io::{AsyncBufRead, AsyncReadExt, copy_buf, sink};

use crate::store::MIB;

/// Whatever says how large a picture is and whether it moves has to stand in so much of the file.
/// Only a GIF says it frame by frame, to its end.
const HEAD_MAX: u64 = MIB;

/// Everything but `Markdown`, which only the name of a file says.
pub async fn kind_of(file: impl AsyncBufRead + Unpin) -> FileKind {
    let Some(kind) = picture(file).await else {
        return FileKind::Other;
    };
    if let FileKind::Picture {
        width,
        height,
        moves,
    } = kind
    {
        let most = if moves {
            MOVING_PICTURE_MAX_PIXELS
        } else {
            PICTURE_MAX_PIXELS
        };
        return match u64::from(width) * u64::from(height) {
            0 => FileKind::Other,
            pixels if pixels > most => FileKind::TooLarge,
            _ => kind,
        };
    }
    return kind;
}

/// What a browser has to be told about a picture, by its first byte.
pub fn picture_type(first: u8) -> &'static str {
    return match first {
        0x89 => "image/png",
        0xff => "image/jpeg",
        b'G' => "image/gif",
        _ => "image/webp",
    };
}

/// None for anything else, and for one that ends too early.
async fn picture(mut file: impl AsyncBufRead + Unpin) -> Option<FileKind> {
    match &bytes(&mut file).await? {
        b"GI" => return gif(&mut file).await,
        b"\x89P" => return png(&mut file.take(HEAD_MAX)).await,
        b"\xff\xd8" => return jpeg(&mut file.take(HEAD_MAX)).await,
        b"RI" => return webp(&mut file.take(HEAD_MAX)).await,
        _ => return None,
    }
}

async fn png(file: &mut (impl AsyncBufRead + Unpin)) -> Option<FileKind> {
    if &bytes(file).await? != b"NG\r\n\x1a\n\0\0\0\x0dIHDR" {
        return None;
    }
    let width = u32::from_be_bytes(bytes(file).await?);
    let height = u32::from_be_bytes(bytes(file).await?);
    // The other 5 bytes of this chunk, and its checksum.
    skip(file, 9).await?;
    let mut moves = false;
    loop {
        let length = u32::from_be_bytes(bytes(file).await?);
        match &bytes(file).await? {
            b"IDAT" => {
                return Some(FileKind::Picture {
                    width,
                    height,
                    moves,
                });
            }
            b"acTL" => moves = true,
            // A second size.
            b"IHDR" => return None,
            _ => {}
        }
        skip(file, u64::from(length) + 4).await?;
    }
}

async fn jpeg(file: &mut (impl AsyncBufRead + Unpin)) -> Option<FileKind> {
    let mut size = None;
    let mut on_its_side = false;
    loop {
        let [0xff, mut marker] = bytes(file).await? else {
            return None;
        };
        while marker == 0xff {
            [marker] = bytes(file).await?;
        }
        // Those without a length have no place before the picture.
        if matches!(marker, 0x00..=0x01 | 0xd0..=0xd9) {
            return None;
        }
        let length = u16::from_be_bytes(bytes(file).await?).checked_sub(2)?;
        let mut segment = vec![0; length.into()];
        file.read_exact(&mut segment).await.ok()?;
        match marker {
            0xda => {
                let (width, height) = size?;
                let (width, height) = match on_its_side {
                    true => (height, width),
                    false => (width, height),
                };
                return Some(FileKind::Picture {
                    width,
                    height,
                    moves: false,
                });
            }
            0xc4 | 0xc8 | 0xcc => {}
            0xc0..=0xcf => {
                let [_, h, i, w, j, ..] = segment[..] else {
                    return None;
                };
                let [width, height] = [[w, j], [h, i]].map(|side| u16::from_be_bytes(side).into());
                if size.replace((width, height)).is_some() {
                    return None;
                }
            }
            0xe1 => on_its_side |= turned(&segment).unwrap_or(false),
            _ => {}
        }
    }
}

/// Whether the camera says that width and height have to change places. None if it says nothing.
fn turned(segment: &[u8]) -> Option<bool> {
    let exif = segment.strip_prefix(b"Exif\0\0")?;
    let little = exif.starts_with(b"II");
    let two = |at: usize| {
        let bytes = [*exif.get(at)?, *exif.get(at + 1)?];
        return Some(match little {
            true => u16::from_le_bytes(bytes),
            false => u16::from_be_bytes(bytes),
        });
    };
    let [first, second] = [two(4)?, two(6)?].map(usize::from);
    let entries = match little {
        true => first | second << 16,
        false => first << 16 | second,
    };
    let orientation = (0..two(entries)?.into())
        .map(|entry: usize| entries + 2 + entry * 12)
        .find(|entry| two(*entry) == Some(0x0112))?;
    return Some((5..=8).contains(&two(orientation + 8)?));
}

async fn gif(file: &mut (impl AsyncBufRead + Unpin)) -> Option<FileKind> {
    if !matches!(&bytes(file).await?, b"F87a" | b"F89a") {
        return None;
    }
    let [width, height] = [bytes(file).await?, bytes(file).await?].map(u16::from_le_bytes);
    let [colors, _, _] = bytes(file).await?;
    skip_colors(file, colors).await?;
    loop {
        match bytes(file).await? {
            [b';'] => {
                return Some(FileKind::Picture {
                    width: width.into(),
                    height: height.into(),
                    moves: true,
                });
            }
            [b'!'] => skip(file, 1).await?,
            [b','] => {
                let [left, top, wide, high] = [
                    bytes(file).await?,
                    bytes(file).await?,
                    bytes(file).await?,
                    bytes(file).await?,
                ]
                .map(u16::from_le_bytes);
                // Some browsers make the whole picture as large as such a frame.
                if left.checked_add(wide)? > width || top.checked_add(high)? > height {
                    return None;
                }
                let [colors] = bytes(file).await?;
                skip_colors(file, colors).await?;
                skip(file, 1).await?;
            }
            _ => return None,
        }
        loop {
            match bytes(file).await? {
                [0] => break,
                [length] => skip(file, length.into()).await?,
            }
        }
    }
}

/// A table of colors, if the byte before it says that there is one.
async fn skip_colors(file: &mut (impl AsyncBufRead + Unpin), colors: u8) -> Option<()> {
    if colors & 0x80 != 0 {
        skip(file, 3 << ((colors & 7) + 1)).await?;
    }
    return Some(());
}

async fn webp(file: &mut (impl AsyncBufRead + Unpin)) -> Option<FileKind> {
    let [b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P'] = bytes(file).await? else {
        return None;
    };
    // What the header says. It can stand before a picture of another size.
    let mut canvas = None;
    loop {
        let name = bytes(file).await?;
        let length = u32::from_le_bytes(bytes(file).await?);
        // With the byte that makes it even.
        let length = u64::from(length) + u64::from(length % 2);
        let size = match &name {
            b"VP8X" => {
                let [flags, _, _, _, w, i, j, h, k, l] = bytes(file).await?;
                let sides = [[w, i, j, 0], [h, k, l, 0]].map(|side| u32::from_le_bytes(side) + 1);
                if flags & 2 != 0 {
                    let [width, height] = sides;
                    return Some(FileKind::Picture {
                        width,
                        height,
                        moves: true,
                    });
                }
                canvas = Some(sides);
                skip(file, length.checked_sub(10)?).await?;
                continue;
            }
            b"VP8 " => {
                let [_, _, _, 0x9d, 0x01, 0x2a, w, i, h, j] = bytes(file).await? else {
                    return None;
                };
                [[w, i], [h, j]].map(|side| u32::from(u16::from_le_bytes(side) & 0x3fff))
            }
            b"VP8L" => {
                let [0x2f, sides @ ..] = bytes::<5>(file).await? else {
                    return None;
                };
                let sides = u32::from_le_bytes(sides);
                [sides, sides >> 14].map(|side| (side & 0x3fff) + 1)
            }
            _ => {
                skip(file, length).await?;
                continue;
            }
        };
        if canvas.is_some_and(|canvas| canvas != size) {
            return None;
        }
        let [width, height] = size;
        return Some(FileKind::Picture {
            width,
            height,
            moves: false,
        });
    }
}

async fn bytes<const N: usize>(file: &mut (impl AsyncBufRead + Unpin)) -> Option<[u8; N]> {
    let mut bytes = [0; N];
    file.read_exact(&mut bytes).await.ok()?;
    return Some(bytes);
}

/// Also past the end. What is read next says so.
async fn skip(file: &mut (impl AsyncBufRead + Unpin), count: u64) -> Option<()> {
    copy_buf(&mut file.take(count), &mut sink()).await.ok()?;
    return Some(());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn still(width: u32, height: u32) -> FileKind {
        return FileKind::Picture {
            width,
            height,
            moves: false,
        };
    }

    fn moving(width: u32, height: u32) -> FileKind {
        return FileKind::Picture {
            width,
            height,
            moves: true,
        };
    }

    fn png(width: u32, height: u32, chunks: &[(&[u8; 4], usize)]) -> Vec<u8> {
        let mut file = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
        file.extend([width, height].map(u32::to_be_bytes).as_flattened());
        file.extend([0; 9]);
        for (name, length) in chunks {
            file.extend(u32::try_from(*length).unwrap().to_be_bytes());
            file.extend(*name);
            file.extend(vec![0; length + 4]);
        }
        file.extend(b"\0\0\0\0IDAT");
        return file;
    }

    fn jpeg(width: u16, height: u16, before: &[u8]) -> Vec<u8> {
        let mut file = b"\xff\xd8".to_vec();
        file.extend(before);
        // A table, and a byte too many before the marker of the frame.
        file.extend(b"\xff\xc4\0\x02\xff\xff\xc2\0\x08\x08");
        file.extend([height, width].map(u16::to_be_bytes).as_flattened());
        file.extend(b"\x03\xff\xda\0\x02");
        return file;
    }

    /// As phones write it: which side is up stands behind another entry.
    fn exif(orientation: u8, little: bool) -> Vec<u8> {
        let mut segment = b"\xff\xe1\0\x28Exif\0\0".to_vec();
        segment.extend(match little {
            true => *b"II*\0\x08\0\0\0\x02\0",
            false => *b"MM\0*\0\0\0\x08\0\x02",
        });
        segment.extend([0; 12]);
        segment.extend(match little {
            true => [0x12, 1, 3, 0, 1, 0, 0, 0, orientation, 0],
            false => [1, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation],
        });
        return segment;
    }

    /// One frame of 10 by 10 for each place.
    fn gif(width: u16, height: u16, frames: &[(u16, u16)]) -> Vec<u8> {
        let mut file = b"GIF89a".to_vec();
        file.extend([width, height].map(u16::to_le_bytes).as_flattened());
        file.extend(b"\x80\0\0------");
        for (left, top) in frames {
            file.extend(b"!\xf9\x04----\0,");
            file.extend([*left, *top, 10, 10].map(u16::to_le_bytes).as_flattened());
            file.extend(b"\x81------------\x02\x03;;;\0");
        }
        file.push(b';');
        return file;
    }

    fn webp(chunks: &[(&[u8; 4], &[u8])]) -> Vec<u8> {
        let mut file = b"RIFF----WEBP".to_vec();
        for (name, content) in chunks {
            file.extend(*name);
            file.extend(u32::try_from(content.len()).unwrap().to_le_bytes());
            file.extend(*content);
            file.extend(vec![0; content.len() % 2]);
        }
        return file;
    }

    #[tokio::test]
    async fn a_picture_is_only_what_is_understood() {
        let moves = (b"acTL", 8);
        let picture = b"\0\0\0\x9d\x01\x2a\x90\x41\x2c\x01";
        let lossless = b"\x2f\x8f\xc1\x4a\0";
        let canvas = |flags| [flags, 0, 0, 0, 0x8f, 1, 0, 0x2b, 1, 0];
        let photo = |orientation, little| jpeg(400, 300, &exif(orientation, little));
        for (what, file, expected) in [
            ("a PNG", png(400, 300, &[]), still(400, 300)),
            (
                "one that moves",
                png(2_500, 1_000, &[moves]),
                moving(2_500, 1_000),
            ),
            ("the largest", png(10_000, 5_000, &[]), still(10_000, 5_000)),
            ("too large", png(10_000, 5_001, &[]), FileKind::TooLarge),
            (
                "large for one that moves",
                png(2_500, 1_001, &[moves]),
                FileKind::TooLarge,
            ),
            ("no width", png(0, 300, &[]), FileKind::Other),
            (
                "a second size",
                png(400, 300, &[(b"IHDR", 13)]),
                FileKind::Other,
            ),
            (
                "a long head",
                png(400, 300, &[(b"tEXt", 1 << 21), moves]),
                FileKind::Other,
            ),
            ("a JPEG", jpeg(400, 300, b""), still(400, 300)),
            ("a photo on its side", photo(6, true), still(300, 400)),
            ("the same, big end first", photo(8, false), still(300, 400)),
            ("one upside down", photo(3, true), still(400, 300)),
            (
                "two sizes",
                jpeg(400, 300, b"\xff\xc0\0\x08\x08\0\x01\0\x01\x03"),
                FileKind::Other,
            ),
            (
                "a GIF",
                gif(400, 300, &[(0, 0), (390, 290)]),
                moving(400, 300),
            ),
            (
                "a frame too far right",
                gif(400, 300, &[(0, 0), (391, 0)]),
                FileKind::Other,
            ),
            (
                "one too far down",
                gif(400, 300, &[(0, 291)]),
                FileKind::Other,
            ),
            ("a WebP", webp(&[(b"VP8 ", picture)]), still(400, 300)),
            (
                "a lossless one",
                webp(&[(b"VP8L", lossless)]),
                still(400, 300),
            ),
            (
                "one with a header",
                webp(&[
                    (b"VP8X", &canvas(0x10)),
                    (b"ICCP", b"odd"),
                    (b"VP8 ", picture),
                ]),
                still(400, 300),
            ),
            (
                "one larger than its header",
                webp(&[(b"VP8X", &[0; 10]), (b"VP8 ", picture)]),
                FileKind::Other,
            ),
            (
                "one that moves",
                webp(&[(b"VP8X", &canvas(2))]),
                moving(400, 300),
            ),
            (
                "an SVG",
                b"<svg xmlns=\"http://www.w3.org/2000/svg\"/>".to_vec(),
                FileKind::Other,
            ),
            ("nothing", Vec::new(), FileKind::Other),
        ] {
            assert_eq!(kind_of(&file[..]).await, expected, "{what}");
            // Each ends with the last byte that has to be there, or with one that makes it even.
            let short = &file[..file.len().saturating_sub(2)];
            assert_eq!(kind_of(short).await, FileKind::Other, "{what}, cut off");
        }
    }
}
