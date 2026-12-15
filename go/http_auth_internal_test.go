package tinoleaf

import "testing"

func TestSpellingsOfOneEmailGiveOneRateKey(t *testing.T) {
	for _, email := range []string{
		"admin@tino.vn",
		"ADMIN@TINO.VN",
		"ádmin@tino.vn",
		"ádmin@tino.vn",
		"ａｄｍｉｎ@tino.vn",
		"ẠDMIN@tino.vn",
	} {
		if got := loginRateKey(email); got != "admin@tino.vn" {
			t.Errorf("loginRateKey(%q) = %q", email, got)
		}
	}
	if got := loginRateKey("đạt@x.vn"); got != "dat@x.vn" {
		t.Errorf("đạt: %q", got)
	}
	if loginRateKey("admin2@tino.vn") == loginRateKey("admin@tino.vn") {
		t.Error("admin2 and admin share a key")
	}
}
