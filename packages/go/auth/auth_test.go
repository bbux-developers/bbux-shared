package auth

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSelectSender(t *testing.T) {
	// Tier 1: magic-link log wins over everything.
	if got := SelectSender(true, "rk_live_xxx", "from@ex.com", "App"); got == nil {
		t.Fatal("magicLinkLog=true should return a non-nil sender")
	} else if _, ok := got.(LogEmailSender); !ok {
		t.Fatalf("magicLinkLog=true should return LogEmailSender, got %T", got)
	}

	// Tier 2: no log, API key present → Resend.
	if got := SelectSender(false, "rk_live_xxx", "from@ex.com", "App"); got == nil {
		t.Fatal("resend key present should return a non-nil sender")
	} else if _, ok := got.(*ResendEmailSender); !ok {
		t.Fatalf("resend key should return *ResendEmailSender, got %T", got)
	}

	// Tier 3: nothing configured → nil interface (ST built-in). Must be a true
	// nil so callers' cfg.Email == nil check works (no typed-nil trap).
	if got := SelectSender(false, "", "", "App"); got != nil {
		t.Fatalf("no config should return nil EmailSender, got %T", got)
	}
}

func TestLogEmailSender(t *testing.T) {
	// LogEmailSender never errors; it just logs.
	if err := (LogEmailSender{}).SendMagicLink(context.Background(), "a@b.com", "https://link", "123456"); err != nil {
		t.Fatalf("LogEmailSender.SendMagicLink returned error: %v", err)
	}
	// It must satisfy EmailSender.
	var _ EmailSender = LogEmailSender{}
}

func TestNewResendEmailSender_Defaults(t *testing.T) {
	// Empty from → app-scoped Resend dev sender.
	s := NewResendEmailSender("rk", "", "TCMS Codes")
	if s.from != "TCMS Codes <onboarding@resend.dev>" {
		t.Fatalf("default from = %q, want app-scoped resend.dev sender", s.from)
	}
	if s.appName != "TCMS Codes" {
		t.Fatalf("appName = %q, want TCMS Codes", s.appName)
	}
	// Explicit from is preserved verbatim.
	s2 := NewResendEmailSender("rk", "bbux <login@bbux.dev>", "bbux")
	if s2.from != "bbux <login@bbux.dev>" {
		t.Fatalf("explicit from = %q, want preserved", s2.from)
	}
	// It must satisfy EmailSender.
	var _ EmailSender = (*ResendEmailSender)(nil)
}

func TestDerefOr(t *testing.T) {
	if got := derefOr(nil); got != "" {
		t.Fatalf("derefOr(nil) = %q, want empty", got)
	}
	v := "x"
	if got := derefOr(&v); got != "x" {
		t.Fatalf("derefOr(&\"x\") = %q, want x", got)
	}
}

func TestGenericAPIError_HidesDetail(t *testing.T) {
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/auth/signinup/code", nil)
	GenericAPIError(errors.New(`parse ":///secret-key/public": missing protocol scheme`), req, rec)
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", rec.Code)
	}
	if body := rec.Body.String(); strings.Contains(body, "secret-key") || strings.Contains(body, "parse") {
		t.Fatalf("body leaks the error detail: %s", body)
	}
}

func TestSignInEmail(t *testing.T) {
	e := SignInEmail(Brand{Name: "bbux", Color: "#123456", SiteURL: "https://app.bbux.dev"}, "https://app/verify?x=1#abc", "481516")
	if e.Subject != "Your bbux sign-in link" {
		t.Fatalf("subject = %q", e.Subject)
	}
	for _, want := range []string{"Sign in to bbux", `href="https://app/verify?x=1#abc"`, "481516", "background:#123456", "app.bbux.dev"} {
		if !strings.Contains(e.HTML, want) {
			t.Errorf("html missing %q", want)
		}
	}
	for _, want := range []string{"https://app/verify?x=1#abc", "481516"} {
		if !strings.Contains(e.Text, want) {
			t.Errorf("text missing %q", want)
		}
	}
}

func TestWelcomeEmail(t *testing.T) {
	e := WelcomeEmail(Brand{}, Welcome{Name: "Sam", Account: "Acme <Co>", InvitedBy: "Pat", Link: "https://app/verify#l", SignInURL: "https://app.bbux.dev"})
	if e.Subject != "Welcome to Acme <Co> on bbux" {
		t.Fatalf("subject = %q", e.Subject)
	}
	for _, want := range []string{"Welcome to bbux", "Hi Sam,", "Pat added you to Acme &lt;Co&gt; on bbux.", "Sign in to bbux", `href="https://app/verify#l"`, "sign in at https://app.bbux.dev"} {
		if !strings.Contains(e.HTML, want) {
			t.Errorf("html missing %q", want)
		}
	}
	if strings.Contains(e.HTML, "Or enter this code") {
		t.Error("welcome email carries no code")
	}
	if strings.Contains(e.HTML, "<Co>") {
		t.Error("account name is not escaped")
	}
}

func TestWelcomeEmailWithoutInviter(t *testing.T) {
	e := WelcomeEmail(Brand{Name: "bbux"}, Welcome{Link: "https://l"})
	if !strings.Contains(e.Text, "Hi,\n\nYou've been added to bbux.") {
		t.Fatalf("text = %q", e.Text)
	}
}

func TestSendersAreMailers(t *testing.T) {
	var _ Mailer = (*ResendEmailSender)(nil)
	var _ Mailer = LogEmailSender{}
}
