package tinoleaf

import (
	"encoding/base64"
	"strings"
	"testing"
)

// rfcSecret is the RFC 6238 appendix B SHA-1 key "12345678901234567890" in base32.
const rfcSecret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"

func TestCodesMatchTheRFC6238TestVectors(t *testing.T) {
	for seconds, code := range map[int64]string{59: "287082", 1111111109: "081804", 1234567890: "005924", 2000000000: "279037"} {
		if got := totpCodeAt(rfcSecret, seconds/totpPeriod); got != code {
			t.Errorf("at %d: got %s, want %s", seconds, got, code)
		}
	}
}

func TestACodeMatchesOneStepEitherSideAndNeverTwice(t *testing.T) {
	now := int64(1234567890 / totpPeriod)
	code := totpCodeAt(rfcSecret, now)
	for _, c := range []struct {
		code      string
		now, last int64
		want      int64
	}{
		{code, now, 0, now},
		{code, now + 1, 0, now},
		{code, now - 1, 0, now},
		{code, now + 2, 0, 0},
		{code, now, now, 0},
		{code[:3] + " " + code[3:], now, 0, now},
		{"12345", now, 0, 0},
		{"abcdef", now, 0, 0},
	} {
		if got := matchingStep(rfcSecret, c.code, c.now, c.last); got != c.want {
			t.Errorf("matchingStep(%q, now=%d, last=%d) = %d, want %d", c.code, c.now, c.last, got, c.want)
		}
	}
}

func TestRecoveryCodesAreTenLettersOfTheAlphabetWithADash(t *testing.T) {
	for range 50 {
		code, err := newRecoveryCode()
		if err != nil {
			t.Fatal(err)
		}
		if len(code) != 11 || code[5] != '-' || strings.Trim(strings.Replace(code, "-", "", 1), recoveryAlphabet) != "" {
			t.Fatalf("bad recovery code %q", code)
		}
		if !isRecoveryCode(code) || normalizeRecoveryCode(strings.ToLower(strings.Replace(code, "-", " ", 1))) != code {
			t.Fatalf("%q does not normalize back", code)
		}
	}
	if isRecoveryCode("123456") {
		t.Fatal("a 6-digit code is not a recovery code")
	}
}

func TestTheOtpauthURIEscapesAndTheQRIsAnSVGDataURL(t *testing.T) {
	secret, err := newTOTPSecret()
	if err != nil || len(secret) != 32 {
		t.Fatalf("secret %q, %v", secret, err)
	}
	if got := groupedSecret("ABCDEFGHIJ"); got != "ABCD EFGH IJ" {
		t.Fatalf("grouped %q", got)
	}
	uri := otpauthURI("Tiệm bánh Lá & Co", "minh.anh@example.com", rfcSecret)
	if !strings.HasPrefix(uri, "otpauth://totp/Ti%E1%BB%87m%20b%C3%A1nh%20L%C3%A1%20%26%20Co:minh.anh@example.com?secret=") {
		t.Fatalf("uri %s", uri)
	}
	dataURL, err := qrSVGDataURL(uri)
	if err != nil {
		t.Fatal(err)
	}
	svg, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(dataURL, "data:image/svg+xml;base64,"))
	if err != nil || !strings.HasPrefix(string(svg), `<svg xmlns="http://www.w3.org/2000/svg"`) || !strings.Contains(string(svg), `<path d="M`) {
		t.Fatalf("svg %s, %v", svg, err)
	}
}
