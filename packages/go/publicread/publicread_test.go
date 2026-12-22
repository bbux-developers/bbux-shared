package publicread

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

const tok = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

func TestSignVerify(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	sig := Sign(tok, "portfolio.staging.bbux.dev", now)
	if !Verify(tok, "portfolio.staging.bbux.dev", sig, now) {
		t.Fatal("a fresh signature must verify")
	}
	if !Verify(tok, "portfolio.staging.bbux.dev", sig, now.Add(MaxSkew)) {
		t.Fatal("within the skew window must verify")
	}
	cases := map[string]bool{
		"other host":  Verify(tok, "other.staging.bbux.dev", sig, now),
		"other token": Verify(tok+"x", "portfolio.staging.bbux.dev", sig, now),
		"no token":    Verify("", "portfolio.staging.bbux.dev", Sign("", "portfolio.staging.bbux.dev", now), now),
		"stale":       Verify(tok, "portfolio.staging.bbux.dev", sig, now.Add(MaxSkew+time.Second)),
		"future":      Verify(tok, "portfolio.staging.bbux.dev", sig, now.Add(-MaxSkew-time.Second)),
		"empty sig":   Verify(tok, "portfolio.staging.bbux.dev", "", now),
		"garbage":     Verify(tok, "portfolio.staging.bbux.dev", "v1.x.y", now),
		"bad version": Verify(tok, "portfolio.staging.bbux.dev", "v2"+sig[2:], now),
	}
	for name, ok := range cases {
		if ok {
			t.Errorf("%s: must not verify", name)
		}
	}
}

func TestHostSignatureStaysCompatible(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	if got, want := Sign(tok, "a.example", now), "v1.1800000000."+mac(tok, hostLabel+"a.example", "1800000000"); got != want {
		t.Fatalf("Sign = %q, want %q", got, want)
	}
}

func TestClientSignature(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	host, ip := "psp.example", "203.0.113.9"
	sig := SignClient(tok, host, ip, now)
	if !VerifyClient(tok, host, ip, sig, now) {
		t.Fatal("a fresh client signature must verify")
	}
	cases := map[string]bool{
		"other ip":        VerifyClient(tok, host, "203.0.113.10", sig, now),
		"other host":      VerifyClient(tok, "other.example", ip, sig, now),
		"other key":       VerifyClient(tok+"x", host, ip, sig, now),
		"stale":           VerifyClient(tok, host, ip, sig, now.Add(MaxSkew+time.Second)),
		"empty ip":        VerifyClient(tok, host, "", SignClient(tok, host, "", now), now),
		"host sig reused": VerifyClient(tok, host, ip, Sign(tok, host+"\n"+ip, now), now),
		"client as host":  Verify(tok, host+"\n"+ip, sig, now),
	}
	for name, ok := range cases {
		if ok {
			t.Errorf("%s: must not verify", name)
		}
	}
}

func TestSetClientReplacesWhatTheVisitorSent(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	h := http.Header{}
	h.Set(HeaderClientIP, "6.6.6.6")
	h.Set(HeaderClientSig, "forged")
	SetClient(h, tok, "psp.example", "203.0.113.9", now)
	if h.Get(HeaderClientIP) != "203.0.113.9" || !VerifyClient(tok, "psp.example", "203.0.113.9", h.Get(HeaderClientSig), now) {
		t.Fatalf("headers = %v", h)
	}
	SetClient(h, "", "psp.example", "203.0.113.9", now)
	if h.Get(HeaderClientIP) != "" || h.Get(HeaderClientSig) != "" {
		t.Fatalf("no key must clear the headers, got %v", h)
	}
}

func TestRemoteIP(t *testing.T) {
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.RemoteAddr = "10.0.0.1:5555"
	if got := RemoteIP(r); got != "10.0.0.1" {
		t.Fatalf("RemoteIP = %q", got)
	}
	r.Header.Set("Fly-Client-IP", "203.0.113.9")
	if got := RemoteIP(r); got != "203.0.113.9" {
		t.Fatalf("RemoteIP with Fly-Client-IP = %q", got)
	}
}

func TestNormalizeHost(t *testing.T) {
	for in, want := range map[string]string{"PSP.Example:443": "psp.example", "psp.example.": "psp.example", " a.b ": "a.b"} {
		if got := NormalizeHost(in); got != want {
			t.Errorf("NormalizeHost(%q) = %q, want %q", in, got, want)
		}
	}
}
