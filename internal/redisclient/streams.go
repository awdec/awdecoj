package redisclient

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
)

const (
	// StreamContest holds highest-priority contest submissions (reserved for V1.1).
	StreamContest = "judge.contest"
	// StreamRealtime holds normal user submission events.
	StreamRealtime = "judge.realtime"
	// StreamRejudge holds background rejudge events.
	StreamRejudge = "judge.rejudge"

	// WorkerConsumerGroup is the shared Redis Streams consumer group for judge workers.
	WorkerConsumerGroup = "judge-workers"
)

// AllJudgeStreams lists judge stream topics ordered from highest to lowest priority.
var AllJudgeStreams = []string{
	StreamContest,
	StreamRealtime,
	StreamRejudge,
}

// StreamMessage represents one entry read or reclaimed from a Redis Stream.
type StreamMessage struct {
	ID     string
	Fields map[string]string
}

// StreamStats summarizes backlog length and pending count for one stream.
type StreamStats struct {
	Stream  string `json:"stream"`
	Length  int64  `json:"length"`
	Pending int64  `json:"pending"`
}

// StreamForPriority maps a queue priority to its Redis Stream topic.
func StreamForPriority(priority string) string {
	switch priority {
	case "contest":
		return StreamContest
	case "rejudge":
		return StreamRejudge
	default:
		return StreamRealtime
	}
}

