use super::*;

/// RFC 6238 appendix B, SHA-1 key "12345678901234567890", last six digits.
const RFC_SECRET: &str = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

#[test]
fn codes_match_the_rfc_6238_test_vectors() {
    for (seconds, code) in [
        (59, "287082"),
        (1_111_111_109, "081804"),
        (1_234_567_890, "005924"),
        (2_000_000_000, "279037"),
    ] {
        assert_eq!(
            code_at(RFC_SECRET, seconds / PERIOD).as_deref(),
            Some(code),
            "{seconds}"
        );
    }
}

#[test]
fn a_code_matches_one_step_either_side_and_never_twice() {
    let now = 1_234_567_890 / PERIOD;
    let code = code_at(RFC_SECRET, now).unwrap();
    assert_eq!(matching_step(RFC_SECRET, &code, now, None), Some(now));
    assert_eq!(matching_step(RFC_SECRET, &code, now + 1, None), Some(now));
    assert_eq!(matching_step(RFC_SECRET, &code, now - 1, None), Some(now));
    assert_eq!(matching_step(RFC_SECRET, &code, now + 2, None), None);
    // Replay: the step already used is refused.
    assert_eq!(matching_step(RFC_SECRET, &code, now, Some(now)), None);
    assert_eq!(
        matching_step(RFC_SECRET, &format!("{} {}", &code[..3], &code[3..]), now, None),
        Some(now)
    );
    for bad in ["", "12345", "1234567", "abcdef", "00000a"] {
        assert_eq!(matching_step(RFC_SECRET, bad, now, None), None, "{bad:?}");
    }
}

#[test]
fn recovery_codes_are_ten_letters_of_the_alphabet_with_a_dash() {
    for _ in 0..50 {
        let code = recovery_code().unwrap();
        assert_eq!(code.len(), 11);
        assert_eq!(&code[5..6], "-");
        assert!(
            code.bytes()
                .filter(|b| *b != b'-')
                .all(|b| RECOVERY_ALPHABET.contains(&b)),
            "{code}"
        );
        assert!(is_recovery_code(&code));
        assert_eq!(normalize_recovery_code(&code.to_lowercase().replace('-', " ")), code);
    }
    assert!(!is_recovery_code("123456"));
}

#[test]
fn secrets_are_160_random_bits_in_base32() {
    let a = new_secret().unwrap();
    assert_eq!(a.len(), 32);
    assert_eq!(BASE32_NOPAD.decode(a.as_bytes()).unwrap().len(), 20);
    assert_ne!(a, new_secret().unwrap());
    assert_eq!(grouped("ABCDEFGHIJ"), "ABCD EFGH IJ");
}

#[test]
fn the_otpauth_uri_escapes_issuer_and_account_and_the_qr_is_an_svg_data_url() {
    let uri = otpauth_uri("Tiệm bánh Lá", "minh.anh@example.com", RFC_SECRET);
    assert!(
        uri.starts_with("otpauth://totp/Ti%E1%BB%87m%20b%C3%A1nh%20L%C3%A1:minh.anh@example.com?secret="),
        "{uri}"
    );
    assert!(uri.contains("&issuer=Ti%E1%BB%87m%20b%C3%A1nh%20L%C3%A1&"));
    let url = qr_svg_data_url(&uri).unwrap();
    let svg = data_encoding::BASE64
        .decode(url.strip_prefix("data:image/svg+xml;base64,").unwrap().as_bytes())
        .unwrap();
    let svg = String::from_utf8(svg).unwrap();
    assert!(
        svg.starts_with("<svg xmlns=\"http://www.w3.org/2000/svg\"") && svg.contains("<path d=\"M"),
        "{svg}"
    );
}
