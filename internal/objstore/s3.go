package objstore

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
)

const emptyPayloadSHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

type s3Store struct {
	endpoint   *url.URL
	cfg        Config
	httpClient *http.Client
}

func newS3Store(cfg Config) (*s3Store, error) {
	if cfg.S3Region == "" || cfg.S3Bucket == "" || cfg.S3AccessKeyID == "" || cfg.S3SecretAccessKey == "" {
		return nil, fmt.Errorf("s3 region, bucket and static credentials are required")
	}
	endpoint := cfg.S3Endpoint
	if endpoint == "" {
		endpoint = "https://s3." + cfg.S3Region + ".amazonaws.com"
	}
	parsed, err := url.Parse(endpoint)
	if err != nil {
		return nil, fmt.Errorf("parse s3 endpoint: %w", err)
	}
	if (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" || parsed.RawQuery != "" || parsed.Fragment != "" {
		return nil, fmt.Errorf("invalid s3 endpoint")
	}
	client := cfg.S3HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 60 * time.Second}
	}
	return &s3Store{endpoint: parsed, cfg: cfg, httpClient: client}, nil
}

func (s *s3Store) objectURL(key string) *url.URL {
	result := *s.endpoint
	basePath := strings.TrimSuffix(result.Path, "/")
	if s.cfg.S3PathStyle {
		result.Path = basePath + "/" + s.cfg.S3Bucket + "/" + key
	} else {
		result.Host = s.cfg.S3Bucket + "." + result.Host
		result.Path = basePath + "/" + key
	}
	return &result
}

func (s *s3Store) Put(ctx context.Context, input PutInput) error {
	if input.Body == nil || input.Size < 0 {
		return fmt.Errorf("invalid object body or size")
	}
	if _, err := hex.DecodeString(input.SHA256); err != nil || len(input.SHA256) != sha256.Size*2 {
		return fmt.Errorf("invalid object SHA-256")
	}
	if err := validateKey(input.Key); err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, s.objectURL(input.Key).String(), input.Body)
	if err != nil {
		return fmt.Errorf("create s3 put request: %w", err)
	}
	req.ContentLength = input.Size
	return s.do(req, input.SHA256, http.StatusOK)
}

func (s *s3Store) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	if err := validateKey(key); err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.objectURL(key).String(), nil)
	if err != nil {
		return nil, fmt.Errorf("create s3 get request: %w", err)
	}
	signS3Request(req, emptyPayloadSHA256, time.Now().UTC(), s.cfg)
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("s3 get: %w", err)
	}
	if resp.StatusCode == http.StatusNotFound {
		resp.Body.Close()
		return nil, ErrNotFound
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		return nil, fmt.Errorf("s3 get: unexpected status %s", resp.Status)
	}
	return resp.Body, nil
}

func (s *s3Store) Delete(ctx context.Context, key string) error {
	if err := validateKey(key); err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, s.objectURL(key).String(), nil)
	if err != nil {
		return fmt.Errorf("create s3 delete request: %w", err)
	}
	if err := s.do(req, emptyPayloadSHA256, http.StatusNoContent); err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil
		}
		return err
	}
	return nil
}

func (s *s3Store) do(req *http.Request, payloadSHA256 string, successStatuses ...int) error {
	signS3Request(req, payloadSHA256, time.Now().UTC(), s.cfg)
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("s3 %s: %w", strings.ToLower(req.Method), err)
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 32<<10))
	for _, status := range successStatuses {
		if resp.StatusCode == status {
			return nil
		}
	}
	if resp.StatusCode == http.StatusNotFound {
		return ErrNotFound
	}
	return fmt.Errorf("s3 %s: unexpected status %s", strings.ToLower(req.Method), resp.Status)
}

func signS3Request(req *http.Request, payloadSHA256 string, now time.Time, cfg Config) {
	req.Header.Set("X-Amz-Date", now.Format("20060102T150405Z"))
	req.Header.Set("X-Amz-Content-Sha256", payloadSHA256)
	if cfg.S3SessionToken != "" {
		req.Header.Set("X-Amz-Security-Token", cfg.S3SessionToken)
	}

	host := req.Host
	if host == "" {
		host = req.URL.Host
	}
	headers := map[string]string{"host": host}
	for name, values := range req.Header {
		headers[strings.ToLower(name)] = strings.Join(values, ",")
	}
	names := make([]string, 0, len(headers))
	for name := range headers {
		names = append(names, name)
	}
	sort.Strings(names)
	var canonicalHeaders strings.Builder
	for _, name := range names {
		canonicalHeaders.WriteString(name)
		canonicalHeaders.WriteByte(':')
		canonicalHeaders.WriteString(strings.Join(strings.Fields(headers[name]), " "))
		canonicalHeaders.WriteByte('\n')
	}
	signedHeaders := strings.Join(names, ";")
	canonicalURI := req.URL.EscapedPath()
	if canonicalURI == "" {
		canonicalURI = "/"
	}
	canonicalRequest := strings.Join([]string{
		req.Method,
		canonicalURI,
		req.URL.Query().Encode(),
		canonicalHeaders.String(),
		signedHeaders,
		payloadSHA256,
	}, "\n")
	date := now.Format("20060102")
	scope := date + "/" + cfg.S3Region + "/s3/aws4_request"
	stringToSign := "AWS4-HMAC-SHA256\n" + now.Format("20060102T150405Z") + "\n" + scope + "\n" + sha256Hex([]byte(canonicalRequest))
	dateKey := hmacSHA256([]byte("AWS4"+cfg.S3SecretAccessKey), date)
	regionKey := hmacSHA256(dateKey, cfg.S3Region)
	serviceKey := hmacSHA256(regionKey, "s3")
	signingKey := hmacSHA256(serviceKey, "aws4_request")
	signature := hex.EncodeToString(hmacSHA256(signingKey, stringToSign))
	req.Header.Set("Authorization", "AWS4-HMAC-SHA256 Credential="+cfg.S3AccessKeyID+"/"+scope+
		",SignedHeaders="+signedHeaders+",Signature="+signature)
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func hmacSHA256(key []byte, value string) []byte {
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(value))
	return mac.Sum(nil)
}
