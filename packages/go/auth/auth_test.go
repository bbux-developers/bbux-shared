package auth

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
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
	e, err := SignInEmail(Brand{Name: "bbux", SiteURL: "https://app.bbux.dev", AssetBase: "https://app.bbux.dev/email", Theme: ThemeRed}, "https://app/auth/verify?x=1#abc", "481516", 15*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if e.Subject != "481516 is your bbux sign-in code" {
		t.Fatalf("subject = %q", e.Subject)
	}
	for _, want := range []string{"Your bbux sign-in code", `href="https://app/auth/verify?x=1#abc"`, ">481516</span>", "background:#ef4444", "color:#ffffff", "https://app.bbux.dev/email/bbux-mark-red.png", ">app.bbux.dev</a>", "expire in 15 minutes", ">BBUX</td>"} {
		if !strings.Contains(e.HTML, want) {
			t.Errorf("html missing %q", want)
		}
	}
	if strings.Contains(e.HTML, "ZgotmplZ") {
		t.Error("template escaper rejected a value")
	}
	for _, want := range []string{"Your code: 481516", "Sign in to bbux: https://app/auth/verify?x=1#abc", "bbux, https://app.bbux.dev"} {
		if !strings.Contains(e.Text, want) {
			t.Errorf("text missing %q:\n%s", want, e.Text)
		}
	}
}

func TestEmailOutlinesAreBackgroundsSoOutlookDarkModeDarkensThem(t *testing.T) {
	e, err := SignInEmail(Brand{Theme: ThemeRed}, "l", "1", 0)
	if err != nil {
		t.Fatal(err)
	}
	if n := strings.Count(e.HTML, `class="edge" bgcolor="#e5e5e5"`); n != 3 {
		t.Errorf("edges drawn as backgrounds = %d, want 3 (card, code box, divider)", n)
	}
	for _, banned := range []string{"border:1px", "border-top:1px", "border-bottom:1px"} {
		if strings.Contains(e.HTML, banned) {
			t.Errorf("html has a CSS %q, which Outlook dark mode keeps light", banned)
		}
	}
}

func TestEmailHeaderIsAnImageSoOutlookDarkModeKeepsItBlack(t *testing.T) {
	e, err := SignInEmail(Brand{Theme: ThemeRed}, "l", "1", 0)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(e.HTML, `class="pad hdr" bgcolor="#0b0b0c" style="background:#0b0b0c;background-image:linear-gradient(#0b0b0c,#0b0b0c);`) {
		t.Error("header must paint its black as a background image, which Outlook dark mode does not recolour")
	}
}

func TestYellowTheme(t *testing.T) {
	e, err := SignInEmail(Brand{AssetBase: "http://localhost:3000/email", Theme: ThemeYellow}, "l", "1", 0)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"background:#eab308", "color:#1c1300", "/email/bbux-mark.png", "expire shortly"} {
		if !strings.Contains(e.HTML, want) {
			t.Errorf("html missing %q", want)
		}
	}
}

func TestInvitationEmail(t *testing.T) {
	e, err := InvitationEmail(Brand{SiteURL: "https://app.bbux.dev"}, Invitation{To: "sam@example.com", Account: "Acme <Co>", InvitedBy: "Pat & Co", As: "an Editor", Link: "https://app/verify#l", Lifetime: 15 * time.Minute})
	if err != nil {
		t.Fatal(err)
	}
	if e.Subject != "Pat & Co invited you to Acme <Co> on bbux" {
		t.Fatalf("subject = %q", e.Subject)
	}
	for _, want := range []string{"You&#39;re invited to Acme &lt;Co&gt;", "<strong>Pat &amp; Co</strong> added you to <strong>Acme &lt;Co&gt;</strong> on bbux as an Editor.", ">Open bbux</a>", `href="https://app/verify#l"`, "sam@example.com. The button works for 15 minutes. After that, sign in at app.bbux.dev"} {
		if !strings.Contains(e.HTML, want) {
			t.Errorf("html missing %q", want)
		}
	}
	if strings.Contains(e.HTML, "Your code") || strings.Contains(e.HTML, "Select the code") {
		t.Error("invitation carries no code block")
	}
	if !strings.Contains(e.Text, "Pat & Co added you to Acme <Co> on bbux as an Editor.") {
		t.Errorf("text = %q", e.Text)
	}
}

func TestInvitationWithoutInviterOrAccount(t *testing.T) {
	e, err := InvitationEmail(Brand{}, Invitation{To: "x@example.com", Link: "https://l"})
	if err != nil {
		t.Fatal(err)
	}
	if e.Subject != "You're invited to bbux" || !strings.Contains(e.Text, "You've been added to bbux. Open bbux") {
		t.Fatalf("subject %q text %q", e.Subject, e.Text)
	}
}

func TestSendersAreMailers(t *testing.T) {
	var _ Mailer = (*ResendEmailSender)(nil)
	var _ Mailer = LogEmailSender{}
	var _ SignInSender = (*ResendEmailSender)(nil)
}

func TestWriteEmailPreviews(t *testing.T) {
	dir := os.Getenv("EMAIL_PREVIEW_DIR")
	if dir == "" {
		t.Skip("EMAIL_PREVIEW_DIR not set")
	}
	asset := os.Getenv("EMAIL_PREVIEW_ASSETS")
	for name, theme := range map[string]Theme{"red": ThemeRed, "yellow": ThemeYellow} {
		b := Brand{SiteURL: "https://app.bbux.dev", AssetBase: asset, Theme: theme}
		in, err := SignInEmail(b, "https://app.bbux.dev/auth/verify?preAuthSessionId=example#link", "483921", 15*time.Minute)
		if err != nil {
			t.Fatal(err)
		}
		inv, err := InvitationEmail(b, Invitation{To: "ben@example.com", Account: "Pete Smith Plumbing", InvitedBy: "Matt Blackburn", As: "an Editor", Link: "https://app.bbux.dev/auth/verify?preAuthSessionId=example#link", Lifetime: 15 * time.Minute})
		if err != nil {
			t.Fatal(err)
		}
		for file, e := range map[string]Email{"sign-in-" + name: in, "invitation-" + name: inv} {
			if err := os.WriteFile(filepath.Join(dir, file+".html"), []byte(e.HTML), 0o644); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, file+".txt"), []byte(e.Subject+"\n\n"+e.Text), 0o644); err != nil {
				t.Fatal(err)
			}
		}
	}
}

func TestResendRequestCarriesFromNameAndReplyTo(t *testing.T) {
	s := NewResendEmailSender("rk", "bbux <login@bbux.dev>", "bbux")
	plain := s.request("a@example.com", Email{Subject: "s"})
	if plain.From != "bbux <login@bbux.dev>" || plain.ReplyTo != nil {
		t.Fatalf("plain request = %+v", plain)
	}
	got := s.request("a@example.com", Email{Subject: "s", FromName: "Acme Website", ReplyTo: "Ada <ada@example.com>"})
	if got.From != `"Acme Website" <login@bbux.dev>` {
		t.Fatalf("from = %q, want the template's name on the verified address", got.From)
	}
	if len(got.ReplyTo) != 1 || got.ReplyTo[0] != "ada@example.com" {
		t.Fatalf("reply_to = %v", got.ReplyTo)
	}
	if bad := s.request("a@example.com", Email{ReplyTo: "not an address"}); bad.ReplyTo != nil {
		t.Fatalf("an invalid reply-to is dropped, got %v", bad.ReplyTo)
	}
}
