package httpserver

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/awdec/modern-oj/apps/api/internal/auth"
	"github.com/awdec/modern-oj/apps/api/internal/store"
	"github.com/awdec/modern-oj/internal/objstore"
	"github.com/google/uuid"
)

type imageTestStore struct {
	fakeStore
	role string
}

func (f *imageTestStore) GetUserByID(_ context.Context, _ uuid.UUID) (store.User, error) {
	user := testUser
	user.Roles = []string{f.role}
	return user, nil
}

func TestStatementImages(t *testing.T) {
	root := t.TempDir()
	objects, err := objstore.New(objstore.Config{Driver: "file", FileRoot: root})
	if err != nil {
		t.Fatal(err)
	}
	f := &imageTestStore{role: auth.RoleProblemSetter}
	opts := Options{Store: f, Objects: objects}
	h := newTestServerWithOptions(t, opts)
	const upload = "/api/v1/admin/statement-images"
	call := func(method, path, typ string, data []byte, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, bytes.NewReader(data))
		r.Header.Set("Content-Type", typ)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s: %d want %d", method, path, w.Code, want)
		}
		return w
	}
	var buf bytes.Buffer
	img := image.NewRGBA(image.Rect(0, 0, 4, 3))
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	w := call("POST", upload, "image/png", buf.Bytes(), 201)
	var result struct {
		URL string `json:"url"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(result.URL, "/api/v1/statement-images/") {
		t.Fatal(result.URL)
	}
	if _, err := os.Stat(filepath.Join(root, "statement-images", filepath.Base(result.URL))); err != nil {
		t.Fatal(err)
	}
	get := call("GET", result.URL, "", nil, 200)
	if get.Header().Get("Content-Type") != "image/png" || !strings.Contains(get.Header().Get("Cache-Control"), "no-store") {
		t.Fatal(get.Header())
	}
	if _, err := png.Decode(get.Body); err != nil {
		t.Fatal(err)
	}
	extra := append(bytes.Clone(buf.Bytes()), []byte("not-image-data")...)
	if other := call("POST", upload, "image/png", extra, 201); other.Body.String() != w.Body.String() {
		t.Fatal("trailing data must be stripped before hashing")
	}
	var wide bytes.Buffer
	if err := png.Encode(&wide, image.NewGray(image.Rect(0, 0, 8193, 1))); err != nil {
		t.Fatal(err)
	}
	call("POST", upload, "image/png", wide.Bytes(), 413)
	call("POST", upload, "image/jpeg", buf.Bytes(), 415)
	call("POST", upload, "image/png", buf.Bytes()[:20], 415)
	call("POST", upload, "image/svg+xml", []byte("<svg/>"), 415)
	call("POST", upload, "image/png", make([]byte, 5<<20+1), 413)
	call("GET", "/api/v1/statement-images/testsets.zip", "", nil, 404)
	buf.Reset()
	if err := jpeg.Encode(&buf, img, nil); err != nil {
		t.Fatal(err)
	}
	call("POST", upload, "image/jpeg", buf.Bytes(), 201)
	f.role = "user"
	call("POST", upload, "image/jpeg", buf.Bytes(), 403)
	call("GET", result.URL, "", nil, 404)
	public := result.URL + "?problem=a-plus-b"
	call("GET", public, "", nil, 404)
	f.problem.StatementMD = "![图](" + result.URL + ")"
	call("GET", public, "", nil, 200)
	f.problem.StatementMD = "新版本不再引用此图"
	call("GET", public, "", nil, 404)
	f.problemErr = store.ErrNotFound
	call("GET", public, "", nil, 404)
	anon := httptest.NewRecorder()
	New(opts).ServeHTTP(anon, httptest.NewRequest(http.MethodGet, public, nil))
	if anon.Code != 401 {
		t.Fatal(anon.Code)
	}
}
