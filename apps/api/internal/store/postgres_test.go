package store

import "testing"

func TestEscapeLikePattern(t *testing.T) {
	input := `100%\_tmp`
	want := `100\%\\\_tmp`
	if got := escapeLikePattern(input); got != want {
		t.Fatalf("escapeLikePattern(%q) = %q, want %q", input, got, want)
	}
}
