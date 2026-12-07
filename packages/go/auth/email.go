package auth

import (
	"context"
	"fmt"
	"html"
	"log/slog"
	"strings"

	"github.com/supertokens/supertokens-golang/recipe/passwordless"
)

type Brand struct {
	Name    string
	Color   string
	SiteURL string
}

func (b Brand) withDefaults() Brand {
	if b.Name == "" {
		b.Name = "bbux"
	}
	if b.Color == "" {
		b.Color = "#ef4444"
	}
	return b
}

type Email struct {
	Subject string
	HTML    string
	Text    string
}

type Mailer interface {
	Send(ctx context.Context, to string, e Email) error
}

type Message struct {
	Preheader   string
	Heading     string
	Paragraphs  []string
	ButtonLabel string
	ButtonURL   string
	Code        string
	Footer      string
}

func SignInEmail(b Brand, link, code string) Email {
	b = b.withDefaults()
	return Render(b, "Your "+b.Name+" sign-in link", Message{
		Preheader:   "Your sign-in code is " + code,
		Heading:     "Sign in to " + b.Name,
		Paragraphs:  []string{"Use the button to continue signing in, or enter the code on the sign-in screen."},
		ButtonLabel: "Continue signing in",
		ButtonURL:   link,
		Code:        code,
		Footer:      "This link and code expire shortly. If you didn't ask to sign in, you can ignore this email.",
	})
}

type Welcome struct {
	Name      string
	Account   string
	InvitedBy string
	Link      string
	SignInURL string
}

func WelcomeEmail(b Brand, w Welcome) Email {
	b = b.withDefaults()
	where := b.Name
	if w.Account != "" {
		where = w.Account + " on " + b.Name
	}
	greeting := "Hi,"
	if w.Name != "" {
		greeting = "Hi " + w.Name + ","
	}
	added := "You've been added to " + where + "."
	if w.InvitedBy != "" {
		added = w.InvitedBy + " added you to " + where + "."
	}
	paragraphs := []string{greeting, added, "Use the button to sign in. There's no password: each time you sign in, we email you a link and a code."}
	footer := "The button works for a short while."
	if w.SignInURL != "" {
		footer += " After that, sign in at " + w.SignInURL + " with this email address."
	}
	return Render(b, "Welcome to "+where, Message{
		Preheader:   added,
		Heading:     "Welcome to " + b.Name,
		Paragraphs:  paragraphs,
		ButtonLabel: "Sign in to " + b.Name,
		ButtonURL:   w.Link,
		Footer:      footer,
	})
}

func Render(b Brand, subject string, m Message) Email {
	b = b.withDefaults()
	esc := html.EscapeString
	var h strings.Builder
	h.WriteString(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>`)
	h.WriteString(esc(subject))
	h.WriteString(`</title></head><body style="margin:0;padding:0;background:#f4f4f5;">`)
	if m.Preheader != "" {
		fmt.Fprintf(&h, `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">%s</div>`, esc(m.Preheader))
	}
	h.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;"><tr><td align="center">`)
	h.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">`)
	fmt.Fprintf(&h, `<tr><td style="padding:0 4px 16px;font-size:20px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:%s;">%s</td></tr>`, esc(b.Color), esc(b.Name))
	h.WriteString(`<tr><td style="background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;padding:32px;">`)
	fmt.Fprintf(&h, `<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#18181b;">%s</h1>`, esc(m.Heading))
	for _, p := range m.Paragraphs {
		fmt.Fprintf(&h, `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#3f3f46;">%s</p>`, esc(p))
	}
	if m.ButtonURL != "" {
		fmt.Fprintf(&h, `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;"><tr><td style="border-radius:8px;background:%s;"><a href="%s" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">%s</a></td></tr></table>`,
			esc(b.Color), esc(m.ButtonURL), esc(m.ButtonLabel))
	}
	if m.Code != "" {
		fmt.Fprintf(&h, `<p style="margin:24px 0 8px;font-size:13px;color:#71717a;">Or enter this code</p><div style="display:inline-block;padding:12px 18px;border-radius:8px;background:#f4f4f5;border:1px solid #e4e4e7;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:700;letter-spacing:0.3em;color:#18181b;">%s</div>`, esc(m.Code))
	}
	h.WriteString(`</td></tr>`)
	if m.Footer != "" {
		fmt.Fprintf(&h, `<tr><td style="padding:16px 4px 0;font-size:12px;line-height:1.5;color:#a1a1aa;">%s</td></tr>`, esc(m.Footer))
	}
	if b.SiteURL != "" {
		fmt.Fprintf(&h, `<tr><td style="padding:8px 4px 0;font-size:12px;color:#a1a1aa;"><a href="%s" style="color:#a1a1aa;">%s</a></td></tr>`, esc(b.SiteURL), esc(strings.TrimPrefix(strings.TrimPrefix(b.SiteURL, "https://"), "http://")))
	}
	h.WriteString(`</table></td></tr></table></body></html>`)

	var t strings.Builder
	t.WriteString(m.Heading + "\n\n")
	for _, p := range m.Paragraphs {
		t.WriteString(p + "\n\n")
	}
	if m.ButtonURL != "" {
		t.WriteString(m.ButtonLabel + ": " + m.ButtonURL + "\n\n")
	}
	if m.Code != "" {
		t.WriteString("Or enter this code: " + m.Code + "\n\n")
	}
	if m.Footer != "" {
		t.WriteString(m.Footer + "\n")
	}
	return Email{Subject: subject, HTML: h.String(), Text: t.String()}
}

func (LogEmailSender) Send(_ context.Context, to string, e Email) error {
	slog.Info("email (dev: not actually sent)", "to", to, "subject", e.Subject, "text", e.Text)
	return nil
}

func MagicLink(email string) (string, error) {
	return passwordless.CreateMagicLinkByEmail("public", email)
}
