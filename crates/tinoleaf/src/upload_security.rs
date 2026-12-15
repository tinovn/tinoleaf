//! What a file must be to be kept and how it is sent back: the type read from its first bytes (never its
//! name or the browser's word), a fixed table from type to extension, a hard refusal of anything a browser
//! could run, and for images a readable size within bounds.

/// The four raster image types an `.image()` field keeps and the only types shown inline.
pub(crate) const RASTER_IMAGES: [&str; 4] = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/// Default and highest `max_kb`.
pub(crate) const DEFAULT_MAX_KB: u32 = 5_120;
pub(crate) const MAX_KB: u32 = 20_480;

/// Widest and tallest image kept, against decompression bombs.
pub(crate) const MAX_IMAGE_SIDE: u32 = 8_192;

/// Types Tinoleaf can recognise from their first bytes, with the extension a kept file gets.
const KNOWN: [(&str, &str); 9] = [
    ("image/jpeg", "jpg"),
    ("image/png", "png"),
    ("image/webp", "webp"),
    ("image/gif", "gif"),
    ("application/pdf", "pdf"),
    ("application/zip", "zip"),
    (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "docx",
    ),
    (
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "xlsx",
    ),
    (
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "pptx",
    ),
];

/// Types a browser could run or render as a page: never accepted, whatever the app declares.
const REFUSED: [&str; 10] = [
    "image/svg+xml",
    "text/html",
    "application/xhtml+xml",
    "text/javascript",
    "application/javascript",
    "text/xml",
    "application/xml",
    "application/x-httpd-php",
    "application/x-sh",
    "application/x-msdownload",
];

/// The extension a kept file of `mime` gets; `None` for a type Tinoleaf does not keep.
pub(crate) fn extension(mime: &str) -> Option<&'static str> {
    KNOWN.iter().find(|(known, _)| *known == mime).map(|(_, ext)| *ext)
}

/// The type of a kept file, from the extension Tinoleaf gave it.
pub(crate) fn mime_of(path: &str) -> Option<&'static str> {
    let ext = path.rsplit_once('.')?.1;
    KNOWN.iter().find(|(_, known)| *known == ext).map(|(mime, _)| *mime)
}

/// Why `accepted_types` cannot hold `mime`, for the boot check; `None` when it can.
pub(crate) fn refused_type(mime: &str) -> Option<String> {
    if REFUSED.contains(&mime) {
        return Some(format!("`{mime}` can run script in the browser and is never accepted"));
    }
    if extension(mime).is_none() {
        let known: Vec<&str> = KNOWN.iter().map(|(known, _)| *known).collect();
        return Some(format!(
            "`{mime}` cannot be recognised from a file's first bytes; use one of {}",
            known.join(", ")
        ));
    }
    None
}

/// A disk folder: lowercase letters, digits, `-`, `_`, separated by single `/`, no `..`, no leading or
/// trailing `/`.
pub(crate) fn valid_directory(directory: &str) -> bool {
    !directory.is_empty()
        && directory.split('/').all(|part| {
            !part.is_empty()
                && part != "."
                && part != ".."
                && part
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
        })
}

/// Width and height read from the header of a PNG, GIF, JPEG or WebP image; `None` when the header is not
/// one of those or is broken.
pub(crate) fn image_size(mime: &str, bytes: &[u8]) -> Option<(u32, u32)> {
    let be16 = |at: usize| Some(u32::from(u16::from_be_bytes(bytes.get(at..at + 2)?.try_into().ok()?)));
    let le16 = |at: usize| Some(u32::from(u16::from_le_bytes(bytes.get(at..at + 2)?.try_into().ok()?)));
    let be32 = |at: usize| Some(u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?));
    let le24 = |at: usize| {
        let b = bytes.get(at..at + 3)?;
        Some(u32::from(b[0]) | u32::from(b[1]) << 8 | u32::from(b[2]) << 16)
    };
    let size = match mime {
        "image/png" if bytes.get(12..16) == Some(b"IHDR") => (be32(16)?, be32(20)?),
        "image/gif" => (le16(6)?, le16(8)?),
        "image/webp" if bytes.get(0..4) == Some(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") => {
            match bytes.get(12..16)? {
                b"VP8 " if bytes.get(23..26) == Some(&[0x9d, 0x01, 0x2a]) => (le16(26)? & 0x3fff, le16(28)? & 0x3fff),
                b"VP8L" if bytes.get(20) == Some(&0x2f) => {
                    let bits = u32::from_le_bytes(bytes.get(21..25)?.try_into().ok()?);
                    ((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1)
                }
                b"VP8X" => (le24(24)? + 1, le24(27)? + 1),
                _ => return None,
            }
        }
        "image/jpeg" => jpeg_size(bytes, be16)?,
        _ => return None,
    };
    (size.0 > 0 && size.1 > 0).then_some(size)
}

