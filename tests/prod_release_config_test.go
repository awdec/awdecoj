package tests_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/awdec/modern-oj/internal/version"
)

var requiredComposeVarPattern = regexp.MustCompile(`\$\{([A-Z0-9_]+):\?`)
var versionLdflagPattern = regexp.MustCompile(`internal/version\.Version=([0-9]+\.[0-9]+\.[0-9]+)`)

// TestV1ReleaseConfigAndVersionParity guards production Compose, Nginx, Dockerfile,
// GitHub Actions CI env variables, and 1.2.0 version alignment across services.
func TestV1ReleaseConfigAndVersionParity(t *testing.T) {
	repoRoot, err := filepath.Abs("..")
	if err != nil {
		t.Fatalf("resolve repo root: %v", err)
	}

	readRepoFile := func(rel string) string {
		t.Helper()
		raw, rErr := os.ReadFile(filepath.Join(repoRoot, rel))
		if rErr != nil {
			t.Fatalf("read %s: %v", rel, rErr)
		}
		return string(raw)
	}

	// 1. Version 1.2.0 parity across Go, Web package.json, and OpenAPI contract.
	if version.Version != "1.2.0" {
		t.Fatalf("internal/version.Version = %q, want 1.2.0", version.Version)
	}

	var pkg struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal([]byte(readRepoFile("apps/web/package.json")), &pkg); err != nil {
		t.Fatalf("parse apps/web/package.json: %v", err)
	}
	if pkg.Version != version.Version {
		t.Fatalf("apps/web/package.json version = %q, want %q", pkg.Version, version.Version)
	}

	openAPI := readRepoFile("contracts/openapi.yaml")
	if !strings.Contains(openAPI, `version: "`+version.Version+`"`) {
		t.Fatalf("contracts/openapi.yaml info.version does not match %q", version.Version)
	}

	// 2. Every ${VAR:?...} required in production compose files must be supplied in CI's compose job.
	ciYAML := readRepoFile(".github/workflows/ci.yml")
	if !strings.Contains(ciYAML, `REQUIRE_REDIS_TESTS: "1"`) {
		t.Fatal(".github/workflows/ci.yml go job must set REQUIRE_REDIS_TESTS: \"1\"")
	}

	for _, composeRel := range []string{"infra/compose.prod.app.yaml", "infra/compose.prod.judge.yaml"} {
		content := readRepoFile(composeRel)
		matches := requiredComposeVarPattern.FindAllStringSubmatch(content, -1)
		if len(matches) == 0 {
			t.Fatalf("%s unexpectedly has no required ${VAR:?...} placeholders", composeRel)
		}
		for _, m := range matches {
			varName := m[1]
			if !strings.Contains(ciYAML, varName+":") {
				t.Errorf("%s requires %s, but .github/workflows/ci.yml does not define %s", composeRel, varName, varName)
			}
		}
	}

	// 3. Production App Compose must wire Redis password, S3 object storage, testset-archive, and noexec /tmp.
	prodApp := readRepoFile("infra/compose.prod.app.yaml")
	for _, snippet := range []string{
		"/usr/local/bin/testset-archive",
		"REDIS_PASSWORD",
		"OBJSTORE_S3_BUCKET",
		"/tmp:rw,noexec,nosuid,nodev",
	} {
		if !strings.Contains(prodApp, snippet) {
			t.Errorf("infra/compose.prod.app.yaml missing %q", snippet)
		}
	}
	if strings.Contains(prodApp, "REDIS_URL: redis://redis:6379/0") {
		t.Error("infra/compose.prod.app.yaml must not connect api to requirepass redis without password")
	}

	// 4. API Dockerfile must build all 5 runtime/ops binaries.
	apiDockerfile := readRepoFile("infra/Dockerfile.api")
	for _, bin := range []string{
		"/usr/local/bin/api",
		"/usr/local/bin/migrate",
		"/usr/local/bin/testset-archive",
		"/usr/local/bin/admin-bootstrap",
		"/usr/local/bin/backup-tool",
	} {
		if !strings.Contains(apiDockerfile, bin) {
			t.Errorf("infra/Dockerfile.api missing %q", bin)
		}
	}

	for _, dockerRel := range []string{"infra/Dockerfile.api", "infra/Dockerfile.worker"} {
		content := readRepoFile(dockerRel)
		matches := versionLdflagPattern.FindAllStringSubmatch(content, -1)
		if len(matches) == 0 {
			t.Errorf("%s has no explicit runtime version ldflag", dockerRel)
		}
		for _, match := range matches {
			if match[1] != version.Version {
				t.Errorf("%s builds version %s, want %s", dockerRel, match[1], version.Version)
			}
		}
	}

	// 5. Production Nginx must allow 64 MiB ZIP testset uploads while blocking /metrics and keeping 256k default.
	nginxConf := readRepoFile("infra/nginx/modern-oj.conf")
	for _, snippet := range []string{
		"client_max_body_size 256k;",
		"location = /metrics",
		`location ~ ^/api/v1/admin/problems/[0-9]+/testsets$`,
		"client_max_body_size 66m;",
		"gzip_static on;",
		"gzip_vary on;",
	} {
		if !strings.Contains(nginxConf, snippet) {
			t.Errorf("infra/nginx/modern-oj.conf missing %q", snippet)
		}
	}

	// 6. Multi-MiB formatter WASM is served precompressed from /assets/ only; API
	// responses must never be compressed (BREACH-style secret leakage).
	assetsBlock := nginxConf[strings.Index(nginxConf, "location /assets/"):]
	assetsBlock = assetsBlock[:strings.Index(assetsBlock, "}")]
	if !strings.Contains(assetsBlock, "gzip_static on;") {
		t.Errorf("gzip_static must be scoped to location /assets/")
	}
	if regexp.MustCompile(`(?m)^\s*gzip\s+on;`).MatchString(nginxConf) {
		t.Errorf("infra/nginx/modern-oj.conf must not enable dynamic gzip")
	}
	webDockerfile := readRepoFile("infra/Dockerfile.web")
	for _, snippet := range []string{"dist/assets", "*.wasm", "gzip -9"} {
		if !strings.Contains(webDockerfile, snippet) {
			t.Errorf("infra/Dockerfile.web missing precompression snippet %q", snippet)
		}
	}
}
