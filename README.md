# OptionLens

A small options strategy analyser for Indian index options. Upload an option chain snapshot (e.g. NIFTY), build a
strategy with 1–4 legs, and see its exact payoff at expiry, the theoretical P&L today, implied volatility and Greeks
per leg, and a plain-English explanation.

![Results page](docs/screenshots/results.png)

|                        |                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| **Live app**           | _add the Vercel URL here_                                                                                 |
| **API**                | _add the Render URL here_                                                                                 |
| **Demo login**         | `demo@optionlens.dev` / `Demo@12345` (pre-filled on the login page)                                       |
| **Sample chain**       | [`sample-data/nifty-2026-12-29.csv`](sample-data/nifty-2026-12-29.csv) (already loaded for the demo user) |
| **Invalid CSV to try** | [`sample-data/bad-chain.csv`](sample-data/bad-chain.csv) (5 bad rows, each reported with its line number) |

Other documents: [REVIEW.md](REVIEW.md) (Part B), [ANSWERS.md](ANSWERS.md) (Part C), [AI_USAGE.md](AI_USAGE.md).

---

## Quick start

```bash
docker compose up --build
```

This starts four services: `postgres`, `mongo`, `api` (NestJS, port 4000) and `web` (Next.js, port 3000). Open
http://localhost:3000 and log in with the demo account.

You need no `.env` file: every setting has a local default in `docker-compose.yml`. On start, the API container
runs `prisma migrate deploy`, then an idempotent seed (the demo user, the sample chain and one saved iron condor),
then the server.

To use the real LLM for "Explain this strategy", copy `.env.example` to `.env` and set `EXPLAIN_PROVIDER=gemini` and
`GEMINI_API_KEY=...`. Without a key the mock provider is used.

### Tests, lint, types

```bash
npm install
npm test            # Jest: engine, CSV validation, number guard, Part B review (one command)
npm run lint        # ESLint in both apps (typescript-eslint recommended-type-checked / next core-web-vitals)
npm run typecheck   # tsc --noEmit in both apps
npm run format      # Prettier
```

### Running without Docker

```bash
npm install                                  # also runs `prisma generate` for the API
# needs a Postgres and a MongoDB; set DATABASE_URL, MONGODB_URI, JWT_SECRET (see .env.example)
cd apps/api && npx prisma migrate deploy && npm run build && npm run seed && npm start
cd apps/web && API_URL=http://localhost:4000 npm run dev
```

---

## Feature checklist

| Brief                                     | Where                                                                                                         |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Sign up / log in, JWT, hashed passwords   | `apps/api/src/auth` (bcrypt cost 12, HS256 JWT, global guard + `@Public()`)                                   |
| CSV upload with row-level rejection       | `apps/api/src/chains/chain-csv.ts` (bid > ask, negatives, duplicate strike+type, bad type/date, mixed expiry) |
| Strategy builder, 1–4 legs, save, presets | `apps/web/app/chains/[id]/page.tsx`, `lib/presets.ts`, `apps/api/src/strategies`                              |
| Engine rules a–e                          | `apps/api/src/engine` (pure TS, see below)                                                                    |
| Results page                              | `apps/web/app/results/[id]/page.tsx`                                                                          |
| Explain button, mock + real provider      | `apps/api/src/explain` (prompt in `prompts/explain-strategy.prompt.ts`)                                       |
| Engine unit tests                         | `apps/api/src/engine/__tests__`                                                                               |
| Nice-to-have                              | IV-shift and days-forward sliders that redraw the "today" curve live                                          |

---

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|same origin only| W[Next.js web<br/>App Router + BFF routes]
  W -->|"/api/auth/* sets httpOnly cookie<br/>/api/proxy/* adds Bearer JWT"| A[NestJS API]
  A --> E[[engine/<br/>pure TypeScript]]
  A -->|Prisma| P[(PostgreSQL<br/>users, strategies, legs)]
  A -->|Mongoose| M[(MongoDB<br/>chain snapshots, result snapshots)]
  A -->|ExplainService| X{EXPLAIN_PROVIDER}
  X -->|mock| MK[MockExplainService]
  X -->|gemini| G[GeminiExplainService]
