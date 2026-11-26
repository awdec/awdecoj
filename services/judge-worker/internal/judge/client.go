// Package judge is a small REST client for criyle/go-judge.
package judge

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
)

// A run response can contain 16 MiB of stdout and 64 KiB of stderr. JSON
// escaping can expand every collected byte to a six-byte \u00xx sequence.
const maxResponseBytes = 6*((16<<20)+(64<<10)) + (1 << 20)

// Status values returned by go-judge.
const (
	StatusAccepted            = "Accepted"
	StatusMemoryLimitExceeded = "Memory Limit Exceeded"
	StatusTimeLimitExceeded   = "Time Limit Exceeded"
	StatusOutputLimitExceeded = "Output Limit Exceeded"
	StatusFileError           = "File Error"
	StatusNonzeroExitStatus   = "Nonzero Exit Status"
	StatusSignalled           = "Signalled"
	StatusDangerousSyscall    = "Dangerous Syscall"
	StatusInternalError       = "Internal Error"
)

type Request struct {
	RequestID string `json:"requestId,omitempty"`
	Cmd       []Cmd  `json:"cmd"`
}

type Cmd struct {
	Args          []string       `json:"args"`
	Env           []string       `json:"env,omitempty"`
	Files         []any          `json:"files,omitempty"`
	CPULimit      int64          `json:"cpuLimit,omitempty"`
	ClockLimit    int64          `json:"clockLimit,omitempty"`
	MemoryLimit   int64          `json:"memoryLimit,omitempty"`
	StackLimit    int64          `json:"stackLimit,omitempty"`
	ProcLimit     int64          `json:"procLimit,omitempty"`
	CopyIn        map[string]any `json:"copyIn,omitempty"`
	CopyOut       []string       `json:"copyOut,omitempty"`
	CopyOutCached []string       `json:"copyOutCached,omitempty"`
	CopyOutMax    int64          `json:"copyOutMax,omitempty"`
}

type MemoryFile struct {
	Content string `json:"content"`
}

type PreparedFile struct {
	FileID string `json:"fileId"`
}

type Collector struct {
	Name string `json:"name"`
	Max  int64  `json:"max"`
}

type Result struct {
	Status     string            `json:"status"`
	Error      string            `json:"error,omitempty"`
	ExitStatus int               `json:"exitStatus"`
	Time       int64             `json:"time"`
	Memory     int64             `json:"memory"`
	RunTime    int64             `json:"runTime"`
	Files      map[string]string `json:"files,omitempty"`
	FileIDs    map[string]string `json:"fileIds,omitempty"`
}

type Client struct {
	baseURL string
	token   string
	http    *http.Client
}

func New(baseURL, token string) *Client {
	return &Client{
		baseURL: strings.TrimRight(baseURL, "/"),
		token:   token,
		http:    &http.Client{},
	}
}

func (c *Client) Run(ctx context.Context, request Request) ([]Result, error) {
	payload, err := json.Marshal(request)
	if err != nil {
		return nil, fmt.Errorf("marshal go-judge request: %w", err)
	}

	httpRequest, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		c.baseURL+"/run",
		bytes.NewReader(payload),
	)
	if err != nil {
		return nil, fmt.Errorf("create go-judge request: %w", err)
	}
	httpRequest.Header.Set("Content-Type", "application/json")
	if c.token != "" {
		httpRequest.Header.Set("Authorization", "Bearer "+c.token)
	}

	response, err := c.http.Do(httpRequest)
	if err != nil {
		return nil, fmt.Errorf("call go-judge: %w", err)
	}
	defer response.Body.Close()

	if response.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(response.Body, 4096))
		return nil, fmt.Errorf("go-judge /run returned HTTP %d: %s", response.StatusCode, strings.TrimSpace(string(body)))
	}

	var results []Result
	decoder := json.NewDecoder(io.LimitReader(response.Body, maxResponseBytes))
	if err := decoder.Decode(&results); err != nil {
		return nil, fmt.Errorf("decode go-judge response: %w", err)
	}
	if len(results) == 0 {
		return nil, fmt.Errorf("go-judge returned no results")
	}
	return results, nil
}

func (c *Client) DeleteFile(ctx context.Context, fileID string) error {
	httpRequest, err := http.NewRequestWithContext(
		ctx,
		http.MethodDelete,
		c.baseURL+"/file/"+fileID,
		nil,
	)
	if err != nil {
		return fmt.Errorf("create go-judge delete request: %w", err)
	}
	if c.token != "" {
		httpRequest.Header.Set("Authorization", "Bearer "+c.token)
	}

	response, err := c.http.Do(httpRequest)
	if err != nil {
		return fmt.Errorf("delete go-judge file: %w", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK && response.StatusCode != http.StatusNotFound {
		body, _ := io.ReadAll(io.LimitReader(response.Body, 2048))
		return fmt.Errorf("go-judge delete returned HTTP %d: %s", response.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

type RunnerConfigInfo struct {
	CgroupControllers      []string `json:"cgroupControllers"`
	CgroupType             int      `json:"cgroupType"`
	Seccomp                bool     `json:"seccomp"`
	MemorySwapLimitEnabled bool     `json:"memorySwapLimitEnabled"`
}

type ConfigInfo struct {
	FixSymlinkEscape bool             `json:"fixSymlinkEscape"`
	RunnerConfig     RunnerConfigInfo `json:"runnerConfig"`
}

func (c *Client) Config(ctx context.Context) (ConfigInfo, error) {
	httpRequest, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/config", nil)
	if err != nil {
		return ConfigInfo{}, fmt.Errorf("create go-judge config request: %w", err)
	}
	if c.token != "" {
		httpRequest.Header.Set("Authorization", "Bearer "+c.token)
	}

	response, err := c.http.Do(httpRequest)
	if err != nil {
		return ConfigInfo{}, fmt.Errorf("call go-judge config: %w", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return ConfigInfo{}, fmt.Errorf("go-judge /config returned HTTP %d", response.StatusCode)
	}

	var info ConfigInfo
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&info); err != nil {
		return ConfigInfo{}, fmt.Errorf("decode go-judge config: %w", err)
	}
	return info, nil
}

type VersionInfo struct {
	BuildVersion string `json:"buildVersion"`
	GoVersion    string `json:"goVersion"`
	OS           string `json:"os"`
	Platform     string `json:"platform"`
}

func (c *Client) Version(ctx context.Context) (VersionInfo, error) {
	httpRequest, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/version", nil)
	if err != nil {
		return VersionInfo{}, fmt.Errorf("create go-judge version request: %w", err)
	}
	if c.token != "" {
		httpRequest.Header.Set("Authorization", "Bearer "+c.token)
	}

	response, err := c.http.Do(httpRequest)
	if err != nil {
		return VersionInfo{}, fmt.Errorf("call go-judge version: %w", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return VersionInfo{}, fmt.Errorf("go-judge /version returned HTTP %d", response.StatusCode)
	}

	var info VersionInfo
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&info); err != nil {
		return VersionInfo{}, fmt.Errorf("decode go-judge version: %w", err)
	}
	return info, nil
}
