package objstore

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestS3StoreSignedRequests(t *testing.T) {
	content := []byte("zip-content")
	var methods []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		methods = append(methods, r.Method)
		if r.URL.Path != "/private-bucket/testsets/v1/archive.zip" {
			t.Errorf("path = %q", r.URL.Path)
		}
		if got := r.Header.Get("X-Amz-Content-Sha256"); got == "" {
			t.Error("missing payload hash")
		}
		if got := r.Header.Get("Authorization"); !strings.HasPrefix(got, "AWS4-HMAC-SHA256 Credential=test-access/") ||
			!strings.Contains(got, "SignedHeaders=host;x-amz-content-sha256;x-amz-date") {
			t.Errorf("Authorization = %q", got)
		}
		switch r.Method {
		case http.MethodPut:
			body, _ := io.ReadAll(r.Body)
			if !bytes.Equal(body, content) {
				t.Errorf("body = %q", body)
			}
			w.WriteHeader(http.StatusOK)
		case http.MethodGet:
			_, _ = w.Write(content)
		case http.MethodDelete:
			w.WriteHeader(http.StatusNoContent)
		}
	}))
	defer server.Close()

	store, err := New(Config{
		Driver: "s3", S3Endpoint: server.URL, S3Region: "us-east-1", S3Bucket: "private-bucket",
		S3AccessKeyID: "test-access", S3SecretAccessKey: "test-secret", S3PathStyle: true,
		S3HTTPClient: server.Client(),
	})
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if err := store.Put(ctx, PutInput{
		Key: "testsets/v1/archive.zip", Body: bytes.NewReader(content), Size: int64(len(content)), SHA256: digestHex(content),
	}); err != nil {
		t.Fatalf("Put: %v", err)
	}
	reader, err := store.Get(ctx, "testsets/v1/archive.zip")
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	got, _ := io.ReadAll(reader)
	_ = reader.Close()
	if !bytes.Equal(got, content) {
		t.Fatalf("Get body = %q", got)
	}
	if err := store.Delete(ctx, "testsets/v1/archive.zip"); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if len(methods) != 3 {
		t.Fatalf("requests = %v", methods)
	}
}

func TestS3SignatureKnownVector(t *testing.T) {
	req, err := http.NewRequest(http.MethodGet, "https://examplebucket.s3.amazonaws.com/test.txt", nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Range", "bytes=0-9")
	cfg := Config{
		S3Region: "us-east-1", S3AccessKeyID: "AKIAIOSFODNN7EXAMPLE",
		S3SecretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
	}
	signS3Request(req, emptyPayloadSHA256, time.Date(2013, 5, 24, 0, 0, 0, 0, time.UTC), cfg)
	const want = "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request," +
		"SignedHeaders=host;range;x-amz-content-sha256;x-amz-date," +
		"Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41"
	if got := req.Header.Get("Authorization"); got != want {
		t.Fatalf("Authorization mismatch\n got: %s\nwant: %s", got, want)
	}
}

func TestS3StoreErrorsDoNotExposeSecretOrResponseBody(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte("sensitive-response-body"))
	}))
	defer server.Close()
	store, err := New(Config{
		Driver: "s3", S3Endpoint: server.URL, S3Region: "us-east-1", S3Bucket: "bucket",
		S3AccessKeyID: "access", S3SecretAccessKey: "very-secret", S3PathStyle: true,
		S3HTTPClient: server.Client(),
	})
	if err != nil {
		t.Fatal(err)
	}
	err = store.Delete(context.Background(), "key")
	if err == nil || strings.Contains(err.Error(), "very-secret") || strings.Contains(err.Error(), "sensitive-response-body") {
		t.Fatalf("unsafe error = %v", err)
	}
}
