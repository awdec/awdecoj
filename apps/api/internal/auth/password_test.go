package auth

import (
	"errors"
	"strings"
	"testing"
)

// Low-cost parameters keep the suite fast; the encoding path is identical.
var testArgon2Params = argon2Params{memory: 8 * 1024, iterations: 1, parallelism: 1, saltLength: 16, keyLength: 32}

func TestHashPasswordProducesArgon2idEncoding(t *testing.T) {
	encoded, err := HashPassword("correct horse battery")
	if err != nil {
		t.Fatalf("HashPassword: %v", err)
	}
	if !strings.HasPrefix(encoded, "$argon2id$v=19$m=65536,t=3,p=2$") {
		t.Fatalf("encoded hash = %q, want argon2id with default params", encoded)
	}
	ok, err := VerifyPassword("correct horse battery", encoded)
	if err != nil || !ok {
		t.Fatalf("VerifyPassword(correct) = %v, %v; want true, nil", ok, err)
	}
}

func TestHashPasswordUsesRandomSalt(t *testing.T) {
	a, err := hashPassword("same-password", testArgon2Params)
	if err != nil {
		t.Fatal(err)
	}
	b, err := hashPassword("same-password", testArgon2Params)
	if err != nil {
		t.Fatal(err)
	}
	if a == b {
		t.Fatal("two hashes of the same password are identical; salt is not random")
	}
}

func TestVerifyPasswordRejectsWrongPassword(t *testing.T) {
	encoded, err := hashPassword("right-password", testArgon2Params)
	if err != nil {
		t.Fatal(err)
	}
	ok, err := VerifyPassword("wrong-password", encoded)
	if err != nil {
		t.Fatalf("VerifyPassword: %v", err)
	}
	if ok {
		t.Fatal("VerifyPassword accepted a wrong password")
	}
}

func TestVerifyPasswordRejectsMalformedHashes(t *testing.T) {
	cases := map[string]string{
		"empty (pending bootstrap admin)": "",
		"wrong algorithm":                 "$argon2i$v=19$m=8192,t=1,p=1$c2FsdHNhbHQ$aGFzaA",
		"too few segments":                "$argon2id$v=19$m=8192,t=1,p=1",
		"bad version":                     "$argon2id$v=x$m=8192,t=1,p=1$c2FsdA$aGFzaA",
		"bad params":                      "$argon2id$v=19$m=x$c2FsdA$aGFzaA",
		"bad salt encoding":               "$argon2id$v=19$m=8192,t=1,p=1$!!!$aGFzaA",
		"bad hash encoding":               "$argon2id$v=19$m=8192,t=1,p=1$c2FsdA$!!!",
	}
	for name, encoded := range cases {
		t.Run(name, func(t *testing.T) {
			ok, err := VerifyPassword("anything", encoded)
			if ok {
				t.Fatal("malformed hash verified as valid")
			}
			if err == nil {
				t.Fatal("expected an error for malformed hash")
			}
		})
	}
}

func TestVerifyPasswordRejectsIncompatibleVersion(t *testing.T) {
	_, err := VerifyPassword("x", "$argon2id$v=16$m=8192,t=1,p=1$c2FsdA$aGFzaA")
	if !errors.Is(err, ErrIncompatibleVersion) {
		t.Fatalf("err = %v, want ErrIncompatibleVersion", err)
	}
}
