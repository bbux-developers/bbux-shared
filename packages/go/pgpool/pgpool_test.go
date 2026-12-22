package pgpool

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

type fakeClock struct {
	t     time.Time
	slept []time.Duration
}

func (f *fakeClock) config(opts ...Option) config {
	c := newConfig(opts)
	c.clock = clock{now: func() time.Time { return f.t }, sleep: func(_ context.Context, d time.Duration) error {
		f.slept = append(f.slept, d)
		f.t = f.t.Add(d)
		return nil
	}}
	return c
}

var (
	startingUp = &pgconn.PgError{Severity: "FATAL", Code: "57P03", Message: "the database system is starting up"}
	refused    = fmt.Errorf("failed to connect to `host=10.88.0.1`: dial error: %w", syscall.ECONNREFUSED)
)

func TestRetryWhileStarting(t *testing.T) {
	fc := &fakeClock{t: time.Unix(0, 0)}
	fails := []error{refused, startingUp, fmt.Errorf("ping: %w", startingUp)}
	n := 0
	err := retry(context.Background(), "ping", func(context.Context) error {
		n++
		if n <= len(fails) {
			return fails[n-1]
		}
		return nil
	}, fc.config())
	if err != nil || n != 4 {
		t.Fatalf("err = %v after %d pings", err, n)
	}
	want := []time.Duration{250 * time.Millisecond, 500 * time.Millisecond, time.Second}
	if fmt.Sprint(fc.slept) != fmt.Sprint(want) {
		t.Fatalf("backoff = %v, want %v", fc.slept, want)
	}
}

func TestRetryGivesUpAfterBudget(t *testing.T) {
	for _, tc := range []struct {
		opts   []Option
		budget time.Duration
		msg    string
	}{
		{nil, DefaultStartupBudget, "after 2m0s"},
		{[]Option{WithStartupBudget(time.Minute)}, time.Minute, "after 1m0s"},
	} {
		fc := &fakeClock{t: time.Unix(0, 0)}
		err := retry(context.Background(), "ping", func(context.Context) error { return startingUp }, fc.config(tc.opts...))
		if err == nil || !strings.Contains(err.Error(), "still not accepting connections "+tc.msg) || !errors.Is(err, startingUp) {
			t.Fatalf("err = %v", err)
		}
		var total time.Duration
		for _, d := range fc.slept {
			if d > 5*time.Second {
				t.Fatalf("a wait of %s exceeds the 5 s cap", d)
			}
			total += d
		}
		if total != tc.budget {
			t.Fatalf("waited %s in total, want exactly the %s budget", total, tc.budget)
		}
	}
}

func TestRetryFailsFastOnOtherErrors(t *testing.T) {
	fc := &fakeClock{t: time.Unix(0, 0)}
	auth := &pgconn.PgError{Severity: "FATAL", Code: "28P01", Message: "password authentication failed for user \"d_1_app\""}
	n := 0
	err := retry(context.Background(), "ping", func(context.Context) error { n++; return auth }, fc.config())
	if !errors.Is(err, auth) || n != 1 || len(fc.slept) != 0 {
		t.Fatalf("err = %v, pings = %d, slept = %v", err, n, fc.slept)
	}
}

func TestRetryThroughAWedgedServer(t *testing.T) {
	fc := &fakeClock{t: time.Unix(0, 0)}
	fails := []error{
		errors.New("failed to connect to `user=bbux_cms database=bbux_cms`: [fdaa::8]:5432 (bbux-db.flycast): failed to receive message: unexpected EOF"),
		fmt.Errorf("failed to receive message: %w", io.ErrUnexpectedEOF),
		fmt.Errorf("failed to receive message: timeout: %w", context.DeadlineExceeded),
	}
	n := 0
	err := retry(context.Background(), "ping", func(context.Context) error {
		n++
		if n <= len(fails) {
			return fails[n-1]
		}
		return nil
	}, fc.config())
	if err != nil || n != 4 {
		t.Fatalf("err = %v after %d pings", err, n)
	}
}

func TestPingWithinBoundsAHungPing(t *testing.T) {
	err := pingWithin(func(ctx context.Context) error { <-ctx.Done(); return ctx.Err() }, 10*time.Millisecond)(context.Background())
	if !errors.Is(err, context.DeadlineExceeded) || !Unavailable(err) {
		t.Fatalf("err = %v", err)
	}
}

func TestRetryStopsWhenTheCallerCancels(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	fc := &fakeClock{t: time.Unix(0, 0)}
	n := 0
	err := retry(ctx, "ping", func(ctx context.Context) error { n++; return ctx.Err() }, fc.config())
	if !errors.Is(err, context.Canceled) || n != 1 || len(fc.slept) != 0 {
		t.Fatalf("err = %v, pings = %d, slept = %v", err, n, fc.slept)
	}
}

func TestUnavailableClassifies(t *testing.T) {
	for _, e := range []error{
		refused, startingUp, errors.New("FATAL: the database system is starting up (SQLSTATE 57P03)"),
		io.ErrUnexpectedEOF, context.DeadlineExceeded, fmt.Errorf("write: %w", syscall.ECONNRESET),
	} {
		if !Unavailable(e) {
			t.Errorf("%v not treated as unavailable", e)
		}
	}
	for _, e := range []error{
		&pgconn.PgError{Code: "3D000", Message: `database "x" does not exist`},
		&pgconn.PgError{Code: "42P01", Message: `relation "x" does not exist`},
		&fs.PathError{Op: "open", Path: "infra/migrations", Err: fs.ErrNotExist},
		context.Canceled,
	} {
		if Unavailable(e) {
			t.Errorf("%v treated as unavailable", e)
		}
	}
}

func TestPoolConfigAppliesOptions(t *testing.T) {
	cfg, err := poolConfig("postgres://u:p@localhost:5432/d", newConfig(nil))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.MaxConns != DefaultMaxConns || cfg.MinConns != DefaultMinConns || cfg.MaxConnLifetime != DefaultConnMaxLifetime || cfg.MaxConnIdleTime != DefaultConnMaxIdleTime {
		t.Fatalf("defaults not applied: %+v", cfg)
	}
	cfg, err = poolConfig("postgres://u:p@localhost:5432/d", newConfig([]Option{WithMinConns(1), WithMaxConns(4)}))
	if err != nil || cfg.MinConns != 1 || cfg.MaxConns != 4 {
		t.Fatalf("options not applied: %v %+v", err, cfg)
	}
	if _, err := poolConfig("::not a url", newConfig(nil)); err == nil || !strings.Contains(err.Error(), "parse database url") {
		t.Fatalf("err = %v", err)
	}
}
