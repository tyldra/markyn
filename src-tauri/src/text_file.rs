//! Reading and writing text without changing a byte the user did not change.

use std::fmt;

/// How a file stores its text, kept so saving writes it the same way.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Encoding {
    Utf8 { bom: bool },
    Utf16 { little_endian: bool },
}

#[derive(Debug, PartialEq, Eq)]
pub struct NotText;

impl fmt::Display for NotText {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("it is not UTF-8 or UTF-16 text, so saving it could damage it")
    }
}

impl std::error::Error for NotText {}

const UTF8_BOM: &[u8] = b"\xEF\xBB\xBF";

pub fn decode(bytes: &[u8]) -> Result<(String, Encoding), NotText> {
    if let Some(rest) = bytes.strip_prefix(b"\xFF\xFE") {
        return utf16(rest, true);
    }
    if let Some(rest) = bytes.strip_prefix(b"\xFE\xFF") {
        return utf16(rest, false);
    }
    let (rest, bom) = match bytes.strip_prefix(UTF8_BOM) {
        Some(rest) => (rest, true),
        None => (bytes, false),
    };
    let text = str::from_utf8(rest).map_err(|_| NotText)?;
    Ok((text.to_owned(), Encoding::Utf8 { bom }))
}

fn utf16(bytes: &[u8], little_endian: bool) -> Result<(String, Encoding), NotText> {
    let (pairs, []) = bytes.as_chunks::<2>() else {
        return Err(NotText);
    };
    let units = pairs.iter().map(|pair| {
        if little_endian {
            u16::from_le_bytes(*pair)
        } else {
            u16::from_be_bytes(*pair)
        }
    });
    let text = char::decode_utf16(units)
        .collect::<Result<String, _>>()
        .map_err(|_| NotText)?;
    Ok((text, Encoding::Utf16 { little_endian }))
}

pub fn encode(text: &str, encoding: Encoding) -> Vec<u8> {
    match encoding {
        Encoding::Utf8 { bom: false } => text.as_bytes().to_vec(),
        Encoding::Utf8 { bom: true } => [UTF8_BOM, text.as_bytes()].concat(),
        Encoding::Utf16 { little_endian } => std::iter::once(0xFEFF)
            .chain(text.encode_utf16())
            .flat_map(|unit| {
                if little_endian {
                    unit.to_le_bytes()
                } else {
                    unit.to_be_bytes()
                }
            })
            .collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_encoding_comes_back_byte_for_byte() {
        let text = "# Título\r\n\nmixed\rendings 🖋\n\n";
        for encoding in [
            Encoding::Utf8 { bom: false },
            Encoding::Utf8 { bom: true },
            Encoding::Utf16 {
                little_endian: true,
            },
            Encoding::Utf16 {
                little_endian: false,
            },
        ] {
            let bytes = encode(text, encoding);
            assert_eq!(decode(&bytes), Ok((text.to_owned(), encoding)));
        }
    }

    #[test]
    fn a_file_that_is_not_text_is_refused() {
        assert_eq!(decode(b"caf\xE9"), Err(NotText));
        assert_eq!(decode(b"\xFF\xFEa"), Err(NotText));
    }
}
