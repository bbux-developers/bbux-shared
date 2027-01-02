# bbux-shared

Reusable React + Go building blocks: a floating-panel modal, UI primitives
(Kbd, Tooltip), hooks, list filter/table-setting types, an in-memory row
filter/sort engine, and the Go runtime plumbing every bbux app shares
(pgx pool + startup retry, migrations, seed gate, /health, request IDs, JSON
responses, dev sign-in, secret sealing). Public, so any consumer's Docker/CI can install it
anonymously (no token/git auth).

## Layout

```
packages/
  ts/
    ui/      @bbux/ui    — ModalProvider/ModalPanel/useModals + Kbd, Tooltip, cn (+ @bbux/ui/modal.css)
    hooks/   @bbux/hooks — useIsMobile
    types/   @bbux/types — list filter + table-settings types/helpers
    site/    @bbux/site  — site-editor blocks: defineBlock, createRegistry, <BbuxPage>, fetchPage
  go/
    filters/   — Operator semantics + in-memory FilterRows / SortRows
    auth/      — SuperTokens passwordless (magic link + OTP) wiring
    pgpool/    — pgx pool + wait-for-Postgres retry (2 min budget, 10 s ping timeout; options to tune)
    migrate/   — numbered SQL runner + schema_migrations, baseline adoption
    seed/      — "seed when staging/local dev + empty" gate
    health/    — /health: 503 until MarkReady, then 200 (+ optional checks)
    reqid/     — W3C traceparent request IDs: middleware, outbound Inject, slog request_id handler
    httpjson/  — Write / WriteNoStore a JSON response
    devlogin/  — local-only "Continue as <seeded user>" sign-in
    secretbox/ — AES-256-GCM seal/open with a SHA-256-derived key
    siteproxy/ — /_bbux/* → bbux-cms for a site on its own Fly app (keeps Host, strips like the runner)
    siteredirects/ — a site's bbux redirects (/_bbux/redirects, cached per host) for a site on its own Fly app
```

Each `packages/go/<name>` is its **own Go module**
(`github.com/bbux-developers/bbux-shared/packages/go/<name>`); consumers pin
each one by commit pseudo-version.

## Install

```jsonc
// package.json
"@bbux/ui":    "github:bbux-developers/bbux-shared#path:packages/ts/ui",
"@bbux/hooks": "github:bbux-developers/bbux-shared#path:packages/ts/hooks",
"@bbux/types": "github:bbux-developers/bbux-shared#path:packages/ts/types",
"@bbux/site":  "github:bbux-developers/bbux-shared#path:packages/ts/site"
```

```bash
go get github.com/bbux-developers/bbux-shared/packages/go/<name>@<commit>
```

## Themes

`@bbux/ui` holds the six themes, their colours (`theme.css`) and everything to choose one:

```tsx
<AppThemeProvider storageKey="my-app-theme">…</AppThemeProvider>  // theme + light/dark, replaces next-themes' provider
<ThemePicker />                                                  // changes the theme and keeps it in this browser
<ThemePicker value={saved} onChange={save} />                    // when it is also saved somewhere else
<ModePicker />  <ModeMenuItems />                                // light / dark / system, as tabs or menu rows
const { theme, setTheme } = useAppTheme();
```

Each app's `index.html` keeps a small script that reads `my-app-theme` and `theme` from localStorage
and sets `data-theme` and `.dark` on `<html>`, so the first paint is already right.

## Go packages at a glance

```go
// pgpool: connect, retrying while Postgres is still starting (pgpool.Retry wraps any other startup op)
pool, err := pgpool.Connect(ctx, os.Getenv("DATABASE_URL"), pgpool.WithMinConns(1))

// migrate: apply infra/migrations/*.sql once each (pgx pool: stdlib.OpenDBFromPool(pool))
res, err := migrate.Up(ctx, db, os.DirFS("infra/migrations"), migrate.Options{Baseline: "0001_baseline.sql"})
version, err := migrate.LatestVersion(ctx, db) // "0007_add_x.sql"

// seed: run the app's seed only on staging/local dev, when empty, unless SEED_DATA=false
_, err = seed.Maybe(ctx, seed.Options{IsEmpty: seed.EmptyWhenNoRows(db, "SELECT 1 FROM users LIMIT 1")}, mySeed)

// health: 503 until ready
h := health.New(health.WithCheck("db", db.PingContext)); mux.Handle("/health", h); /* migrate… */ h.MarkReady()

// devlogin: only built when DEV_LOGIN=true, not on Fly, and the allow-list is set
// siteproxy: a prod site on its own Fly app answers /_bbux/* (public read + site editor) like the runner
bbux, err := siteproxy.New(siteproxy.DefaultCMSURL); mux.Handle(siteproxy.Prefix, bbux)

// siteredirects: the redirects set in bbux (Website → Redirects); the runner serves them on staging
redirects, err := siteredirects.New(siteproxy.DefaultCMSURL); handler := redirects.Middleware(site)

if dl, err := devlogin.New(devlogin.Config{Lookup: findUser, SignIn: devlogin.SuperTokensSignIn(linkUser)}); err == nil { dl.Register(mux) }

// reqid: one request ID per request, carried into logs and outbound calls
handler = reqid.Middleware(handler); slog.SetDefault(slog.New(reqid.Handler(base))); reqid.Inject(ctx, outReq)

// httpjson: Content-Type + status + encoded body (WriteNoStore adds Cache-Control: no-store)
httpjson.Write(w, http.StatusOK, v)

// secretbox: seal secrets at rest
key := secretbox.DeriveKey(os.Getenv("DEPLOY_KEY_SECRET")); sealed, err := secretbox.Encrypt(key, token)
```

Go targets: `make test-go` (pure tests; DB tests skip), `make test-go-integration`
(all tests vs a throwaway Postgres on :5499), `make lint-go`, `make tidy-go`.
`MOD=<name>` narrows to one module, `RUN=<regex>` to some tests, `V=1` for verbose.

The TS packages ship raw source consumed by the consumer's Vite/esbuild (no build step).
TS targets: `make test-ts` (vitest) and `make typecheck-ts` (tsc, for packages with a
`typecheck` script); `PKG=<name>` narrows to one.

## Examples playground

A standalone Vite app under [`examples/`](./examples) renders the real shared
components (`EntityTable`, `ListHeader`, `FilterChips`) against sample data so
you can eyeball them — selection highlight, keyboard nav, sort, grouping, the
row "⋯" menu — without either consuming app.

```bash
make examples   # installs the workspace + opens http://localhost:5199
```

Other targets: `make build` (verify it compiles), `make help`, `make clean`, and the Go targets above.

The packages are linked locally via the pnpm workspace, so edits to
`packages/ts/*` are reflected live.
