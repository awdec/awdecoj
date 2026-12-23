package main

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/awdec/modern-oj/internal/objstore"
)

func TestBank(t *testing.T) {
	digest := fmt.Sprintf("%x", sha256.Sum256([]byte("ok")))
	prefix := "uploads/testsets/4d48b48d-c704-4a3b-a01b-fb2d1f5f082d/"
	image := "statement-images/" + digest + ".png"
	b := bank{revision, map[string]json.RawMessage{
		"problems":            []byte(`[{"statement_md":"plain"}]`),
		"problem_versions":    []byte(`[{"statement_md":"/api/v1/` + image + `"}]`),
		"test_sets":           []byte(`[{"id":"a","status":"READY","storage_key":"` + prefix + `archive.zip","archive_sha256":"` + digest + `","case_count":1}]`),
		"test_case_manifests": []byte(`[{"testset_id":"a","input_object_key":"` + prefix + `cases/0001.in","output_object_key":"` + prefix + `cases/0001.out","input_bytes":2,"output_bytes":2,"input_sha256":"` + digest + `","output_sha256":"` + digest + `"}]`),
		"test_cases":          []byte("[]"), "problem_tags": []byte("[]"),
	}}
	dir := t.TempDir()
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	write := func(key, body string) {
		t.Helper()
		path := filepath.Join(dir, key)
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write("unrelated", "private")
	for _, key := range []string{"archive.zip", "cases/0001.in", "cases/0001.out"} {
		write(prefix+key, "ok")
	}
	try := func() error {
		f, e := os.Create(filepath.Join(dir, "bank.zip"))
		if e != nil {
			t.Fatal(e)
		}
		defer f.Close()
		return pack(f, root, b)
	}
	if try() == nil {
		t.Fatal("missing historical image accepted")
	}
	write(image, "no")
	if try() == nil {
		t.Fatal("corrupt image accepted")
	}
	write(image, "ok")
	if err := try(); err != nil {
		t.Fatal(err)
	}
	z, err := zip.OpenReader(filepath.Join(dir, "bank.zip"))
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	if len(z.File) != 5 {
		t.Fatal("unexpected object count")
	}
	for _, f := range z.File {
		if strings.Contains(f.Name, "unrelated") {
			t.Fatal("unreferenced data exported")
		}
	}
	_, refs, err := checkArchive(&z.Reader)
	if err != nil {
		t.Fatal(err)
	}
	storage := t.TempDir()
	store, err := objstore.New(objstore.Config{Driver: "file", FileRoot: storage})
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		for _, file := range z.File[1:] {
			key := strings.TrimPrefix(file.Name, "objects/")
			if err := syncOne(t.Context(), store, file, refs[key]); err != nil {
				t.Fatal(err)
			}
		}
	}
	file := z.File[1]
	key := strings.TrimPrefix(file.Name, "objects/")
	path := filepath.Join(storage, key)
	if err := os.WriteFile(path, []byte("conflict"), 0600); err != nil {
		t.Fatal(err)
	}
	if syncOne(t.Context(), store, file, refs[key]) == nil {
		t.Fatal("collision accepted")
	}
	if data, err := os.ReadFile(path); err != nil || string(data) != "conflict" {
		t.Fatal("overwritten")
	}
	original := string(b.Tables["test_sets"])
	for _, pair := range [][2]string{{"READY", "FAILED"}, {"archive.zip", "../secret"}, {"case_count\":1", "case_count\":2"}} {
		b.Tables["test_sets"] = []byte(strings.ReplaceAll(original, pair[0], pair[1]))
		if _, err := b.objects(); err == nil {
			t.Fatal(pair)
		}
	}
}
