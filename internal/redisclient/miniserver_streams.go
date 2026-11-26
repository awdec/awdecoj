package redisclient

import (
	"fmt"
	"io"
	"maps"
	"net"
	"slices"
	"strconv"
	"strings"
	"time"
)

type miniStreamEntry struct {
	id     string
	fields map[string]string
}

type miniPendingEntry struct {
	id          string
	consumer    string
	deliveredAt time.Time
}

type miniStreamGroup struct {
	nextIdx int
	pending map[string]miniPendingEntry
}

type miniStream struct {
	seq     uint64
	entries []miniStreamEntry
	groups  map[string]*miniStreamGroup
}

func (s *MiniServer) getOrCreateStreamLocked(name string) *miniStream {
	st, ok := s.streams[name]
	if !ok {
		st = &miniStream{
			groups: make(map[string]*miniStreamGroup),
		}
		s.streams[name] = st
	}
	return st
}

func (s *MiniServer) handleStreamCommand(conn net.Conn, cmd string, args []string) {
	switch cmd {
	case "XADD":
		s.handleXAdd(conn, args)
	case "XGROUP":
		s.handleXGroup(conn, args)
	case "XREADGROUP":
		s.handleXReadGroup(conn, args)
	case "XAUTOCLAIM":
		s.handleXAutoClaim(conn, args)
	case "XACK":
		s.handleXAck(conn, args)
	case "XLEN":
		if len(args) < 2 {
			_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
			return
		}
		s.mu.Lock()
		st := s.streams[args[1]]
		n := 0
		if st != nil {
			n = len(st.entries)
		}
		s.mu.Unlock()
		_, _ = fmt.Fprintf(conn, ":%d\r\n", n)
	case "XPENDING":
		if len(args) < 3 {
			_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
			return
		}
		s.mu.Lock()
		st := s.streams[args[1]]
		if st == nil || st.groups[args[2]] == nil {
			s.mu.Unlock()
			_, _ = io.WriteString(conn, "-NOGROUP No such consumer group\r\n")
			return
		}
		pend := len(st.groups[args[2]].pending)
		s.mu.Unlock()
		_, _ = fmt.Fprintf(conn, "*4\r\n:%d\r\n$-1\r\n$-1\r\n*-1\r\n", pend)
	}
}

func (s *MiniServer) handleXAdd(conn net.Conn, args []string) {
	if len(args) < 4 {
		_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
		return
	}
	key := args[1]
	idx := 2
	maxLen := 0
	if idx+2 < len(args) && strings.EqualFold(args[idx], "MAXLEN") {
		idx++
		if idx < len(args) && args[idx] == "~" {
			idx++
		}
		if idx < len(args) {
			maxLen, _ = strconv.Atoi(args[idx])
			idx++
		}
	}
	if idx >= len(args) {
		_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
		return
	}
	rawID := args[idx]
	idx++
	if (len(args)-idx) == 0 || (len(args)-idx)%2 != 0 {
		_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
		return
	}
	fields := make(map[string]string, (len(args)-idx)/2)
	for ; idx+1 < len(args); idx += 2 {
		fields[args[idx]] = args[idx+1]
	}

	s.mu.Lock()
	st := s.getOrCreateStreamLocked(key)
	st.seq++
	id := rawID
	if id == "*" {
		id = fmt.Sprintf("%d-0", st.seq)
	}
	st.entries = append(st.entries, miniStreamEntry{id: id, fields: fields})
	if maxLen > 0 && len(st.entries) > maxLen {
		trim := len(st.entries) - maxLen
		st.entries = st.entries[trim:]
		for _, grp := range st.groups {
			grp.nextIdx = max(0, grp.nextIdx-trim)
		}
	}
	s.mu.Unlock()

	_, _ = fmt.Fprintf(conn, "$%d\r\n%s\r\n", len(id), id)
}

