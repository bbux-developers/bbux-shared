// The wire header is the W3C `traceparent`
// (https://www.w3.org/TR/trace-context/):
//
//	traceparent: 00-<trace-id 32 hex>-<parent-id 16 hex>-<flags 2 hex>
package reqid

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"log/slog"
	"net/http"
	"strings"
)

const (
	Header         = "traceparent"
	ResponseHeader = "X-Request-Id"
	LogKey         = "request_id"
)

type ID struct {
	Trace [16]byte
	Span  [8]byte
	Flags byte
}

func New() ID {
	var id ID
	_, _ = rand.Read(id.Trace[:])
	_, _ = rand.Read(id.Span[:])
	id.Flags = 0x01
	return id
}

func (id ID) Child() ID {
	c := id
	_, _ = rand.Read(c.Span[:])
	return c
}

func (id ID) TraceID() string { return hex.EncodeToString(id.Trace[:]) }

func (id ID) String() string {
	return "00-" + hex.EncodeToString(id.Trace[:]) + "-" + hex.EncodeToString(id.Span[:]) + "-" + hex.EncodeToString([]byte{id.Flags})
}

func allZero(b []byte) bool {
	for _, c := range b {
		if c != 0 {
			return false
		}
	}
	return true
}

func isLowerHex(s string) bool {
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c < '0' || c > '9') && (c < 'a' || c > 'f') {
			return false
		}
	}
	return true
}

// Parse reads a traceparent value. Per the spec a future version may append
// fields after the flags; version 00 must be exactly 55 chars.
func Parse(h string) (ID, bool) {
	var id ID
	h = strings.TrimSpace(h)
	if len(h) < 55 || !isLowerHex(h[:2]) || h[2] != '-' || h[35] != '-' || h[52] != '-' {
		return id, false
	}
	ver := h[:2]
	if ver == "ff" || (ver == "00" && len(h) != 55) || (len(h) > 55 && h[55] != '-') {
		return id, false
	}
	trace, span, flags := h[3:35], h[36:52], h[53:55]
	if !isLowerHex(trace) || !isLowerHex(span) || !isLowerHex(flags) {
		return id, false
	}
	_, _ = hex.Decode(id.Trace[:], []byte(trace))
	_, _ = hex.Decode(id.Span[:], []byte(span))
	var f [1]byte
	_, _ = hex.Decode(f[:], []byte(flags))
	id.Flags = f[0]
	if allZero(id.Trace[:]) || allZero(id.Span[:]) {
		return ID{}, false
	}
	return id, true
}

func ValidTraceID(s string) bool {
	if len(s) != 32 || !isLowerHex(s) {
		return false
	}
	return strings.Trim(s, "0") != ""
}

type ctxKey struct{}

func With(ctx context.Context, id ID) context.Context { return context.WithValue(ctx, ctxKey{}, id) }

func From(ctx context.Context) (ID, bool) {
	if ctx == nil {
		return ID{}, false
	}
	id, ok := ctx.Value(ctxKey{}).(ID)
	return id, ok
}

func TraceID(ctx context.Context) string {
	if id, ok := From(ctx); ok {
		return id.TraceID()
	}
	return ""
}

func FromRequest(r *http.Request) ID {
	if in, ok := Parse(r.Header.Get(Header)); ok {
		return in.Child()
	}
	return New()
}

func Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := FromRequest(r)
		r.Header.Set(Header, id.String())
		w.Header().Set(ResponseHeader, id.TraceID())
		next.ServeHTTP(w, r.WithContext(With(r.Context(), id)))
	})
}

func Inject(ctx context.Context, req *http.Request) {
	id, ok := From(ctx)
	if !ok {
		id = New()
	} else {
		id = id.Child()
	}
	req.Header.Set(Header, id.String())
}

func Handler(next slog.Handler) slog.Handler { return &handler{next: next} }

type handler struct{ next slog.Handler }

func (h *handler) Enabled(ctx context.Context, l slog.Level) bool { return h.next.Enabled(ctx, l) }

func (h *handler) Handle(ctx context.Context, r slog.Record) error {
	if t := TraceID(ctx); t != "" {
		r = r.Clone()
		r.AddAttrs(slog.String(LogKey, t))
	}
	return h.next.Handle(ctx, r)
}

func (h *handler) WithAttrs(as []slog.Attr) slog.Handler { return &handler{next: h.next.WithAttrs(as)} }
func (h *handler) WithGroup(n string) slog.Handler       { return &handler{next: h.next.WithGroup(n)} }
