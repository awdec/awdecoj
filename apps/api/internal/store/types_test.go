package store

import (
	"encoding/json"
	"strings"
	"testing"
)

// The web frontend and the generated API contract expect lowercase field names
// (date/count/language). Without explicit JSON tags Go falls back to the Go
// field name (Date/Count/Language), which silently breaks the profile heatmap
// and language stats rendering.
func TestUserProfileJSONFieldNames(t *testing.T) {
	heatmapJSON, err := json.Marshal([]UserHeatmapPoint{{Date: "2026-01-15", Count: 3}})
	if err != nil {
		t.Fatalf("marshal heatmap: %v", err)
	}
	heatmap := string(heatmapJSON)
	if !strings.Contains(heatmap, `"date":"2026-01-15"`) || !strings.Contains(heatmap, `"count":3`) {
		t.Fatalf("heatmap JSON field names = %s, want lowercase date/count", heatmap)
	}
	if strings.Contains(heatmap, `"Date"`) || strings.Contains(heatmap, `"Count"`) {
		t.Fatalf("heatmap JSON leaked Go field names: %s", heatmap)
	}

	statsJSON, err := json.Marshal([]UserLanguageStat{{Language: "cpp20", Count: 5}})
	if err != nil {
		t.Fatalf("marshal language stats: %v", err)
	}
	stats := string(statsJSON)
	if !strings.Contains(stats, `"language":"cpp20"`) || !strings.Contains(stats, `"count":5`) {
		t.Fatalf("language stats JSON field names = %s, want lowercase language/count", stats)
	}
	if strings.Contains(stats, `"Language"`) || strings.Contains(stats, `"Count"`) {
		t.Fatalf("language stats JSON leaked Go field names: %s", stats)
	}
}
