// Package siteproxy lets a site that runs on its own Fly app (a bbux prod
// deployment with no bbux-apps runner in front) answer /_bbux/* the way the
// runner does on staging: public read (/_bbux/page, /_bbux/region,
// /_bbux/graphql, /_bbux/media/…) and the site editor (/_bbux/edit/…).
//
//	browser ── https://<site host>/_bbux/… ──▶ site server ── siteproxy ──▶ https://app.bbux.dev/_bbux/…
//	                                                          Host: <site host> (kept)
//
// bbux-cms finds the deployment from the request's Host, so the proxy keeps
// it; Fly routes the connection to app.bbux.dev by TLS SNI, not Host. Like the
// runner it drops cookies, forwarding and X-Bbux-* headers on the way in
// (Authorization only reaches /_bbux/edit/) and every Set-Cookie on the way out.
//
// Mount it before the site's own middleware so bbux-cms' headers (CSP,
// framing) reach the browser untouched:
//
//	bbux, err := siteproxy.New(os.Getenv("BBUX_CMS_URL"), siteproxy.WithSiteKey(os.Getenv(siteproxy.SiteKeyEnv)))
//	mux.Handle(siteproxy.Prefix, bbux)
//
// With a site key (the deployment's, from its Settings in bbux) the proxy
// also signs the visitor's IP, so form rate limits and spam checks see the
// visitor rather than this server. Without one bbux sees this server's IP.
package siteproxy

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strings"
	"time"

	"github.com/bbux-developers/bbux-shared/packages/go/publicread"
)

const (
	Prefix        = "/_bbux/"
	DefaultCMSURL = "https://app.bbux.dev"
	SiteKeyEnv    = "BBUX_SITE_KEY"

	editPrefix     = Prefix + "edit/"
	unavailableMsg = "bbux content is unavailable right now: bbux-cms didn't answer. Try again in a moment."
)

type Option func(*options)

type options struct {
	siteKey string
	now     func() time.Time
}

func WithSiteKey(key string) Option {
	return func(o *options) { o.siteKey = strings.TrimSpace(key) }
}

// New returns a handler that proxies every request it gets to upstream (the
// bbux-cms base URL), keeping the path, query and Host.
func New(upstream string, opts ...Option) (http.Handler, error) {
	o := options{now: time.Now}
	for _, opt := range opts {
		opt(&o)
	}
	u, err := url.Parse(upstream)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return nil, errors.New("the bbux-cms URL must be an http(s) base URL, e.g. " + DefaultCMSURL)
	}
	u.Path, u.RawPath, u.RawQuery = "", "", ""
	return &httputil.ReverseProxy{
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.SetURL(u)
			pr.Out.Host = pr.In.Host
			h := pr.Out.Header
			for k := range h {
				lk := strings.ToLower(k)
				if strings.HasPrefix(lk, "x-bbux-") || strings.HasPrefix(lk, "fly-") || strings.HasPrefix(lk, "x-forwarded-") {
					h.Del(k)
				}
			}
			for _, k := range []string{"Cookie", "Proxy-Authorization", "Forwarded", "X-Real-Ip", "Via"} {
				h.Del(k)
			}
			if !forwardsAuthorization(pr.In.URL.Path) {
				h.Del("Authorization")
			}
			publicread.SetClient(h, o.siteKey, publicread.NormalizeHost(pr.In.Host), publicread.RemoteIP(pr.In), o.now())
		},
		Transport: &http.Transport{
			DialContext:           (&net.Dialer{Timeout: 10 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
			TLSHandshakeTimeout:   10 * time.Second,
			ResponseHeaderTimeout: 60 * time.Second,
			MaxIdleConnsPerHost:   16,
			IdleConnTimeout:       90 * time.Second,
			ForceAttemptHTTP2:     true,
		},
		ModifyResponse: func(resp *http.Response) error {
			resp.Header.Del("Set-Cookie")
			return nil
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			if r.Context().Err() != nil {
				return
			}
			slog.WarnContext(r.Context(), "bbux-cms proxy error", "host", r.Host, "path", r.URL.Path, "error", err)
			unavailable(w, r)
		},
	}, nil
}

func forwardsAuthorization(p string) bool {
	return strings.HasPrefix(p, editPrefix) && !strings.Contains(p, "..")
}

func unavailable(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.URL.Path == Prefix+"graphql" {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadGateway)
		_ = json.NewEncoder(w).Encode(map[string]any{"errors": []map[string]string{{"message": unavailableMsg}}})
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(http.StatusBadGateway)
	_, _ = w.Write([]byte(unavailableMsg + "\n"))
}
