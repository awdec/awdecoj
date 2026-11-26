// Package version holds build metadata shared by the API and worker.
package version

// Version is overridden at build time with -ldflags "-X .../internal/version.Version=...".
var Version = "0.4.0-g4"

// API identifies the HTTP service in logs and health responses.
const API = "modern-oj-api"

// Worker identifies the judge worker in logs.
const Worker = "modern-oj-judge-worker"
