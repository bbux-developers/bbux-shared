package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/mail"
	"time"
)

// ResendEmailSender delivers magic-link emails via Resend's HTTP API
// (https://resend.com/docs/api-reference/emails/send-email). Chosen over SMTP
// so there's no long-lived connection or blocked-port surprise on Fly — a
// single authenticated POST per send. Used in production when a Resend API key
// is set; dev falls back to LogEmailSender.
type ResendEmailSender struct {
	apiKey  string
	from    string // verified sender, e.g. "bbux <login@bbux.dev>"
	appName string // used in the subject/body ("Sign in to <appName>")
	brand   Brand
	client  *http.Client
}

// NewResendEmailSender builds the sender. from must be an address on a domain
// verified in Resend (else Resend rejects the send); when empty it defaults to
// Resend's shared dev sender scoped to the app name. appName is interpolated
// into the email subject and body.
func NewResendEmailSender(apiKey, from, appName string) *ResendEmailSender {
	if from == "" {
		// Resend's shared dev sender (owner-only).
		from = appName + " <onboarding@resend.dev>"
	}
	return &ResendEmailSender{
		apiKey:  apiKey,
		from:    from,
		appName: appName,
		brand:   Brand{Name: appName},
		client:  &http.Client{Timeout: 10 * time.Second},
	}
}

type resendRequest struct {
	From    string   `json:"from"`
	To      []string `json:"to"`
	Subject string   `json:"subject"`
	HTML    string   `json:"html"`
	Text    string   `json:"text"`
	ReplyTo []string `json:"reply_to,omitempty"`
}

// request builds the Resend payload. A FromName replaces the display name of
// the verified sender but never its address; an unparsable ReplyTo is dropped.
func (s *ResendEmailSender) request(to string, e Email) resendRequest {
	req := resendRequest{From: s.from, To: []string{to}, Subject: e.Subject, HTML: e.HTML, Text: e.Text}
	if e.FromName != "" {
		if addr, err := mail.ParseAddress(s.from); err == nil {
			req.From = (&mail.Address{Name: e.FromName, Address: addr.Address}).String()
		}
	}
	if e.ReplyTo != "" {
		if addr, err := mail.ParseAddress(e.ReplyTo); err == nil {
			req.ReplyTo = []string{addr.Address}
		}
	}
	return req
}

// SendMagicLink emails the clickable link (and the fallback code) to the user.
func (s *ResendEmailSender) SendMagicLink(ctx context.Context, to, link, code string) error {
	return s.SendSignIn(ctx, to, link, code, 0)
}

// SendSignIn emails the branded sign-in code and link, naming how long they last.
func (s *ResendEmailSender) SendSignIn(ctx context.Context, to, link, code string, lifetime time.Duration) error {
	e, err := SignInEmail(s.brand, link, code, lifetime)
	if err != nil {
		return err
	}
	return s.Send(ctx, to, e)
}

// WithBrand sets the name, accent colour and site link the emails carry.
func (s *ResendEmailSender) WithBrand(b Brand) *ResendEmailSender {
	if b.Name == "" {
		b.Name = s.appName
	}
	s.brand = b
	return s
}

// Send delivers one rendered email through Resend.
func (s *ResendEmailSender) Send(ctx context.Context, to string, e Email) error {
	body, err := json.Marshal(s.request(to, e))
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+s.apiKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := s.client.Do(req)
	if err != nil {
		slog.Error("resend send failed (transport)", "to", to, "error", err)
		return fmt.Errorf("resend send: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 {
		var buf bytes.Buffer
		_, _ = buf.ReadFrom(resp.Body)
		slog.Error("resend send rejected", "to", to, "status", resp.StatusCode, "body", buf.String())
		return fmt.Errorf("resend send: status %d: %s", resp.StatusCode, buf.String())
	}
	slog.Info("email sent via Resend", "to", to, "subject", e.Subject)
	return nil
}
