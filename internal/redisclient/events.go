package redisclient

import (
	"context"
	"encoding/json"

	"github.com/google/uuid"
)

// SubmissionEvent is the sanitized status payload broadcast over Redis Pub/Sub and SSE.
type SubmissionEvent struct {
	SubmissionID uuid.UUID `json:"submissionId"`
	Status       string    `json:"status"`
	Verdict      *string   `json:"verdict"`
	PassedCount  int32     `json:"passedCount"`
	TotalCount   int32     `json:"totalCount"`
	CurrentCase  int32     `json:"currentCase"`
	TimeMs       *int32    `json:"timeMs"`
	MemoryKb     *int32    `json:"memoryKb"`
}

func SubmissionChannel(id uuid.UUID) string {
	return "oj:submission:" + id.String()
}

func PublishSubmissionEvent(ctx context.Context, client *Client, event SubmissionEvent) error {
	if client == nil {
		return nil
	}
	payload, err := json.Marshal(event)
	if err != nil {
		return err
	}
	return client.Publish(ctx, SubmissionChannel(event.SubmissionID), string(payload))
}
