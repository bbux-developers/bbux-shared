package httpjson

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestWrite(t *testing.T) {
	w := httptest.NewRecorder()
	Write(w, http.StatusTeapot, map[string]string{"error": "short and stout"})
	if w.Code != http.StatusTeapot {
		t.Fatalf("status = %d", w.Code)
	}
	if ct := w.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("content-type = %q", ct)
	}
	if cc := w.Header().Get("Cache-Control"); cc != "" {
		t.Fatalf("cache-control = %q, want none", cc)
	}
	if got := w.Body.String(); got != "{\"error\":\"short and stout\"}\n" {
		t.Fatalf("body = %q", got)
	}
}

func TestWriteNoStore(t *testing.T) {
	w := httptest.NewRecorder()
	WriteNoStore(w, http.StatusOK, []int{1, 2})
	if w.Code != http.StatusOK || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Content-Type") != "application/json" {
		t.Fatalf("status %d headers %v", w.Code, w.Header())
	}
	if got := w.Body.String(); got != "[1,2]\n" {
		t.Fatalf("body = %q", got)
	}
}
