// Command coscheck verifies access to fresh, non-sensitive COS markers.
package main

import (
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/awdec/modern-oj/internal/objstore"
)

const marker = "myoj COS permission check\n"

// Capture status without logging signed headers or provider response bodies.
type observed struct {
	base   http.RoundTripper
	status int
}

func (o *observed) RoundTrip(r *http.Request) (*http.Response, error) {
	o.status = 0
	resp, err := o.base.RoundTrip(r)
	if resp != nil {
		o.status = resp.StatusCode
	}
	return resp, err
}

func check(role, id string, base http.RoundTripper) error {
	if role != "app" && role != "judge" {
		return fmt.Errorf("角色无效")
	}
	cfg, err := objstore.ConfigFromEnv()
	if err != nil {
		return err
	}
	obs := &observed{base: base}
	client := &http.Client{Transport: obs, Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	cfg.Driver = "s3"
	cfg.S3Region = "ap-shanghai"
	cfg.S3Endpoint = "https://cos.ap-shanghai.myqcloud.com"
	cfg.S3PathStyle = false
	cfg.S3HTTPClient = client
	store, err := objstore.New(cfg)
	if err != nil {
		return err
	}
	ctx := context.Background()
	for _, prefix := range []string{"testsets", "uploads/testsets", "statement-images"} {
		key := prefix + "/myoj-check-" + id + ".txt"
		put := func(key string) error {
			return store.Put(ctx, objstore.PutInput{Key: key, Body: strings.NewReader(marker), Size: int64(len(marker)), SHA256: fmt.Sprintf("%x", sha256.Sum256([]byte(marker)))})
		}
		if role == "app" {
			if err := put(key); err != nil {
				return fmt.Errorf("%s 上传失败: %w", prefix, err)
			}
		}
		body, err := store.Get(ctx, key)
		if role == "judge" && prefix == "statement-images" {
			if body != nil {
				body.Close()
			}
			if err == nil || obs.status != 403 {
				return fmt.Errorf("判题机读取题面图片应被拒绝，HTTP %d", obs.status)
			}
		} else {
			if err != nil {
				return fmt.Errorf("%s 下载失败: %w", prefix, err)
			}
			data, readErr := io.ReadAll(io.LimitReader(body, int64(len(marker)+1)))
			body.Close()
			if readErr != nil || string(data) != marker {
				return fmt.Errorf("%s 内容校验失败", prefix)
			}
		}
		if role == "judge" {
			if put(key+".denied") == nil || obs.status != 403 {
				return fmt.Errorf("%s 判题机写入应被拒绝，HTTP %d", prefix, obs.status)
			}
		} else {
			resp, err := client.Get("https://" + cfg.S3Bucket + ".cos.ap-shanghai.myqcloud.com/" + key)
			if err != nil {
				return fmt.Errorf("%s 匿名请求失败: %w", prefix, err)
			}
			resp.Body.Close()
			if resp.StatusCode != 403 {
				return fmt.Errorf("%s 匿名读取应被拒绝，HTTP %d", prefix, resp.StatusCode)
			}
		}
	}
	return nil
}
func main() {
	if len(os.Args) != 3 {
		os.Exit(2)
	}
	if err := check(os.Args[1], os.Args[2], http.DefaultTransport); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
