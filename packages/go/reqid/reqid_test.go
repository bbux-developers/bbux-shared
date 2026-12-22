package reqid

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
)

const sample = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"

func TestParseValid(t *testing.T) {
	id, ok := Parse(sample)
	if !ok {
		t.Fatal("valid traceparent rejected")
	}
	if id.TraceID() != "4bf92f3577b34da6a3ce929d0e0e4736" || id.String() != sample {
		t.Fatalf("round trip: %s / %s", id.TraceID(), id.String())
	}
}

func TestParseRejects(t *testing.T) {
	for _, h := range []string{
		"",
		"garbage",
		"00-00000000000000000000000000000000-00f067aa0ba902b7-01",
		"00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01",
		"ff-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
		"00-4BF92F3577B34DA6A3CE929D0E0E4736-00f067aa0ba902b7-01",
		"00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01-extra",
		"00-4bf92f3577b34da6a3ce929d0e0e473-600f067aa0ba902b7-01",
	} {
		if _, ok := Parse(h); ok {
			t.Errorf("accepted %q", h)
		}
	}
	if _, ok := Parse("01-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01-abc"); !ok {
		t.Error("future version with extra fields rejected")
	}
}

func TestChildKeepsTrace(t *testing.T) {
	id := New()
	c := id.Child()
	if c.TraceID() != id.TraceID() || c.Span == id.Span {
		t.Fatal("child must keep the trace and change the span")
	}
	if !ValidTraceID(id.TraceID()) || ValidTraceID("abc") || ValidTraceID("00000000000000000000000000000000") {
		t.Fatal("ValidTraceID")
	}
}

func TestMiddlewareKeepsIncomingTrace(t *testing.T) {
	var got ID
	var inbound string
	h := Middleware(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		got, _ = From(r.Context())
		inbound = r.Header.Get(Header)
	}))
	req := httptest.NewRequest("GET", "/", nil)
	req.Header.Set(Header, sample)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if got.TraceID() != "4bf92f3577b34da6a3ce929d0e0e4736" {
		t.Fatalf("trace not kept: %s", got.TraceID())
	}
	if inbound == sample || inbound != got.String() {
		t.Fatalf("inbound header should be this hop's span: %s", inbound)
	}
	if w.Header().Get(ResponseHeader) != got.TraceID() {
		t.Fatal("response echo missing")
	}
	req = httptest.NewRequest("GET", "/", nil)
	req.Header.Set(Header, "nope")
	h.ServeHTTP(httptest.NewRecorder(), req)
	if got.TraceID() == "4bf92f3577b34da6a3ce929d0e0e4736" || !ValidTraceID(got.TraceID()) {
		t.Fatal("invalid header should start a new trace")
	}
}

func TestInject(t *testing.T) {
	id := New()
	req := httptest.NewRequest("GET", "/", nil)
	Inject(With(context.Background(), id), req)
	out, ok := Parse(req.Header.Get(Header))
	if !ok || out.TraceID() != id.TraceID() || out.Span == id.Span {
		t.Fatalf("inject: %v %s", ok, req.Header.Get(Header))
	}
	req = httptest.NewRequest("GET", "/", nil)
	Inject(context.Background(), req)
	if _, ok := Parse(req.Header.Get(Header)); !ok {
		t.Fatal("inject without ctx id must still send a valid header")
	}
}

func TestSlogHandlerAddsRequestID(t *testing.T) {
	var buf bytes.Buffer
	log := slog.New(Handler(slog.NewJSONHandler(&buf, nil)))
	id := New()
	log.InfoContext(With(context.Background(), id), "hello", "k", 1)
	log.Info("no ctx")
	lines := bytes.Split(bytes.TrimSpace(buf.Bytes()), []byte("\n"))
	var first, second map[string]any
	_ = json.Unmarshal(lines[0], &first)
	_ = json.Unmarshal(lines[1], &second)
	if first[LogKey] != id.TraceID() {
		t.Fatalf("request_id missing: %v", first)
	}
	if _, ok := second[LogKey]; ok {
		t.Fatal("no ctx → no request_id")
	}
}
