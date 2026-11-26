// Package redisclient implements a minimal, zero-dependency RESP2 client
// for shared fixed-window rate limiting and submission status Pub/Sub.
package redisclient

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Client connects to a Redis server over TCP using RESP2.
type Client struct {
	addr     string
	password string
	db       int
	dialer   net.Dialer
}

// New parses a redis://[:password@]host:port[/db] URL or host:port address.
func New(rawURL string) (*Client, error) {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return nil, errors.New("empty redis url")
	}
	if !strings.Contains(trimmed, "://") {
		trimmed = "redis://" + trimmed
	}

	parsed, err := url.Parse(trimmed)
	if err != nil {
		return nil, fmt.Errorf("parse redis url: %w", err)
	}
	if parsed.Scheme != "redis" {
		return nil, fmt.Errorf("unsupported redis scheme %q", parsed.Scheme)
	}
	host := parsed.Host
	if host == "" {
		return nil, errors.New("redis host is required")
	}
	if _, _, splitErr := net.SplitHostPort(host); splitErr != nil {
		host = net.JoinHostPort(host, "6379")
	}

	password, _ := parsed.User.Password()
	dbNum := 0
	if pathDB := strings.TrimPrefix(parsed.Path, "/"); pathDB != "" {
		n, convErr := strconv.Atoi(pathDB)
		if convErr != nil || n < 0 {
			return nil, fmt.Errorf("invalid redis db %q", pathDB)
		}
		dbNum = n
	}

	return &Client{
		addr:     host,
		password: password,
		db:       dbNum,
		dialer:   net.Dialer{Timeout: 2 * time.Second},
	}, nil
}

func (c *Client) Addr() string {
	if c == nil {
		return ""
	}
	return c.addr
}

func (c *Client) dial(ctx context.Context) (net.Conn, *bufio.Reader, error) {
	conn, err := c.dialer.DialContext(ctx, "tcp", c.addr)
	if err != nil {
		return nil, nil, err
	}
	reader := bufio.NewReader(conn)

	if c.password != "" {
		if deadline, ok := ctx.Deadline(); ok {
			_ = conn.SetDeadline(deadline)
		} else {
			_ = conn.SetDeadline(time.Now().Add(2 * time.Second))
		}
		if _, authErr := execCommand(conn, reader, "AUTH", c.password); authErr != nil {
			_ = conn.Close()
			return nil, nil, fmt.Errorf("redis auth: %w", authErr)
		}
	}
	if c.db > 0 {
		if _, selErr := execCommand(conn, reader, "SELECT", strconv.Itoa(c.db)); selErr != nil {
			_ = conn.Close()
			return nil, nil, fmt.Errorf("redis select: %w", selErr)
		}
	}
	_ = conn.SetDeadline(time.Time{})
	return conn, reader, nil
}