func (s *MiniServer) handleXGroup(conn net.Conn, args []string) {
	if len(args) < 5 || !strings.EqualFold(args[1], "CREATE") {
		_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
		return
	}
	key, group, startID := args[2], args[3], args[4]
	mkStream := false
	for _, opt := range args[5:] {
		if strings.EqualFold(opt, "MKSTREAM") {
			mkStream = true
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	st, exists := s.streams[key]
	if !exists {
		if !mkStream {
			_, _ = io.WriteString(conn, "-ERR no such key\r\n")
			return
		}
		st = s.getOrCreateStreamLocked(key)
	}
	if _, dup := st.groups[group]; dup {
		_, _ = io.WriteString(conn, "-BUSYGROUP Consumer Group name already exists\r\n")
		return
	}
	nextIdx := len(st.entries)
	if startID == "0" || startID == "0-0" {
		nextIdx = 0
	}
	st.groups[group] = &miniStreamGroup{
		nextIdx: nextIdx,
		pending: make(map[string]miniPendingEntry),
	}
	_, _ = io.WriteString(conn, "+OK\r\n")
}

func (s *MiniServer) handleXReadGroup(conn net.Conn, args []string) {
	// Expected: XREADGROUP GROUP <group> <consumer> [COUNT <n>] STREAMS <key> >
	if len(args) < 7 || !strings.EqualFold(args[1], "GROUP") {
		_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
		return
	}
	group, consumer := args[2], args[3]
	count := 1
	streamName := ""
	for i := 4; i < len(args); i++ {
		switch strings.ToUpper(args[i]) {
		case "COUNT":
			if i+1 < len(args) {
				if parsed, err := strconv.Atoi(args[i+1]); err == nil && parsed > 0 {
					count = parsed
				}
				i++
			}
		case "STREAMS":
			if i+1 < len(args) {
				streamName = args[i+1]
			}
			i = len(args)
		}
	}
	if streamName == "" {
		_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
		return
	}

	s.mu.Lock()
	st := s.streams[streamName]
	if st == nil || st.groups[group] == nil {
		s.mu.Unlock()
		_, _ = io.WriteString(conn, "-NOGROUP No such consumer group\r\n")
		return
	}
	grp := st.groups[group]
	if grp.nextIdx >= len(st.entries) {
		s.mu.Unlock()
		_, _ = io.WriteString(conn, "*-1\r\n")
		return
	}
	end := min(len(st.entries), grp.nextIdx+count)
	delivered := make([]miniStreamEntry, 0, end-grp.nextIdx)
	now := time.Now()
	for _, entry := range st.entries[grp.nextIdx:end] {
		delivered = append(delivered, miniStreamEntry{
			id:     entry.id,
			fields: maps.Clone(entry.fields),
		})
		grp.pending[entry.id] = miniPendingEntry{
			id:          entry.id,
			consumer:    consumer,
			deliveredAt: now,
		}
	}
	grp.nextIdx = end
	s.mu.Unlock()

	var b strings.Builder
	fmt.Fprintf(&b, "*1\r\n*2\r\n$%d\r\n%s\r\n", len(streamName), streamName)
	writeRESPStreamEntries(&b, delivered)
	_, _ = io.WriteString(conn, b.String())
}

func (s *MiniServer) handleXAutoClaim(conn net.Conn, args []string) {
	// XAUTOCLAIM <key> <group> <consumer> <min-idle-ms> <start> [COUNT <n>]
	if len(args) < 6 {
		_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
		return
	}
	key, group, consumer := args[1], args[2], args[3]
	idleMs, _ := strconv.ParseInt(args[4], 10, 64)
	minIdle := time.Duration(idleMs) * time.Millisecond
	count := 10
	for i := 6; i+1 < len(args); i++ {
		if strings.EqualFold(args[i], "COUNT") {
			if parsed, err := strconv.Atoi(args[i+1]); err == nil && parsed > 0 {
				count = parsed
			}
		}
	}

	s.mu.Lock()
	st := s.streams[key]
	if st == nil || st.groups[group] == nil {
		s.mu.Unlock()
		_, _ = io.WriteString(conn, "-NOGROUP No such consumer group\r\n")
		return
	}
	grp := st.groups[group]
	now := time.Now()
	claimed := make([]miniStreamEntry, 0, count)
	for _, entry := range st.entries {
		pend, ok := grp.pending[entry.id]
		if !ok || now.Sub(pend.deliveredAt) < minIdle {
			continue
		}
		pend.consumer = consumer
		pend.deliveredAt = now
		grp.pending[entry.id] = pend
		claimed = append(claimed, miniStreamEntry{
			id:     entry.id,
			fields: maps.Clone(entry.fields),
		})
		if len(claimed) >= count {
			break
		}
	}
	s.mu.Unlock()

	var b strings.Builder
	b.WriteString("*2\r\n$3\r\n0-0\r\n")
	writeRESPStreamEntries(&b, claimed)
	_, _ = io.WriteString(conn, b.String())
}

func (s *MiniServer) handleXAck(conn net.Conn, args []string) {
	if len(args) < 4 {
		_, _ = io.WriteString(conn, "-ERR wrong args\r\n")
		return
	}
	key, group := args[1], args[2]
	s.mu.Lock()
	st := s.streams[key]
	acked := 0
	if st != nil && st.groups[group] != nil {
		grp := st.groups[group]
		for _, id := range args[3:] {
			if _, ok := grp.pending[id]; ok {
				delete(grp.pending, id)
				acked++
			}
		}
	}
	s.mu.Unlock()
	_, _ = fmt.Fprintf(conn, ":%d\r\n", acked)
}

func writeRESPStreamEntries(b *strings.Builder, entries []miniStreamEntry) {
	fmt.Fprintf(b, "*%d\r\n", len(entries))
	for _, entry := range entries {
		keys := make([]string, 0, len(entry.fields))
		for k := range entry.fields {
			keys = append(keys, k)
		}
		slices.Sort(keys)
		fmt.Fprintf(b, "*2\r\n$%d\r\n%s\r\n*%d\r\n", len(entry.id), entry.id, len(keys)*2)
		for _, k := range keys {
			v := entry.fields[k]
			fmt.Fprintf(b, "$%d\r\n%s\r\n$%d\r\n%s\r\n", len(k), k, len(v), v)
		}
	}
}
