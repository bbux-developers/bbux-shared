package siteproxy

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/bbux-developers/bbux-shared/packages/go/publicread"
)

type seen struct {
	host, path, query, body string
	header                  http.Header
}

func upstream(t *testing.T) (*httptest.Server, *seen) {
	t.Helper()
	got := &seen{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		*got = seen{host: r.Host, path: r.URL.Path, query: r.URL.RawQuery, body: string(b), header: r.Header.Clone()}
		w.Header().Set("Set-Cookie", "sAccessToken=x")
		w.Header().Set("Content-Security-Policy", "default-src 'self'")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	t.Cleanup(srv.Close)
	return srv, got
}

func serve(t *testing.T, h http.Handler, r *http.Request) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	return rec
}

func TestKeepsTheSiteHostAndPath(t *testing.T) {
	srv, got := upstream(t)
	h, err := New(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest(http.MethodGet, "https://psmithplumbing.com.au/_bbux/page?path=%2Fabout", nil)
	rec := serve(t, h, r)
	if rec.Code != http.StatusOK || rec.Body.String() != `{"ok":true}` {
		t.Fatalf("response = %d %q", rec.Code, rec.Body.String())
	}
	if got.host != "psmithplumbing.com.au" || got.path != "/_bbux/page" || got.query != "path=%2Fabout" {
		t.Fatalf("upstream saw host=%q path=%q query=%q", got.host, got.path, got.query)
	}
	if rec.Header().Get("Set-Cookie") != "" {
		t.Fatal("Set-Cookie from bbux-cms must be dropped")
	}
	if rec.Header().Get("Content-Security-Policy") != "default-src 'self'" {
		t.Fatalf("bbux-cms headers must pass through, CSP = %q", rec.Header().Get("Content-Security-Policy"))
	}
}

func TestStripsCredentialsAndForwardingHeaders(t *testing.T) {
	srv, got := upstream(t)
	h, _ := New(srv.URL)
	r := httptest.NewRequest(http.MethodGet, "https://psp.example/_bbux/graphql", nil)
	for k, v := range map[string]string{
		"Cookie": "a=b", "Authorization": "Bearer x", "X-Bbux-Public-Host": "evil.example", "X-Bbux-Public-Sig": "v1.1.x",
		"X-Forwarded-Host": "evil.example", "Forwarded": "host=evil.example", "Fly-Client-Ip": "1.2.3.4", "Via": "1.1 x",
		"X-Real-Ip": "1.2.3.4", "Proxy-Authorization": "Basic x", "Accept": "application/json",
	} {
		r.Header.Set(k, v)
	}
	serve(t, h, r)
	for _, k := range []string{"Cookie", "Authorization", "X-Bbux-Public-Host", "X-Bbux-Public-Sig", "X-Forwarded-Host",
		"Forwarded", "Fly-Client-Ip", "Via", "X-Real-Ip", "Proxy-Authorization"} {
		if v := got.header.Get(k); v != "" {
			t.Errorf("%s reached bbux-cms: %q", k, v)
		}
	}
	if got.header.Get("Accept") != "application/json" {
		t.Error("ordinary headers must pass through")
	}
}

func TestEditorAPIKeepsAuthorizationAndBody(t *testing.T) {
	srv, got := upstream(t)
	h, _ := New(srv.URL)
	r := httptest.NewRequest(http.MethodPut, "https://psp.example/_bbux/edit/api/page", strings.NewReader(`{"path":"/"}`))
	r.Header.Set("Authorization", "Bearer bbux_set_x")
	serve(t, h, r)
	if got.header.Get("Authorization") != "Bearer bbux_set_x" || got.body != `{"path":"/"}` {
		t.Fatalf("editor call = auth %q body %q", got.header.Get("Authorization"), got.body)
	}

	r = httptest.NewRequest(http.MethodGet, "https://psp.example/_bbux/edit/../graphql", nil)
	r.URL.Path = "/_bbux/edit/../graphql"
	r.Header.Set("Authorization", "Bearer x")
	serve(t, h, r)
	if got.header.Get("Authorization") != "" {
		t.Fatal("a dot-dot path must not carry Authorization")
	}
}

func TestUnreachableIsA502(t *testing.T) {
	h, _ := New("http://127.0.0.1:1")
	rec := serve(t, h, httptest.NewRequest(http.MethodGet, "https://psp.example/_bbux/graphql", nil))
	if rec.Code != http.StatusBadGateway || !strings.Contains(rec.Body.String(), "bbux content is unavailable") ||
		rec.Header().Get("Content-Type") != "application/json" {
		t.Fatalf("graphql = %d %q %q", rec.Code, rec.Header().Get("Content-Type"), rec.Body.String())
	}
	rec = serve(t, h, httptest.NewRequest(http.MethodGet, "https://psp.example/_bbux/page?path=/", nil))
	if rec.Code != http.StatusBadGateway || !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/plain") {
		t.Fatalf("page = %d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
}

func TestRejectsABadUpstream(t *testing.T) {
	for _, u := range []string{"", "app.bbux.dev", "ftp://app.bbux.dev"} {
		if _, err := New(u); err == nil {
			t.Errorf("New(%q) must fail", u)
		}
	}
}

func TestSignsTheVisitorIPWithTheSiteKey(t *testing.T) {
	srv, got := upstream(t)
	now := time.Unix(1_800_000_000, 0)
	h, _ := New(srv.URL, WithSiteKey("site-key"), func(o *options) { o.now = func() time.Time { return now } })
	r := httptest.NewRequest(http.MethodPost, "https://PSP.example/_bbux/forms/contact", nil)
	r.Header.Set("Fly-Client-Ip", "203.0.113.9")
	r.Header.Set(publicread.HeaderClientIP, "6.6.6.6")
	r.Header.Set(publicread.HeaderClientSig, "forged")
	serve(t, h, r)
	ip, sig := got.header.Get(publicread.HeaderClientIP), got.header.Get(publicread.HeaderClientSig)
	if ip != "203.0.113.9" || !publicread.VerifyClient("site-key", "psp.example", ip, sig, now) {
		t.Fatalf("upstream saw ip=%q sig=%q", ip, sig)
	}
}

func TestWithoutASiteKeyNoVisitorIPIsSent(t *testing.T) {
	srv, got := upstream(t)
	h, _ := New(srv.URL)
	r := httptest.NewRequest(http.MethodPost, "https://psp.example/_bbux/forms/contact", nil)
	r.Header.Set(publicread.HeaderClientIP, "6.6.6.6")
	r.Header.Set(publicread.HeaderClientSig, "forged")
	serve(t, h, r)
	if got.header.Get(publicread.HeaderClientIP) != "" || got.header.Get(publicread.HeaderClientSig) != "" {
		t.Fatalf("a visitor-sent IP header reached bbux-cms: %v", got.header)
	}
}