/// The size in the first start-of-frame segment of a JPEG.
fn jpeg_size(bytes: &[u8], be16: impl Fn(usize) -> Option<u32>) -> Option<(u32, u32)> {
    if bytes.get(0..2) != Some(&[0xff, 0xd8]) {
        return None;
    }
    let mut at = 2;
    loop {
        // Fill bytes before a marker.
        while bytes.get(at) == Some(&0xff) && bytes.get(at + 1) == Some(&0xff) {
            at += 1;
        }
        if bytes.get(at) != Some(&0xff) {
            return None;
        }
        let marker = *bytes.get(at + 1)?;
        let length = usize::try_from(be16(at + 2)?).ok()?;
        // SOF0..SOF15 except DHT (c4), JPG (c8) and DAC (cc).
        if (0xc0..=0xcf).contains(&marker) && ![0xc4, 0xc8, 0xcc].contains(&marker) {
            return Some((be16(at + 7)?, be16(at + 5)?));
        }
        if length < 2 {
            return None;
        }
        at += 2 + length;
    }
}

/// Raster images are shown in the page; every other type is only downloaded.
pub(crate) fn shown_inline(mime: &str) -> bool {
    RASTER_IMAGES.contains(&mime)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_types_read_from_bytes_and_never_scripts_are_accepted() {
        assert_eq!(refused_type("image/png"), None);
        assert_eq!(refused_type("application/pdf"), None);
        assert!(refused_type("image/svg+xml").unwrap().contains("never accepted"));
        assert!(refused_type("text/html").unwrap().contains("never accepted"));
        assert!(refused_type("text/csv").unwrap().contains("cannot be recognised"));
        assert_eq!(mime_of("products/ab12.webp"), Some("image/webp"));
        assert_eq!(mime_of("products/ab12.svg"), None);
        assert!(shown_inline("image/gif") && !shown_inline("application/pdf"));
    }

    #[test]
    fn directories_stay_inside_the_disk() {
        for ok in ["products", "shop/products-2026", "a_b/c"] {
            assert!(valid_directory(ok), "{ok}");
        }
        for bad in [
            "",
            "/products",
            "products/",
            "../etc",
            "a/../b",
            "a//b",
            "Products",
            "a b",
            "a\\b",
        ] {
            assert!(!valid_directory(bad), "{bad}");
        }
    }

    #[test]
    fn image_sizes_come_from_headers() {
        let mut png = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec();
        png.extend_from_slice(&640u32.to_be_bytes());
        png.extend_from_slice(&480u32.to_be_bytes());
        assert_eq!(image_size("image/png", &png), Some((640, 480)));
        let gif = b"GIF89a\x20\x03\x58\x02";
        assert_eq!(image_size("image/gif", gif), Some((800, 600)));
        let jpeg = [
            0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80,
        ];
        assert_eq!(image_size("image/jpeg", &jpeg), Some((640, 480)));
        let mut vp8x = b"RIFF\0\0\0\0WEBPVP8X\x0a\0\0\0\0\0\0\0".to_vec();
        vp8x.extend_from_slice(&[0x7f, 0x02, 0x00, 0xdf, 0x01, 0x00]);
        assert_eq!(image_size("image/webp", &vp8x), Some((640, 480)));
        assert_eq!(image_size("image/png", b"\x89PNG\r\n\x1a\n"), None);
        assert_eq!(image_size("image/jpeg", &[0xff, 0xd8, 0xff, 0xd9]), None);
    }
}
