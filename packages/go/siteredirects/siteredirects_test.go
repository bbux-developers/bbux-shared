package siteredirects

import (
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func cms(t *testing.T, status *atomic.Int32, body *atomic.Value, hosts *atomic.Value) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != Path {
			t.Errorf("fetched %s", r.URL.Path)
		}
		hosts.Store(r.Host)
		w.WriteHeader(int(status.Load()))
		_, _ = w.Write([]byte(body.Load().(string)))
	}))
	t.Cleanup(srv.Close)
	return srv
}

func setup(t *testing.T, payload string) (*Redirector, http.Handler, *atomic.Int32, *atomic.Value, *atomic.Value) {
	t.Helper()
	var status atomic.Int32
	status.Store(http.StatusOK)
	var body, host atomic.Value
	body.Store(payload)
	host.Store("")
	srv := cms(t, &status, &body, &host)
	rd, err := New(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	site := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("site")) })
	return rd, rd.Middleware(site), &status, &body, &host
}

func get(h http.Handler, method, target string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, target, nil))
	return rec
}

const list = `{"redirects":[
	{"from":"/old","to":"/new","status":301},
	{"from":"/temp","to":"/later","status":302},
	{"from":"/evil","to":"https://evil.example","status":301},
	{"from":"/evil2","to":"//evil.example","status":301},
	{"from":"/_bbux/pages","to":"/x","status":301},
	{"from":"/health","to":"/x","status":301},
	{"from":"/odd","to":"/x","status":307}
]}`

func TestRedirectsKeepQueryAndSendStatus(t *testing.T) {
	_, h, _, _, host := setup(t, list)
	rec := get(h, http.MethodGet, "http://www.site.example/old?utm=1&b=2")
	if rec.Code != 301 || rec.Header().Get("Location") != "/new?utm=1&b=2" || rec.Header().Get("Cache-Control") != "no-cache" {
		t.Fatalf("got %d %v", rec.Code, rec.Header())
	}
	if host.Load() != "www.site.example" {
		t.Fatalf("fetched with Host %q", host.Load())
	}
	if rec := get(h, http.MethodHead, "http://www.site.example/temp"); rec.Code != 302 || rec.Header().Get("Location") != "/later" {
		t.Fatalf("temp = %d %v", rec.Code, rec.Header())
	}
}

func TestOnlyExactOnSitePathsRedirect(t *testing.T) {
	_, h, _, _, _ := setup(t, list)
	for _, target := range []string{"/old/", "/OLD", "/old/child", "/evil", "/evil2", "/_bbux/pages", "/health", "/odd"} {
		if rec := get(h, http.MethodGet, "http://site.example"+target); rec.Code != 200 || rec.Body.String() != "site" {
			t.Errorf("%s = %d %v", target, rec.Code, rec.Header())
		}
	}
	if rec := get(h, http.MethodPost, "http://site.example/old"); rec.Code != 200 {
		t.Errorf("POST redirected: %d", rec.Code)
	}
}

func TestKeepsTheLastGoodListWhenTheCMSFails(t *testing.T) {
	rd, h, status, body, _ := setup(t, list)
	now := time.Unix(1000, 0)
	rd.now = func() time.Time { return now }
	if rec := get(h, http.MethodGet, "http://site.example/old"); rec.Code != 301 {
		t.Fatalf("first = %d", rec.Code)
	}
	status.Store(http.StatusInternalServerError)
	now = now.Add(2 * DefaultTTL)
	get(h, http.MethodGet, "http://site.example/old")
	waitRefreshed(t, rd, "site.example")
	if rec := get(h, http.MethodGet, "http://site.example/old"); rec.Code != 301 {
		t.Fatalf("after a failed refresh = %d", rec.Code)
	}

	status.Store(http.StatusOK)
	body.Store(`{"redirects":[{"from":"/fresh","to":"/new","status":301}]}`)
	now = now.Add(2 * DefaultTTL)
	get(h, http.MethodGet, "http://site.example/old")
	waitRefreshed(t, rd, "site.example")
	if rec := get(h, http.MethodGet, "http://site.example/old"); rec.Code != 200 {
		t.Fatalf("removed redirect still served: %d", rec.Code)
	}
	if rec := get(h, http.MethodGet, "http://site.example/fresh"); rec.Code != 301 {
		t.Fatalf("new redirect = %d", rec.Code)
	}
}

func TestCapsTheHostsItCaches(t *testing.T) {
	rd, h, _, _, _ := setup(t, list)
	for i := range maxHosts + 5 {
		get(h, http.MethodGet, "http://h"+string(rune('a'+i%26))+string(rune('a'+i/26))+".example/old")
	}
	rd.mu.Lock()
	n := len(rd.hosts)
	rd.mu.Unlock()
	if n != maxHosts {
		t.Fatalf("cached %d hosts", n)
	}
}

func TestANewHostStillRedirectsOnceTheCacheIsFull(t *testing.T) {
	rd, h, _, _, _ := setup(t, list)
	for i := range maxHosts {
		get(h, http.MethodGet, "http://bogus"+string(rune('a'+i%26))+string(rune('a'+i/26))+".example/old")
	}
	rec := get(h, http.MethodGet, "http://www.site.example/old")
	if rec.Code != 301 || rec.Header().Get("Location") != "/new" {
		t.Fatalf("a full cache disabled redirects for a new host: %d %v", rec.Code, rec.Header())
	}
	rd.mu.Lock()
	_, kept := rd.hosts["www.site.example"]
	_, evicted := rd.hosts["bogusaa.example"]
	n := len(rd.hosts)
	rd.mu.Unlock()
	if !kept || evicted || n != maxHosts {
		t.Fatalf("kept=%v evicted-oldest=%v n=%d", kept, !evicted, n)
	}
}

func TestHostIsNormalised(t *testing.T) {
	rd, h, _, _, host := setup(t, list)
	for _, target := range []string{"http://WWW.Site.Example:8080/old", "http://www.site.example./old", "http://www.site.example/old"} {
		if rec := get(h, http.MethodGet, target); rec.Code != 301 || rec.Header().Get("Location") != "/new" {
			t.Fatalf("%s = %d %v", target, rec.Code, rec.Header())
		}
	}
	if host.Load() != "www.site.example" {
		t.Fatalf("fetched with Host %q", host.Load())
	}
	rd.mu.Lock()
	n := len(rd.hosts)
	rd.mu.Unlock()
	if n != 1 {
		t.Fatalf("one site cached as %d hosts", n)
	}
}

func TestNewRefusesABadURL(t *testing.T) {
	for _, u := range []string{"", "app.bbux.dev", "ftp://app.bbux.dev"} {
		if _, err := New(u); err == nil {
			t.Errorf("New(%q) accepted", u)
		}
	}
}

func waitRefreshed(t *testing.T, rd *Redirector, host string) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		rd.mu.Lock()
		done := !rd.hosts[host].refreshing
		rd.mu.Unlock()
		if done {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("refresh never finished")
}