```

```
apps/
  api/                         NestJS REST API
    src/engine/                pricing + payoff engine: no NestJS, DB or HTTP imports (ESLint-enforced)
    src/auth/ chains/ strategies/ analysis/ explain/ health/
    src/common/                global error filter, decorators, shared DTOs, rounding
    src/review/                Part B: the AI code verbatim, a fixed version, tests
    prisma/                    schema, migrations, seed
    scripts/                   sample chain generator
  web/                         Next.js App Router
    app/api/auth/*, app/api/proxy/[...path]   BFF: cookie session + API proxy
    app/(pages)  components/  lib/  store/
sample-data/                   sample + invalid CSVs
```

### Key decisions

- **The engine is a pure module inside the API** (`apps/api/src/engine`), as the brief asks. It takes plain numbers
  and returns plain numbers. An ESLint `no-restricted-imports` rule fails the build if it imports NestJS, Prisma,
  Mongoose, Node I/O or anything outside its folder. Services only load data, call `analyzeStrategy()` and store
  the result.
- **The server prices every leg.** Clients send side/type/strike/lots and never a premium. The API looks up the LTP
  in the stored chain, so a client cannot analyse made-up prices.
- **PostgreSQL vs MongoDB.** Users → strategies → legs is relational: it has foreign keys, cascades, `CHECK (lots > 0)`
  and exact `DECIMAL(12,2)` prices. A chain snapshot (header plus up to 2,000 rows) and a computed result (legs,
  Greeks, a curve of about 200 points) are self-contained documents that are always read whole, which suits MongoDB.
- **Results are stored as snapshots** (`result_snapshots`). The results page and the Explain button read the frozen
  numbers, so the LLM explains exactly what the user saw. Explanations are cached on the snapshot.
- **Auth uses a BFF with an httpOnly cookie.** Next.js route handlers keep the JWT in an httpOnly, SameSite=Lax cookie
  and forward calls to the API with `Authorization: Bearer`. The token is never readable by page JavaScript (XSS),
  the browser talks to one origin (no CORS), and `API_URL` is a runtime server variable rather than a build-time one.
  `proxy.ts` (Next 16's renamed middleware) only redirects logged-out page views; the API verifies the JWT on every
  call.
- **State.** TanStack Query holds server state (chains, strategies, results, what-if previews) with loading and error
  states. Zustand holds only the legs being edited in the builder.
- **Security basics.**
  - helmet, rate limits (10/min on login and signup, 300/min elsewhere), DTO whitelisting
    (`forbidNonWhitelisted`), and owner-scoped queries (another user's id returns 404, not 403).
  - Login takes the same time whether or not the email exists: a dummy bcrypt compare runs for unknown emails.
  - The CSV upload has a 1 MB limit and only accepts `.csv` files.
  - The global error filter never leaks stack traces.
- **Styling.** Tailwind v4. The chart uses Recharts with two validated categorical colours (blue for expiry, orange
  for today), a legend, a crosshair tooltip and labelled spot/breakeven lines.

---

## How the engine works

All formulas live in `apps/api/src/engine`, one concern per file, each with the formula in a comment.

### a. Time to expiry (`time.ts`)

`T = (expiry at 15:30 IST − snapshot) / (365 × 24 h)`, in calendar days ÷ 365, with fractions of a day counted.
The expiry instant is built as `` `${expiry}T15:30:00+05:30` ``, so the server's time zone never matters. A snapshot at
or after expiry throws `EngineError`. The CSV upload rejects such a snapshot, and the API returns 422 if one ever
reaches the engine.

### b. Implied volatility (`implied-vol.ts`)

Black–Scholes (`black-scholes.ts`) with r from config (`RISK_FREE_RATE`, default 6.5%) and q = 0. For each leg's
LTP:

1. **No-arbitrage bounds first.**
   - Call: `max(0, S − K·e^(−rT)) < C < S`.
   - Put: `max(0, K·e^(−rT) − S) < P < K·e^(−rT)`.
   - Below the lower bound (discounted intrinsic value) the leg is marked `BELOW_INTRINSIC`; above the upper bound it
     is `ABOVE_MAX`. The solver never throws.
   - The bound is the **discounted** intrinsic, because a deep in-the-money European put can fairly trade below
     K − S.
2. **Newton–Raphson** from the Brenner–Subrahmanyam guess `σ ≈ √(2π/T)·price/S`, with the step
   `σ ← σ − (BS(σ) − price)/vega`.
3. **Bisection safety net.** The price rises with σ, so the solver keeps a bracket [0.01%, 500%]. When vega is tiny
   or a Newton step leaves the bracket, it bisects instead. It stops at |BS − price| < 1e-8 or after 100 iterations
   (`NO_CONVERGENCE`).

The sample chain deliberately contains one stale quote: the **25000 CE**, priced ₹40 below intrinsic. Add it as a leg
to see the "No IV" badge and the warning. The expiry payoff is still exact, and the today curve is hidden rather than
drawn wrong.

### c. Greeks (`black-scholes.ts`, `analyze.ts`)

These are for one long unit. Each is then multiplied by **sign** (+1 for BUY, −1 for SELL) × lots × lot size.

| Greek | Formula                                                                            | Unit               |
| ----- | ---------------------------------------------------------------------------------- | ------------------ |
| Delta | call `N(d1)`, put `N(d1) − 1`                                                      | ₹ per ₹1 move      |
| Gamma | `n(d1) / (S·σ·√T)`                                                                 | delta per ₹1 move  |
| Theta | call `−S·n(d1)·σ/(2√T) − rK·e^(−rT)·N(d2)`, put `… + rK·e^(−rT)·N(−d2)`, **÷ 365** | ₹ per calendar day |
| Vega  | `S·n(d1)·√T` **÷ 100**                                                             | ₹ per 1 IV point   |

Net Greeks are the sum over legs that have an IV; the page says so when a leg has none. `normCdf` uses West's
double-precision algorithm (error about 1e-14), so put–call parity holds to 1e-9 in the tests.

### d. Exact payoff at expiry (`payoff.ts`)

Each leg's expiry P&L is `sign × qty × (intrinsic(S) − premium)`: a straight line with one kink at its strike. The
strategy is therefore piecewise linear with kinks only at the strikes, which makes everything exact:

- **Max profit and max loss**: evaluate at S = 0 and at every strike. Between kinks a straight line has its extremes at
  the ends.
- **Unlimited**: above the highest strike, puts are worthless and every call moves 1:1. The right-tail slope is
  `Σ sign × qty` over the **call legs**. A slope > 0 means unlimited profit; a slope < 0 means unlimited loss. Puts
  can never make profit or loss unlimited, because S ≥ 0.
- **Breakevens**: on each segment where the sign changes, `x0 + (0 − v0)(x1 − x0)/(v1 − v0)` (exact for a straight
  line), plus the right tail `K_max − v/slope`. A flat zero segment is reported as a range.
- **Profit and loss ranges**: the sign is constant between breakevens, so one test point per interval decides it.

### e. P&L today (`pnl-today.ts`)

`Σ sign × qty × (BS(S, K, T − daysForward/365, σ_leg + ivShift) − premium)` across about 200 spot prices. The range is
the strikes/spot/breakevens span plus half its width (at least ±3% of spot). Strikes, breakevens and spot are added
as exact grid points so the kinks draw sharply. The sliders change `ivShift` and `daysForward` and call
`POST /analysis` with `persist: false`.

### Worked example: a bull call spread by hand

From the sample chain (spot 26,080.45, lot size 65, expiry 29 Dec 2026): **BUY 26100 CE @ 302.40, SELL 26300 CE @
202.80**, 1 lot each. This is what the "Bull call spread" preset builds.

|                                                                                              | Per unit               | × 65          |
| -------------------------------------------------------------------------------------------- | ---------------------- | ------------- |
| **Net premium** = 302.40 − 202.80                                                            | **99.60 paid (debit)** | **₹6,474.00** |
| **Max profit** = spread width − debit = (26300 − 26100) − 99.60, when spot ≥ 26300 at expiry | 100.40                 | **₹6,526.00** |
| **Max loss** = the debit, when spot ≤ 26100 at expiry                                        | 99.60                  | **₹6,474.00** |
| **Breakeven** = lower strike + debit = 26100 + 99.60                                         |                        | **26,199.60** |

A check against the engine's method:

- Kinks at S = 0, 26100 and 26300.
- P&L(0) = P&L(26100) = −99.60 × 65 = −6,474.
- P&L(26300) = (200 − 99.60) × 65 = +6,526.
- Right-tail slope = (+1 − 1) × 65 = 0, so profit is capped.
- The only sign change is on [26100, 26300]: 26100 + 6474 × 200 / (6526 + 6474) = **26,199.60**.

The same numbers are asserted in `payoff.test.ts` ("README example"). The tests also check hand calculations for an
iron condor (both breakevens, max profit and max loss), a short straddle (unlimited loss), IV recovery and put–call
parity.

---

## Decimals, rounding and time zones

- **Engine**: IEEE-754 doubles, **never rounded**. For example, 302.40 − 202.80 = 99.60000000000002, so tests
  compare with `toBeCloseTo`. Doubles carry about 15 significant digits; our largest values (about ₹10⁷) leave
  around 8 decimals of headroom.
- **API boundary** (`analysis.mapper.ts`) is the **only** place values are rounded, half away from zero:
  - ₹ and prices to 2 dp;
  - IV to 6 dp (as a fraction);
  - delta to 4 dp, gamma to 6 dp, theta and vega to 2 dp.

  The UI, the stored snapshot and the LLM all see the same rounded numbers.

- **Database**: strikes and premiums are `DECIMAL(12,2)` in Postgres (exact) and converted to numbers only to enter
  the engine.
- **CSV**: numbers must be plain decimals (`^-?\d+(\.\d+)?$`). Exponents, `Infinity` and thousands separators are
  rejected.
- **Time zones**:
  - The snapshot form's `datetime-local` is read as **IST wall-clock time** and sent with an explicit `+05:30`,
    whatever the browser's zone.
  - The API requires an offset, and Mongo stores UTC.
  - Expiry is always 15:30 IST, built with an explicit offset.
  - The UI formats times with `timeZone: 'Asia/Kolkata'`.

---

## API

All routes need `Authorization: Bearer <jwt>` except the ones marked public. Errors always look like
`{ statusCode, error, message, details?, path, timestamp }`.

| Method           | Path                          |                                                                                                                            |
| ---------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| POST             | `/auth/signup`, `/auth/login` | public, rate-limited; returns `{ accessToken, user }`                                                                      |
| GET              | `/auth/me`                    |                                                                                                                            |
| POST             | `/chains`                     | multipart: `file`, `spot`, `lotSize`, `snapshotTime` (ISO with offset); 400 with `details: [{row, field, value, message}]` |
| GET              | `/chains`, `/chains/:id`      |                                                                                                                            |
| POST, GET        | `/strategies`                 | body `{ name, chainId, legs[1..4] }`                                                                                       |
| GET, PUT, DELETE | `/strategies/:id`             |                                                                                                                            |
| POST             | `/analysis`                   | `{ chainId, legs, ivShiftPoints?, daysForward?, persist? }`                                                                |
| GET              | `/analysis/:id`               | stored result                                                                                                              |
| POST             | `/analysis/:id/explain`       | LLM or mock explanation, cached                                                                                            |
| GET              | `/health`                     | public; Postgres and Mongo status                                                                                          |

---

## Deployment (free tiers)

1. **Databases**:
   - Postgres on [Neon](https://neon.tech): copy the pooled connection string (add `?sslmode=require`).
   - MongoDB on [Atlas](https://www.mongodb.com/atlas): an M0 cluster; allow access from anywhere, or from Render's
     egress IPs.
2. **API on [Render](https://render.com)**:
   - Create a new Web Service from this repo with Runtime **Docker**, Dockerfile path `apps/api/Dockerfile` and
     build context `.`.
   - Env: `DATABASE_URL`, `MONGODB_URI`, `JWT_SECRET` (long and random), `EXPLAIN_PROVIDER=gemini`,
     `GEMINI_API_KEY`.
   - Health check path `/health`. The container migrates and seeds on start.
3. **Web on [Vercel](https://vercel.com)**:
   - Import the repo with root directory `apps/web` (Vercel detects the npm workspace).
   - Env: `API_URL=https://<render-app>.onrender.com`.
   - The cookie is `Secure` automatically in production.
4. Free Render instances sleep after ~15 minutes, so the first request after that can take ~30 s.

---

## Known limitations and scope cuts

- **One IV per leg; no smile-consistent Greeks.** Each leg uses its own IV (so the skew is partly respected), but the
  what-if slider shifts every leg's IV in parallel, and the "today" curve keeps each leg's IV fixed as spot moves
  (sticky-strike). ANSWERS.md Q4 covers how to improve this.
- **Model inputs:**
  - Spot with q = 0; no dividend yield and no futures-implied forward, so the forward is slightly overstated.
  - A flat, configurable risk-free rate.
  - Calendar-day time (as the brief requires); no trading-day or holiday weighting.
- **Chains:**
  - One symbol and one expiry per upload; no calendar spreads.
  - A strategy is tied to the chain it was built on.
- **The results page shows the snapshot.** There is no live data; the sliders are what-ifs, and Greeks are not
  recomputed for the slider scenario.
- **Explain:**
  - The number guard compares numbers literally. It catches invented or recomputed figures, but not a correct number
    used in the wrong sentence.
  - It is English only.
- **Not included:** no refresh tokens or logout-everywhere (the JWT lives 1 day), no password reset, no e2e browser
  tests (only engine/unit tests, plus a manual smoke run), and no dark mode.
- **Types are duplicated.** API response types are mirrored by hand in `apps/web/lib/types.ts`. With more time, a
  shared `packages/contracts` (or OpenAPI codegen) would remove the duplication.
