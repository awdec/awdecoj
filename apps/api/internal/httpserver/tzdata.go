package httpserver

// Embed IANA rules because the minimal Alpine API image intentionally has no OS tzdata package.
import _ "time/tzdata"
