package objstore

import "testing"

func TestConfigFromEnvDefaultsToLocal(t *testing.T) {
	t.Setenv("OBJSTORE_DRIVER", "")
	t.Setenv("OBJSTORE_FILE_ROOT", "")
	cfg, err := ConfigFromEnv()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Driver != "file" || cfg.FileRoot != ".data/objstore" {
		t.Fatalf("config = %+v", cfg)
	}
}

func TestConfigFromEnvS3(t *testing.T) {
	t.Setenv("OBJSTORE_DRIVER", "s3")
	t.Setenv("OBJSTORE_S3_ENDPOINT", "http://127.0.0.1:9000")
	t.Setenv("OBJSTORE_S3_REGION", "us-east-1")
	t.Setenv("OBJSTORE_S3_BUCKET", "oj-private")
	t.Setenv("OBJSTORE_S3_ACCESS_KEY_ID", "access")
	t.Setenv("OBJSTORE_S3_SECRET_ACCESS_KEY", "secret")
	t.Setenv("OBJSTORE_S3_SESSION_TOKEN", "token")
	t.Setenv("OBJSTORE_S3_PATH_STYLE", "true")
	cfg, err := ConfigFromEnv()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.S3Bucket != "oj-private" || cfg.S3SessionToken != "token" || !cfg.S3PathStyle {
		t.Fatalf("config = %+v", cfg)
	}
}
