package publicread

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const (
	HeaderHost      = "X-Bbux-Public-Host"
	HeaderSig       = "X-Bbux-Public-Sig"
	HeaderClientIP  = "X-Bbux-Client-Ip"
	HeaderClientSig = "X-Bbux-Client-Sig"
	MaxSkew         = 5 * time.Minute

	version     = "v1"
	hostLabel   = "bbux-public-read/v1\n"
	clientLabel = "bbux-client-ip/v1\n"
)

func Sign(token, host string, now time.Time) string {
	return sign(token, hostLabel+host, now)
}

func Verify(token, host, sig string, now time.Time) bool {
	return host != "" && verify(token, hostLabel+host, sig, now)
}

func SignClient(key, host, ip string, now time.Time) string {
	return sign(key, clientLabel+host+"\n"+ip, now)
}

func VerifyClient(key, host, ip, sig string, now time.Time) bool {
	return host != "" && ip != "" && verify(key, clientLabel+host+"\n"+ip, sig, now)
}

func SetClient(h http.Header, key, host, ip string, now time.Time) {
	h.Del(HeaderClientIP)
	h.Del(HeaderClientSig)
	if key == "" || host == "" || ip == "" {
		return
	}
	h.Set(HeaderClientIP, ip)
	h.Set(HeaderClientSig, SignClient(key, host, ip, now))
}

func NormalizeHost(host string) string {
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	return strings.TrimSuffix(strings.ToLower(strings.TrimSpace(host)), ".")
}

func RemoteIP(r *http.Request) string {
	if ip := strings.TrimSpace(r.Header.Get("Fly-Client-IP")); ip != "" {
		return ip
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func sign(key, msg string, now time.Time) string {
	ts := strconv.FormatInt(now.Unix(), 10)
	return version + "." + ts + "." + mac(key, msg, ts)
}

func verify(key, msg, sig string, now time.Time) bool {
	if key == "" || sig == "" {
		return false
	}
	v, rest, ok := strings.Cut(sig, ".")
	if !ok || v != version {
		return false
	}
	ts, got, ok := strings.Cut(rest, ".")
	if !ok {
		return false
	}
	unix, err := strconv.ParseInt(ts, 10, 64)
	if err != nil {
		return false
	}
	if d := now.Sub(time.Unix(unix, 0)); d > MaxSkew || d < -MaxSkew {
		return false
	}
	return hmac.Equal([]byte(got), []byte(mac(key, msg, ts)))
}

func mac(key, msg, ts string) string {
	m := hmac.New(sha256.New, []byte(key))
	m.Write([]byte(msg + "\n" + ts))
	return hex.EncodeToString(m.Sum(nil))
}
