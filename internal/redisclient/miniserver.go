// Package redisclient provides an in-memory RESP2 test server for deterministic tests.
package redisclient

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"strconv"
	"strings"
	"sync"
	"time"
)

type keyRecord struct {
	val     int64
	expires time.Time
}

// MiniServer is a lightweight in-process RESP2 server supporting PING, INCR,
// PEXPIRE, PTTL, PUBLISH and SUBSCRIBE for multi-instance integration tests
// and offline local development when Docker Hub is unreachable.
type MiniServer struct {
	ln      net.Listener
	mu      sync.Mutex
	keys    map[string]keyRecord
	subs    map[string]map[net.Conn]struct{}
	streams map[string]*miniStream
	stopCh  chan struct{}
	once    sync.Once
	wg      sync.WaitGroup
}

// StartMiniServer starts a loopback RESP2 server on an ephemeral port.
func StartMiniServer() (*MiniServer, error) {
	return StartMiniServerOnAddr("127.0.0.1:0")
}

// StartMiniServerOnAddr starts a RESP2 server on the given TCP address.
func StartMiniServerOnAddr(addr string) (*MiniServer, error) {
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		return nil, err
	}
	srv := &MiniServer{
		ln:      ln,
		keys:    make(map[string]keyRecord),
		subs:    make(map[string]map[net.Conn]struct{}),
		streams: make(map[string]*miniStream),
		stopCh:  make(chan struct{}),
	}
	srv.wg.Add(2)
	go srv.acceptLoop()
	go srv.gcLoop()
	return srv, nil
}

func (s *MiniServer) Addr() string {
	return s.ln.Addr().String()
}

func (s *MiniServer) URL() string {
	return "redis://" + s.Addr() + "/0"
}

func (s *MiniServer) Close() {
	s.once.Do(func() {
		close(s.stopCh)
		_ = s.ln.Close()
		s.mu.Lock()
		for _, conns := range s.subs {
			for conn := range conns {
				_ = conn.Close()
			}
		}
		s.mu.Unlock()
	})
	s.wg.Wait()
}

func (s *MiniServer) gcLoop() {
	defer s.wg.Done()
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-s.stopCh:
			return
		case now := <-ticker.C:
			s.mu.Lock()
			for k, rec := range s.keys {
				if !rec.expires.IsZero() && !now.Before(rec.expires) {
					delete(s.keys, k)
				}
			}
			s.mu.Unlock()
		}
	}
}

func (s *MiniServer) acceptLoop() {
	defer s.wg.Done()
	for {
		conn, err := s.ln.Accept()
		if err != nil {
			return
		}
		s.wg.Add(1)
		go func(c net.Conn) {
			defer s.wg.Done()
			s.handleConn(c)
		}(conn)
	}
}

func (s *MiniServer) handleConn(conn net.Conn) {
	var subscribedChannels []string
	defer func() {
		s.mu.Lock()
		for _, ch := range subscribedChannels {
			delete(s.subs[ch], conn)
		}
		s.mu.Unlock()
		_ = conn.Close()
	}()

	reader := bufio.NewReader(conn)
	for {
		frame, err := readRESP(reader)
		if err != nil {
			return
		}
		rawArgs, ok := frame.([]any)
		if !ok || len(rawArgs) == 0 {
			continue
		}
		args := make([]string, len(rawArgs))
		for i, a := range rawArgs {
			args[i], _ = a.(string)
		}

		cmd := strings.ToUpper(args[0])
		switch cmd {
		case "PING":
			_, _ = io.WriteString(conn, "+PONG\r\n")
		case "SELECT", "AUTH":
			_, _ = io.WriteString(conn, "+OK\r\n")
		case "INCR":
			if len(args) < 2 {
				_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
				continue
			}
			key := args[1]
			now := time.Now()
			s.mu.Lock()
			rec, exists := s.keys[key]
			if !exists || (!rec.expires.IsZero() && !now.Before(rec.expires)) {
				rec = keyRecord{val: 0}
			}
			rec.val++
			s.keys[key] = rec
			val := rec.val
			s.mu.Unlock()
			_, _ = fmt.Fprintf(conn, ":%d\r\n", val)
		case "PEXPIRE":
			if len(args) < 3 {
				_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
				continue
			}
			ms, _ := strconv.ParseInt(args[2], 10, 64)
			s.mu.Lock()
			rec, exists := s.keys[args[1]]
			if exists {
				rec.expires = time.Now().Add(time.Duration(ms) * time.Millisecond)
				s.keys[args[1]] = rec
				s.mu.Unlock()
				_, _ = io.WriteString(conn, ":1\r\n")
			} else {
				s.mu.Unlock()
				_, _ = io.WriteString(conn, ":0\r\n")
			}
		case "PTTL":
			if len(args) < 2 {
				_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
				continue
			}
			now := time.Now()
			s.mu.Lock()
			rec, exists := s.keys[args[1]]
			s.mu.Unlock()
			if !exists {
				_, _ = io.WriteString(conn, ":-2\r\n")
			} else if rec.expires.IsZero() {
				_, _ = io.WriteString(conn, ":-1\r\n")
			} else {
				rem := rec.expires.Sub(now).Milliseconds()
				if rem < 0 {
					rem = -2
				}
				_, _ = fmt.Fprintf(conn, ":%d\r\n", rem)
			}
		case "SUBSCRIBE":
			if len(args) < 2 {
				continue
			}
			ch := args[1]
			subscribedChannels = append(subscribedChannels, ch)
			s.mu.Lock()
			if s.subs[ch] == nil {
				s.subs[ch] = make(map[net.Conn]struct{})
			}
			s.subs[ch][conn] = struct{}{}
			s.mu.Unlock()
			_, _ = fmt.Fprintf(conn, "*3\r\n$9\r\nsubscribe\r\n$%d\r\n%s\r\n:1\r\n", len(ch), ch)
		case "PUBLISH":
			if len(args) < 3 {
				_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
				continue
			}
			ch, msg := args[1], args[2]
			frameOut := fmt.Sprintf(
				"*3\r\n$7\r\nmessage\r\n$%d\r\n%s\r\n$%d\r\n%s\r\n",
				len(ch), ch, len(msg), msg,
			)
			s.mu.Lock()
			listeners := make([]net.Conn, 0, len(s.subs[ch]))
			for subConn := range s.subs[ch] {
				listeners = append(listeners, subConn)
			}
			s.mu.Unlock()
			for _, subConn := range listeners {
				_, _ = io.WriteString(subConn, frameOut)
			}
			_, _ = fmt.Fprintf(conn, ":%d\r\n", len(listeners))
		case "XADD", "XGROUP", "XREADGROUP", "XAUTOCLAIM", "XACK", "XLEN", "XPENDING":
			s.handleStreamCommand(conn, cmd, args)
		default:
			_, _ = io.WriteString(conn, "-ERR unsupported\r\n")
		}
	}
}