// XAdd appends a field map to stream using approximate MAXLEN trimming when maxLen > 0.
func (c *Client) XAdd(
	ctx context.Context,
	stream string,
	maxLen int64,
	fields map[string]string,
) (string, error) {
	if len(fields) == 0 {
		return "", fmt.Errorf("xadd requires at least one field")
	}
	conn, reader, err := c.dial(ctx)
	if err != nil {
		return "", err
	}
	defer conn.Close()

	setCtxDeadline(conn, ctx, 2*time.Second)

	args := make([]string, 0, 6+len(fields)*2)
	args = append(args, "XADD", stream)
	if maxLen > 0 {
		args = append(args, "MAXLEN", "~", strconv.FormatInt(maxLen, 10))
	}
	args = append(args, "*")

	keys := make([]string, 0, len(fields))
	for k := range fields {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	for _, k := range keys {
		args = append(args, k, fields[k])
	}

	reply, err := execCommand(conn, reader, args...)
	if err != nil {
		return "", err
	}
	id, ok := reply.(string)
	if !ok {
		return "", fmt.Errorf("unexpected XADD reply %T", reply)
	}
	return id, nil
}

// EnsureStreamGroup idempotently creates consumer group at offset 0 with MKSTREAM.
func (c *Client) EnsureStreamGroup(ctx context.Context, stream, group string) error {
	conn, reader, err := c.dial(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()

	setCtxDeadline(conn, ctx, 2*time.Second)
	_, err = execCommand(conn, reader, "XGROUP", "CREATE", stream, group, "0", "MKSTREAM")
	if err != nil && !strings.Contains(err.Error(), "BUSYGROUP") {
		return err
	}
	return nil
}

// XReadGroup fetches up to count unread messages (`>`) for consumer in group.
func (c *Client) XReadGroup(
	ctx context.Context,
	stream string,
	group string,
	consumer string,
	count int,
) ([]StreamMessage, error) {
	if count <= 0 {
		count = 1
	}
	conn, reader, err := c.dial(ctx)
	if err != nil {
		return nil, err
	}
	defer conn.Close()

	setCtxDeadline(conn, ctx, 2*time.Second)
	reply, err := execCommand(
		conn,
		reader,
		"XREADGROUP",
		"GROUP", group, consumer,
		"COUNT", strconv.Itoa(count),
		"STREAMS", stream, ">",
	)
	if err != nil {
		return nil, err
	}
	if reply == nil {
		return nil, nil
	}

	outer, ok := reply.([]any)
	if !ok || len(outer) == 0 {
		return nil, nil
	}
	streamBlock, ok := outer[0].([]any)
	if !ok || len(streamBlock) < 2 {
		return nil, nil
	}
	return parseStreamEntries(streamBlock[1]), nil
}

// XAutoClaim reclaims pending entries idle for at least minIdle starting from startID.
func (c *Client) XAutoClaim(
	ctx context.Context,
	stream string,
	group string,
	consumer string,
	minIdle time.Duration,
	startID string,
	count int,
) ([]StreamMessage, string, error) {
	if startID == "" {
		startID = "0-0"
	}
	if count <= 0 {
		count = 1
	}
	idleMs := minIdle.Milliseconds()
	if idleMs < 0 {
		idleMs = 0
	}

	conn, reader, err := c.dial(ctx)
	if err != nil {
		return nil, "", err
	}
	defer conn.Close()

	setCtxDeadline(conn, ctx, 2*time.Second)
	reply, err := execCommand(
		conn,
		reader,
		"XAUTOCLAIM",
		stream,
		group,
		consumer,
		strconv.FormatInt(idleMs, 10),
		startID,
		"COUNT",
		strconv.Itoa(count),
	)
	if err != nil {
		return nil, "", err
	}
	arr, ok := reply.([]any)
	if !ok || len(arr) < 2 {
		return nil, "0-0", nil
	}
	nextID, _ := arr[0].(string)
	return parseStreamEntries(arr[1]), nextID, nil
}

// XAck acknowledges processed stream entries in consumer group.
func (c *Client) XAck(ctx context.Context, stream, group string, ids ...string) (int64, error) {
	if len(ids) == 0 {
		return 0, nil
	}
	conn, reader, err := c.dial(ctx)
	if err != nil {
		return 0, err
	}
	defer conn.Close()

	setCtxDeadline(conn, ctx, 2*time.Second)
	args := make([]string, 0, 3+len(ids))
	args = append(args, "XACK", stream, group)
	args = append(args, ids...)
	reply, err := execCommand(conn, reader, args...)
	if err != nil {
		return 0, err
	}
	n, ok := reply.(int64)
	if !ok {
		return 0, fmt.Errorf("unexpected XACK reply %T", reply)
	}
	return n, nil
}

// StreamStats returns XLEN and consumer group pending count (0 when group does not exist yet).
func (c *Client) StreamStats(ctx context.Context, stream, group string) (StreamStats, error) {
	conn, reader, err := c.dial(ctx)
	if err != nil {
		return StreamStats{}, err
	}
	defer conn.Close()

	setCtxDeadline(conn, ctx, 2*time.Second)
	lenReply, err := execCommand(conn, reader, "XLEN", stream)
	if err != nil {
		return StreamStats{}, err
	}
	length, _ := lenReply.(int64)

	var pending int64
	if group != "" {
		pendReply, pendErr := execCommand(conn, reader, "XPENDING", stream, group)
		if pendErr != nil {
			if !strings.Contains(pendErr.Error(), "NOGROUP") {
				return StreamStats{}, pendErr
			}
		} else if arr, ok := pendReply.([]any); ok && len(arr) > 0 {
			pending, _ = arr[0].(int64)
		}
	}

	return StreamStats{
		Stream:  stream,
		Length:  length,
		Pending: pending,
	}, nil
}

func parseStreamEntries(raw any) []StreamMessage {
	rows, ok := raw.([]any)
	if !ok || len(rows) == 0 {
		return nil
	}
	out := make([]StreamMessage, 0, len(rows))
	for _, row := range rows {
		pair, ok := row.([]any)
		if !ok || len(pair) < 2 {
			continue
		}
		id, ok := pair[0].(string)
		if !ok {
			continue
		}
		kvSlice, ok := pair[1].([]any)
		if !ok {
			continue
		}
		fields := make(map[string]string, len(kvSlice)/2)
		for i := 0; i+1 < len(kvSlice); i += 2 {
			k, kOK := kvSlice[i].(string)
			v, vOK := kvSlice[i+1].(string)
			if kOK && vOK {
				fields[k] = v
			}
		}
		out = append(out, StreamMessage{ID: id, Fields: fields})
	}
	return out
}
