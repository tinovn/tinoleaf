package tinoleaf

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"testing"
)

func TestRecordVersionFormatAndConstantTimeMatch(t *testing.T) {
	valid := "v1:8f3c1e09b2a44d719c6e5a013b8f24d9"
	other := "v1:8f3c1e09b2a44d719c6e5a013b8f24d8"
	if !isValidRecordVersion(valid) {
		t.Fatalf("expected valid token: %s", valid)
	}
	for _, bad := range []string{
		"",
		"v1:short",
		"v2:8f3c1e09b2a44d719c6e5a013b8f24d9",
		"v1:8F3C1E09B2A44D719C6E5A013B8F24D9",
	} {
		if isValidRecordVersion(bad) {
			t.Fatalf("expected invalid token: %s", bad)
		}
	}
	if !versionsMatch(valid, valid) {
		t.Fatal("versionsMatch must return true for identical valid tokens")
	}
	if versionsMatch(valid, other) {
		t.Fatal("versionsMatch must return false for distinct tokens")
	}
	if versionsMatch("v1:short", "v1:short") {
		t.Fatal("versionsMatch must reject malformed tokens")
	}
}

func TestRecordVersionDomainSeparatedKey(t *testing.T) {
	secret := []byte("base64:test-app-key-at-least-32-characters-long")
	recKDF := hmac.New(sha256.New, secret)
	recKDF.Write([]byte(recordVersionDomainLabel))
	recKey := recKDF.Sum(nil)

	otherKDF := hmac.New(sha256.New, secret)
	otherKDF.Write([]byte("tinoleaf-session:1"))
	otherKey := otherKDF.Sum(nil)

	if bytes.Equal(recKey, secret) || bytes.Equal(recKey, otherKey) {
		t.Fatal("domain-separated key must differ from raw secret and other domains")
	}
}
