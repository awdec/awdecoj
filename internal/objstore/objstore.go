// Package objstore provides private object storage for judge test data.
package objstore

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"strconv"
	"strings"
)

var ErrNotFound = errors.New("object not found")

type Store interface {
	Put(ctx context.Context, input PutInput) error
	Get(ctx context.Context, key string) (io.ReadCloser, error)
	Delete(ctx context.Context, key string) error
}

type PutInput struct {
	Key    string
	Body   io.Reader
	Size   int64
	SHA256 string
}

type Config struct {
	Driver            string
	FileRoot          string
	S3Endpoint        string
	S3Region          string
	S3Bucket          string
	S3AccessKeyID     string
	S3SecretAccessKey string
	S3SessionToken    string
	S3PathStyle       bool
	S3HTTPClient      *http.Client
}

func ConfigFromEnv() (Config, error) {
	pathStyle := true
	if raw := os.Getenv("OBJSTORE_S3_PATH_STYLE"); raw != "" {
		parsed, err := strconv.ParseBool(raw)
		if err != nil {
			return Config{}, fmt.Errorf("parse OBJSTORE_S3_PATH_STYLE: %w", err)
		}
		pathStyle = parsed
	}
	driver := strings.ToLower(strings.TrimSpace(os.Getenv("OBJSTORE_DRIVER")))
	if driver == "" {
		driver = "file"
	}
	root := strings.TrimSpace(os.Getenv("OBJSTORE_FILE_ROOT"))
	if root == "" {
		root = ".data/objstore"
	}
	return Config{
		Driver:            driver,
		FileRoot:          root,
		S3Endpoint:        strings.TrimSpace(os.Getenv("OBJSTORE_S3_ENDPOINT")),
		S3Region:          strings.TrimSpace(os.Getenv("OBJSTORE_S3_REGION")),
		S3Bucket:          strings.TrimSpace(os.Getenv("OBJSTORE_S3_BUCKET")),
		S3AccessKeyID:     strings.TrimSpace(os.Getenv("OBJSTORE_S3_ACCESS_KEY_ID")),
		S3SecretAccessKey: strings.TrimSpace(os.Getenv("OBJSTORE_S3_SECRET_ACCESS_KEY")),
		S3SessionToken:    strings.TrimSpace(os.Getenv("OBJSTORE_S3_SESSION_TOKEN")),
		S3PathStyle:       pathStyle,
	}, nil
}

func New(cfg Config) (Store, error) {
	switch strings.ToLower(strings.TrimSpace(cfg.Driver)) {
	case "", "file":
		return newFileStore(cfg.FileRoot)
	case "s3":
		return newS3Store(cfg)
	default:
		return nil, fmt.Errorf("unsupported object store driver %q", cfg.Driver)
	}
}

func validateKey(key string) error {
	if key == "" || strings.HasPrefix(key, "/") || strings.Contains(key, `\`) || path.Clean(key) != key {
		return fmt.Errorf("invalid object key")
	}
	for _, segment := range strings.Split(key, "/") {
		if segment == "" || segment == "." || segment == ".." {
			return fmt.Errorf("invalid object key")
		}
		for _, r := range segment {
			if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') ||
				r == '-' || r == '_' || r == '.' || r == '@' {
				continue
			}
			return fmt.Errorf("invalid object key")
		}
	}
	return nil
}
