// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: Apache-2.0

//! Bytes as text in JSON: `#[serde(with = "base64")]`.

use serde::{Deserialize, Deserializer, Serializer, de::Error};

const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn encode(bytes: &[u8]) -> String {
    let four = |three: &[u8]| {
        let byte = |index| usize::from(three.get(index).copied().unwrap_or(0));
        let bits = byte(0) << 16 | byte(1) << 8 | byte(2);
        let letter = |index| char::from(LETTERS[bits >> (18 - 6 * index) & 63]);
        let filled = three.len() + 1;
        return [0, 1, 2, 3].map(|index| if index < filled { letter(index) } else { '=' });
    };
    return bytes.chunks(3).flat_map(four).collect();
}

/// None unless the text is exactly what `encode` writes.
fn decode(text: &str) -> Option<Vec<u8>> {
    let filled = text.trim_end_matches('=').as_bytes();
    let mut bytes = Vec::with_capacity(text.len() / 4 * 3);
    for four in filled.chunks(4) {
        let mut bits = 0;
        for index in 0..4 {
            bits = bits << 6 | four.get(index).map_or(Some(0), |letter| value(*letter))?;
        }
        let [_, three @ ..] = bits.to_be_bytes();
        bytes.extend_from_slice(&three[..four.len() - 1]);
    }
    return (encode(&bytes) == text).then_some(bytes);
}

fn value(letter: u8) -> Option<u32> {
    return Some(u32::from(match letter {
        b'A'..=b'Z' => letter - b'A',
        b'a'..=b'z' => letter - b'a' + 26,
        b'0'..=b'9' => letter - b'0' + 52,
        b'+' => 62,
        b'/' => 63,
        _ => return None,
    }));
}

pub(crate) fn serialize<S: Serializer>(bytes: &[u8], serializer: S) -> Result<S::Ok, S::Error> {
    return serializer.serialize_str(&encode(bytes));
}

pub(crate) fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Vec<u8>, D::Error> {
    let text = String::deserialize(deserializer)?;
    return decode(&text).ok_or_else(|| D::Error::custom("not base64"));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bytes_come_back_and_only_one_text_stands_for_them() {
        for (bytes, text) in [
            (&b""[..], ""),
            (b"f", "Zg=="),
            (b"fo", "Zm8="),
            (b"foo", "Zm9v"),
            (&[0xfb, 0xff, 0xfe, 0x00], "+//+AA=="),
        ] {
            assert_eq!(encode(bytes), text);
            assert_eq!(decode(text).as_deref(), Some(bytes), "{text}");
        }
        for text in [
            "Zg", "Zg=", "Zh==", "Z", "Zg==Zg==", "Zm9v=", "Zm 9v", "Zm-v", "=", "\u{e9}",
        ] {
            assert_eq!(decode(text), None, "{text}");
        }
    }
}
