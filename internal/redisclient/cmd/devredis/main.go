// Command devredis runs a loopback-only RESP2 server for local development
// when neither a cached redis Docker image nor a system redis-server binary is available.
package main

import (
	"context"
	"flag"
	"fmt"
	"log/slog"
	"net"
	"os"
	"os/signal"
	"syscall"

	"github.com/awdec/modern-oj/internal/redisclient"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:6379", "loopback listen address")
	flag.Parse()

	if err := validateLoopbackAddr(*addr); err != nil {
		slog.Error("invalid devredis listen address", "addr", *addr, "err", err)
		os.Exit(1)
	}

	srv, err := redisclient.StartMiniServerOnAddr(*addr)
	if err != nil {
		slog.Error("failed to start devredis", "addr", *addr, "err", err)
		os.Exit(1)
	}
	defer srv.Close()

	slog.Info("devredis listening", "addr", srv.Addr())

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	<-ctx.Done()
}

func validateLoopbackAddr(addr string) error {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return fmt.Errorf("split host/port: %w", err)
	}
	if host == "localhost" {
		return nil
	}
	ip := net.ParseIP(host)
	if ip == nil || !ip.IsLoopback() {
		return fmt.Errorf("devredis must bind to loopback only, got %q", host)
	}
	return nil
}
