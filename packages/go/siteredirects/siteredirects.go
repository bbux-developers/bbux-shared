// Package siteredirects serves a site's bbux redirects on a site that runs on
// its own Fly app (no bbux-apps runner in front, which serves them on staging).
// It reads GET <bbux-cms>/_bbux/redirects with the request's Host, caches the
// list per host, refreshes it in the background and keeps the last good list
// when bbux-cms doesn't answer.
//
//	redirects, err := siteredirects.New(os.Getenv("BBUX_CMS_URL"))
//	handler := redirects.Middleware(siteRouter)
package siteredirects

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	Path         = "/_bbux/redirects"
	DefaultTTL   = 60 * time.Second
	maxHosts     = 32
	maxBodyBytes = 2 << 20
	fetchTimeout = 5 * time.Second
	retryAfter   = 10 * time.Second
)

type Redirect struct {
	From   string `json:"from"`
	To     string `json:"to"`
	Status int    `json:"status"`
}

type entry struct {
	byFrom     map[string]Redirect
	fetchedAt  time.Time
	refreshing bool
}

type Redirector struct {
	upstream *url.URL
	client   *http.Client
	ttl      time.Duration
	now      func() time.Time

	mu    sync.Mutex
	hosts map[string]*entry
}

func New(upstream string) (*Redirector, error) {
	u, err := url.Parse(upstream)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return nil, errors.New("the bbux-cms URL must be an http(s) base URL, e.g. https://app.bbux.dev")
	}
	u.Path, u.RawPath, u.RawQuery = Path, "", ""
	return &Redirector{
		upstream: u,
		client:   &http.Client{Timeout: fetchTimeout},
		ttl:      DefaultTTL,
		now:      time.Now,
		hosts:    map[string]*entry{},
	}, nil
}

func Reserved(p string) bool {
	return p == "/_bbux" || strings.HasPrefix(p, "/_bbux/") || p == "/health"
}

func onSite(p string) bool {
	return strings.HasPrefix(p, "/") && !strings.HasPrefix(p, "//") && !strings.ContainsAny(p, "\\?#") && !strings.Contains(p, "://")
}

func (rd *Redirector) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if (r.Method == http.MethodGet || r.Method == http.MethodHead) && !Reserved(r.URL.Path) {
			if to, ok := rd.Lookup(r.Context(), r.Host, r.URL.Path); ok {
				target := to.To
				if r.URL.RawQuery != "" {
					target += "?" + r.URL.RawQuery
				}
				w.Header().Set("Location", target)
				w.Header().Set("Cache-Control", "no-cache")
				w.WriteHeader(to.Status)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func (rd *Redirector) Lookup(ctx context.Context, host, path string) (Redirect, bool) {
	host = normalHost(host)
	rd.mu.Lock()
	e, ok := rd.hosts[host]
	if ok && rd.now().Sub(e.fetchedAt) >= rd.ttl && !e.refreshing {
		e.refreshing = true
		go rd.refresh(context.WithoutCancel(ctx), host)
	}
	rd.mu.Unlock()
	if !ok {
		e = rd.refresh(ctx, host)
	}
	rd.mu.Lock()
	r, found := e.byFrom[path]
	rd.mu.Unlock()
	return r, found
}

func normalHost(host string) string {
	host = strings.ToLower(strings.TrimSpace(host))
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	return strings.TrimSuffix(host, ".")
}

func (rd *Redirector) evictOldest() {
	var (
		oldest string
		at     time.Time
	)
	for h, e := range rd.hosts {
		if oldest == "" || e.fetchedAt.Before(at) {
			oldest, at = h, e.fetchedAt
		}
	}
	delete(rd.hosts, oldest)
}

func (rd *Redirector) refresh(ctx context.Context, host string) *entry {
	list, err := rd.fetch(ctx, host)
	rd.mu.Lock()
	defer rd.mu.Unlock()
	e := rd.hosts[host]
	if e == nil {
		if len(rd.hosts) >= maxHosts {
			rd.evictOldest()
		}
		e = &entry{byFrom: map[string]Redirect{}}
		rd.hosts[host] = e
	}
	e.refreshing = false
	if err != nil {
		slog.WarnContext(ctx, "siteredirects: keeping the last redirects", "host", host, "err", err)
		e.fetchedAt = rd.now().Add(retryAfter - rd.ttl)
		return e
	}
	byFrom := make(map[string]Redirect, len(list))
	for _, r := range list {
		if onSite(r.From) && onSite(r.To) && !Reserved(r.From) && r.From != r.To && (r.Status == 301 || r.Status == 302) {
			byFrom[r.From] = r
		}
	}
	e.byFrom, e.fetchedAt = byFrom, rd.now()
	return e
}

func (rd *Redirector) fetch(ctx context.Context, host string) ([]Redirect, error) {
	ctx, cancel := context.WithTimeout(ctx, fetchTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rd.upstream.String(), nil)
	if err != nil {
		return nil, err
	}
	req.Host = host
	req.Header.Set("Accept", "application/json")
	resp, err := rd.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("bbux-cms answered %d", resp.StatusCode)
	}
	var body struct {
		Redirects []Redirect `json:"redirects"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxBodyBytes)).Decode(&body); err != nil {
		return nil, err
	}
	return body.Redirects, nil
}
