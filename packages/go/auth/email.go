package auth

import (
	"bytes"
	"context"
	_ "embed"
	"fmt"
	htmltemplate "html/template"
	"log/slog"
	"net/url"
	"strings"
	texttemplate "text/template"
	"time"

	"github.com/supertokens/supertokens-golang/recipe/passwordless"
	"github.com/supertokens/supertokens-golang/recipe/passwordless/api"
	"github.com/supertokens/supertokens-golang/supertokens"
)

//go:embed templates/email.html
var emailHTML string

//go:embed templates/email.txt
var emailText string

var (
	htmlTmpl = htmltemplate.Must(htmltemplate.New("email.html").Parse(emailHTML))
	textTmpl = texttemplate.Must(texttemplate.New("email.txt").Parse(emailText))
)

type Theme struct {
	Button     string
	ButtonText string
	Link       string
	LinkDark   string
	Mark       string
}

var (
	ThemeYellow = Theme{Button: "#eab308", ButtonText: "#1c1300", Link: "#a16207", LinkDark: "#eab308", Mark: "bbux-mark.png"}
	ThemeRed    = Theme{Button: "#ef4444", ButtonText: "#ffffff", Link: "#b91c1c", LinkDark: "#f87171", Mark: "bbux-mark-red.png"}
)

type Brand struct {
	Name      string
	SiteURL   string
	AssetBase string
	Theme     Theme
}

func (b Brand) withDefaults() Brand {
	if b.Name == "" {
		b.Name = "bbux"
	}
	if b.Theme == (Theme{}) {
		b.Theme = ThemeRed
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
	Subject    string
	Preheader  string
	Title      string
	LeadHTML   htmltemplate.HTML
	LeadText   string
	Code       string
	CTALabel   string
	CTAURL     string
	SmallPrint string
	Reason     string
}

type renderData struct {
	Message
	Theme     renderTheme
	BrandName string
	BrandWord string
	SiteURL   string
	SiteHost  string
}

type renderTheme struct {
	Theme
	MarkURL string
}

func Render(b Brand, m Message) (Email, error) {
	b = b.withDefaults()
	d := renderData{
		Message:   m,
		Theme:     renderTheme{Theme: b.Theme, MarkURL: strings.TrimRight(b.AssetBase, "/") + "/" + b.Theme.Mark},
		BrandName: b.Name,
		BrandWord: strings.ToUpper(b.Name),
		SiteURL:   b.SiteURL,
		SiteHost:  siteHost(b.SiteURL),
	}
	var h, t bytes.Buffer
	if err := htmlTmpl.Execute(&h, d); err != nil {
		return Email{}, fmt.Errorf("render email html: %w", err)
	}
	if err := textTmpl.Execute(&t, d); err != nil {
		return Email{}, fmt.Errorf("render email text: %w", err)
	}
	return Email{Subject: m.Subject, HTML: h.String(), Text: t.String()}, nil
}

func siteHost(site string) string {
	u, err := url.Parse(site)
	if err != nil || u.Host == "" {
		return site
	}
	return u.Host
}

func SignInEmail(b Brand, link, code string, lifetime time.Duration) (Email, error) {
	b = b.withDefaults()
	expires := "shortly"
	if lifetime > 0 {
		expires = "in " + minutes(lifetime)
	}
	return Render(b, Message{
		Subject:    code + " is your " + b.Name + " sign-in code",
		Preheader:  "It expires " + expires + ".",
		Title:      "Your " + b.Name + " sign-in code",
		LeadHTML:   "Enter this code on the sign-in page, or press the button to go straight in.",
		LeadText:   "Enter this code on the sign-in page, or open the link to go straight in.",
		Code:       code,
		CTALabel:   "Sign in to " + b.Name,
		CTAURL:     link,
		SmallPrint: "The code and the button work once and expire " + expires + ". Never share them: " + b.Name + " will never ask you for this code.",
		Reason:     "You're getting this because someone asked to sign in to " + b.Name + " with this address. If it wasn't you, ignore this email: nobody can sign in without it.",
	})
}

type Invitation struct {
	To        string
	Account   string
	InvitedBy string
	As        string
	Link      string
	Lifetime  time.Duration
}

func InvitationEmail(b Brand, inv Invitation) (Email, error) {
	b = b.withDefaults()
	esc := htmltemplate.HTMLEscapeString
	where := b.Name
	title := "You're invited to " + b.Name
	if inv.Account != "" {
		where = inv.Account + " on " + b.Name
		title = "You're invited to " + inv.Account
	}
	subject := "You're invited to " + where
	whoHTML, whoText := "You've been added", "You've been added"
	if inv.InvitedBy != "" {
		subject = inv.InvitedBy + " invited you to " + where
		whoHTML, whoText = "<strong>"+esc(inv.InvitedBy)+"</strong> added you", inv.InvitedBy+" added you"
	}
	toHTML, toText := " to <strong>"+esc(b.Name)+"</strong>", " to "+b.Name
	if inv.Account != "" {
		toHTML, toText = " to <strong>"+esc(inv.Account)+"</strong> on "+esc(b.Name), " to "+inv.Account+" on "+b.Name
	}
	as := ""
	if inv.As != "" {
		as = " as " + inv.As
	}
	rest := ". Open " + b.Name + " to get started. There is no password to set up: we email you a code whenever you sign in."
	small := "This invitation was sent to " + inv.To + "."
	if inv.Lifetime > 0 {
		small = "This invitation was sent to " + inv.To + ". The button works for " + minutes(inv.Lifetime) + "."
		if b.SiteURL != "" {
			small += " After that, sign in at " + siteHost(b.SiteURL) + " with this address."
		}
	}
	return Render(b, Message{
		Subject:    subject,
		Preheader:  "Open " + b.Name + " to get started. No password needed.",
		Title:      title,
		LeadHTML:   htmltemplate.HTML(whoHTML + toHTML + esc(as) + esc(rest)),
		LeadText:   whoText + toText + as + rest,
		CTALabel:   "Open " + b.Name,
		CTAURL:     inv.Link,
		SmallPrint: small,
		Reason:     "You're getting this because someone invited you to " + b.Name + ". If you weren't expecting it, you can ignore this email.",
	})
}

func minutes(d time.Duration) string {
	m := int(d.Round(time.Minute) / time.Minute)
	if m <= 1 {
		return "1 minute"
	}
	if m%60 == 0 {
		if h := m / 60; h == 1 {
			return "1 hour"
		} else {
			return fmt.Sprintf("%d hours", h)
		}
	}
	return fmt.Sprintf("%d minutes", m)
}

func (LogEmailSender) Send(_ context.Context, to string, e Email) error {
	slog.Info("email (dev: not actually sent)", "to", to, "subject", e.Subject, "text", e.Text)
	return nil
}

func MagicLink(email string) (string, time.Duration, error) {
	resp, err := passwordless.CreateCodeWithEmail("public", email, nil)
	if err != nil {
		return "", 0, err
	}
	if resp.OK == nil {
		return "", 0, fmt.Errorf("create sign-in code: not ok")
	}
	st, err := supertokens.GetInstanceOrThrowError()
	if err != nil {
		return "", 0, err
	}
	userCtx := &map[string]interface{}{}
	link, err := api.GetMagicLink(st.AppInfo, resp.OK.PreAuthSessionID, resp.OK.LinkCode, "public", nil, userCtx)
	if err != nil {
		return "", 0, err
	}
	return link, time.Duration(resp.OK.CodeLifetime) * time.Millisecond, nil
}
