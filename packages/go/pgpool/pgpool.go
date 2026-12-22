package pgpool

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	DefaultMaxConns        = 10
	DefaultMinConns        = 2
	DefaultConnMaxLifetime = 30 * time.Minute
	DefaultConnMaxIdleTime = 5 * time.Minute
	DefaultStartupBudget   = 2 * time.Minute
	DefaultPingTimeout     = 10 * time.Second
)

type config struct {
	maxConns        int32
	minConns        int32
	connMaxLifetime time.Duration
	connMaxIdleTime time.Duration
	startupBudget   time.Duration
	pingTimeout     time.Duration
	clock           clock
}

type Option func(*config)

func WithMaxConns(n int32) Option { return func(c *config) { c.maxConns = n } }

func WithMinConns(n int32) Option { return func(c *config) { c.minConns = n } }

func WithStartupBudget(d time.Duration) Option { return func(c *config) { c.startupBudget = d } }

func WithPingTimeout(d time.Duration) Option { return func(c *config) { c.pingTimeout = d } }

func newConfig(opts []Option) config {
	c := config{
		maxConns:        DefaultMaxConns,
		minConns:        DefaultMinConns,
		connMaxLifetime: DefaultConnMaxLifetime,
		connMaxIdleTime: DefaultConnMaxIdleTime,
		startupBudget:   DefaultStartupBudget,
		pingTimeout:     DefaultPingTimeout,
		clock:           realClock,
	}
	for _, o := range opts {
		o(&c)
	}
	return c
}

func Connect(ctx context.Context, dbURL string, opts ...Option) (*pgxpool.Pool, error) {
	c := newConfig(opts)
	cfg, err := poolConfig(dbURL, c)
	if err != nil {
		return nil, err
	}
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("create pool: %w", err)
	}
	if err := retry(ctx, "ping", pingWithin(pool.Ping, c.pingTimeout), c); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping: %w", err)
	}
	return pool, nil
}

func poolConfig(dbURL string, c config) (*pgxpool.Config, error) {
	cfg, err := pgxpool.ParseConfig(dbURL)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	cfg.MaxConns = c.maxConns
	cfg.MinConns = c.minConns
	cfg.MaxConnLifetime = c.connMaxLifetime
	cfg.MaxConnIdleTime = c.connMaxIdleTime
	return cfg, nil
}

func Retry(ctx context.Context, what string, op func(context.Context) error, opts ...Option) error {
	return retry(ctx, what, op, newConfig(opts))
}

func pingWithin(ping func(context.Context) error, d time.Duration) func(context.Context) error {
	if d <= 0 {
		return ping
	}
	return func(ctx context.Context) error {
		ctx, cancel := context.WithTimeout(ctx, d)
		defer cancel()
		return ping(ctx)
	}
}

type clock struct {
	now   func() time.Time
	sleep func(context.Context, time.Duration) error
}

var realClock = clock{now: time.Now, sleep: func(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}}

func retry(ctx context.Context, what string, op func(context.Context) error, c config) error {
	deadline := c.clock.now().Add(c.startupBudget)
	delay := 250 * time.Millisecond
	for attempt := 1; ; attempt++ {
		err := op(ctx)
		if err == nil {
			if attempt > 1 {
				slog.Info("db: database is up", "op", what, "attempts", attempt)
			}
			return nil
		}
		if ctx.Err() != nil || !Unavailable(err) {
			return err
		}
		left := deadline.Sub(c.clock.now())
		if left <= 0 {
			return fmt.Errorf("database still not accepting connections after %s: %w", c.startupBudget, err)
		}
		wait := min(delay, left)
		slog.Warn("db: database not ready yet, waiting", "op", what, "attempt", attempt, "retry_in", wait.String(), "error", err.Error())
		if serr := c.clock.sleep(ctx, wait); serr != nil {
			return err
		}
		delay = min(delay*2, 5*time.Second)
	}
}

func Unavailable(err error) bool {
	if errors.Is(err, context.Canceled) {
		return false
	}
	var pe *pgconn.PgError
	if errors.As(err, &pe) {
		return pe.Code == "57P03" || pe.Code == "57P01"
	}
	var ce *pgconn.ConnectError
	var ne net.Error
	if errors.As(err, &ce) || errors.As(err, &ne) || pgconn.SafeToRetry(err) ||
		errors.Is(err, context.DeadlineExceeded) || errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, io.EOF) ||
		errors.Is(err, syscall.ECONNREFUSED) || errors.Is(err, syscall.ECONNRESET) || errors.Is(err, syscall.EPIPE) {
		return true
	}
	msg := err.Error()
	for _, s := range []string{"starting up", "SQLSTATE 57P03", "connection refused", "unexpected EOF", "connection reset", "broken pipe", "conn closed", "timeout"} {
		if strings.Contains(msg, s) {
			return true
		}
	}
	return false
}
