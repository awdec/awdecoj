package main

import (
	"context"
	"testing"
	"time"

	"github.com/awdec/modern-oj/internal/redisclient"
)

func TestValidateLoopbackAddr(t *testing.T) {
	for _, valid := range []string{"127.0.0.1:6379", "localhost:6379", "[::1]:6379"} {
		if err := validateLoopbackAddr(valid); err != nil {
			t.Fatalf("expected %q to be valid, got %v", valid, err)
		}
	}
	for _, invalid := range []string{"0.0.0.0:6379", ":6379", "192.168.1.10:6379"} {
		if err := validateLoopbackAddr(invalid); err == nil {
			t.Fatalf("expected %q to be rejected", invalid)
		}
	}
}

func TestStartMiniServerOnAddrPing(t *testing.T) {
	srv, err := redisclient.StartMiniServerOnAddr("127.0.0.1:0")
	if err != nil {
		t.Fatalf("StartMiniServerOnAddr: %v", err)
	}
	defer srv.Close()

	cli, err := redisclient.New(srv.URL())
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if err := cli.Ping(ctx); err != nil {
		t.Fatalf("Ping: %v", err)
	}
}