// Ping verifies connectivity to Redis.
func (c *Client) Ping(ctx context.Context) error {
	conn, reader, err := c.dial(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()

	setCtxDeadline(conn, ctx, 2*time.Second)
	reply, err := execCommand(conn, reader, "PING")
	if err != nil {
		return err
	}
	if s, ok := reply.(string); !ok || !strings.EqualFold(s, "PONG") {
		return fmt.Errorf("unexpected PING response: %v", reply)
	}
	return nil
}

// FixedWindowAllow atomically increments key and sets window TTL on first hit.
// Returns (allowed, retryAfter, error).
func (c *Client) FixedWindowAllow(
	ctx context.Context,
	key string,
	limit int,
	window time.Duration,
) (bool, time.Duration, error) {
	conn, reader, err := c.dial(ctx)
	if err != nil {
		return false, 0, err
	}
	defer conn.Close()

	setCtxDeadline(conn, ctx, 2*time.Second)

	windowMs := window.Milliseconds()
	if windowMs < 1 {
		windowMs = 1000
	}

	countReply, err := execCommand(conn, reader, "INCR", key)
	if err != nil {
		return false, 0, err
	}
	count, ok := countReply.(int64)
	if !ok {
		return false, 0, fmt.Errorf("unexpected INCR reply %T", countReply)
	}

	if count == 1 {
		if _, err := execCommand(conn, reader, "PEXPIRE", key, strconv.FormatInt(windowMs, 10)); err != nil {
			return false, 0, err
		}
	}

	if count <= int64(limit) {
		return true, 0, nil
	}

	ttlReply, err := execCommand(conn, reader, "PTTL", key)
	if err != nil {
		return false, window, nil
	}
	ttlMs, _ := ttlReply.(int64)
	if ttlMs <= 0 {
		// Key lacked TTL due to an interrupted first write; repair it.
		_, _ = execCommand(conn, reader, "PEXPIRE", key, strconv.FormatInt(windowMs, 10))
		ttlMs = windowMs
	}
	return false, time.Duration(ttlMs) * time.Millisecond, nil
}

// Publish sends payload to a Redis Pub/Sub channel.
func (c *Client) Publish(ctx context.Context, channel, payload string) error {
	conn, reader, err := c.dial(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()

	setCtxDeadline(conn, ctx, 2*time.Second)
	_, err = execCommand(conn, reader, "PUBLISH", channel, payload)
	return err
}

// Subscribe listens to a single Pub/Sub channel until ctx is canceled or connection drops.
func (c *Client) Subscribe(ctx context.Context, channel string) (<-chan string, error) {
	conn, reader, err := c.dial(ctx)
	if err != nil {
		return nil, err
	}

	setCtxDeadline(conn, ctx, 3*time.Second)
	if err := writeCommand(conn, "SUBSCRIBE", channel); err != nil {
		_ = conn.Close()
		return nil, err
	}
	// Read subscription confirmation frame: ["subscribe", channel, 1]
	if _, err := readRESP(reader); err != nil {
		_ = conn.Close()
		return nil, fmt.Errorf("subscribe ack: %w", err)
	}
	_ = conn.SetDeadline(time.Time{})

	messages := make(chan string, 16)
	go func() {
		defer close(messages)
		defer conn.Close()

		done := make(chan struct{})
		go func() {
			select {
			case <-ctx.Done():
				_ = conn.Close()
			case <-done:
			}
		}()
		defer close(done)

		for {
			frame, readErr := readRESP(reader)
			if readErr != nil {
				return
			}
			arr, ok := frame.([]any)
			if !ok || len(arr) < 3 {
				continue
			}
			kind, _ := arr[0].(string)
			if kind != "message" {
				continue
			}
			payload, ok := arr[2].(string)
			if !ok {
				continue
			}
			select {
			case messages <- payload:
			case <-ctx.Done():
				return
			}
		}
	}()

	return messages, nil
}

func setCtxDeadline(conn net.Conn, ctx context.Context, fallback time.Duration) {
	if deadline, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
		return
	}
	_ = conn.SetDeadline(time.Now().Add(fallback))
}

func execCommand(w io.Writer, r *bufio.Reader, args ...string) (any, error) {
	if err := writeCommand(w, args...); err != nil {
		return nil, err
	}
	return readRESP(r)
}

func writeCommand(w io.Writer, args ...string) error {
	var b strings.Builder
	b.WriteString("*")
	b.WriteString(strconv.Itoa(len(args)))
	b.WriteString("\r\n")
	for _, arg := range args {
		b.WriteString("$")
		b.WriteString(strconv.Itoa(len(arg)))
		b.WriteString("\r\n")
		b.WriteString(arg)
		b.WriteString("\r\n")
	}
	_, err := io.WriteString(w, b.String())
	return err
}

func readRESP(r *bufio.Reader) (any, error) {
	line, err := readLine(r)
	if err != nil {
		return nil, err
	}
	if len(line) == 0 {
		return nil, errors.New("empty RESP line")
	}
	prefix := line[0]
	payload := line[1:]

	switch prefix {
	case '+':
		return payload, nil
	case '-':
		return nil, errors.New(payload)
	case ':':
		return strconv.ParseInt(payload, 10, 64)
	case '$':
		size, err := strconv.Atoi(payload)
		if err != nil {
			return nil, err
		}
		if size < 0 {
			return nil, nil
		}
		buf := make([]byte, size+2)
		if _, err := io.ReadFull(r, buf); err != nil {
			return nil, err
		}
		return string(buf[:size]), nil
	case '*':
		count, err := strconv.Atoi(payload)
		if err != nil {
			return nil, err
		}
		if count < 0 {
			return nil, nil
		}
		items := make([]any, 0, count)
		for i := 0; i < count; i++ {
			item, itemErr := readRESP(r)
			if itemErr != nil {
				return nil, itemErr
			}
			items = append(items, item)
		}
		return items, nil
	default:
		return nil, fmt.Errorf("unknown RESP prefix %q", prefix)
	}
}

func readLine(r *bufio.Reader) (string, error) {
	line, err := r.ReadString('\n')
	if err != nil {
		return "", err
	}
	return strings.TrimSuffix(strings.TrimSuffix(line, "\n"), "\r"), nil
}
