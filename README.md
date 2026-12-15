# Pulse — Enterprise URL Shortener with Real-Time Analytics

[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7.4-DC382D?logo=redis&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)

Pulse is a Bitly-style link management platform built as a production-grade portfolio project.
It shortens URLs into unpredictable **Base62** codes, redirects in **milliseconds** through a
**Redis cache-aside** layer, protects itself with a **distributed sliding-window rate limiter**,
and records every click **asynchronously** (Redis Streams → batch worker → PostgreSQL) so analytics
never slow down a redirect. A React dashboard turns those events into live charts.

---

## Table of contents

- [Key features](#key-features)
- [Architecture](#architecture)
- [Request flows](#request-flows)
- [Data model & indexes](#data-model--indexes)
- [Engineering decisions](#engineering-decisions)
- [Quick start (one command)](#quick-start-one-command)
- [Local development](#local-development)
- [Testing](#testing)
- [REST API](#rest-api)
- [Configuration](#configuration)
- [Project structure](#project-structure)

---

## Key features

| Area                      | What it does                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Short codes**           | `Base62(Feistel(sequence))` → 7-char codes, collision-free by construction and impossible to enumerate.            |
| **Custom aliases**        | Vanity slugs (`/winter26`), reserved-word protection, optional expiry date, enable/disable switch.                 |
| **Low-latency redirects** | Cache-aside in Redis with TTL jitter and negative caching; `X-Cache: HIT/MISS` header for observability.           |
| **Rate limiting**         | Atomic Lua sliding-window log in Redis; `X-RateLimit-*` headers and `Retry-After` on `429`.                        |
| **Async analytics**       | Fire-and-forget `XADD` on the hot path; a consumer-group worker enriches and bulk-inserts batches.                 |
| **Privacy**               | IPs are truncated (/24, /48) and HMAC-hashed before they ever leave the request; referrers reduced to host names.  |
| **Insights**              | Clicks & unique visitors over time (hour/day), browser, OS, device, referrer and country breakdowns, top links.    |
| **Dashboard**             | React + Tailwind UI with link creation, copy-to-clipboard, **QR code download**, live-refreshing charts.           |
| **Quality**               | Strict TypeScript, Clean Architecture, TSDoc everywhere, 90 automated tests, ESLint + Prettier, GitHub Actions CI. |

## Architecture

```mermaid
flowchart LR
    subgraph Client
        B[Browser / QR scan]
        UI[React dashboard]
    end

    subgraph Edge["Frontend container (nginx)"]
        NG[Static SPA + /api reverse proxy]
    end

    subgraph API["API container (Fastify)"]
        R["GET /:code<br/>redirect"]
        M["/api/v1/*<br/>auth · links · analytics"]
        RL[[Sliding-window<br/>rate limiter]]
    end

    subgraph Redis["Redis 7"]
        C[(url:&lt;code&gt;<br/>cache-aside)]
        Q[(pulse:clicks<br/>Stream)]
        W8[(rl:* sorted sets)]
    end

    subgraph Worker["Worker container"]
        WK[Click worker<br/>consumer group]
    end

    PG[(PostgreSQL 17<br/>users · short_urls · click_events)]

    B -->|short link| R
    UI --> NG --> M
    R --> RL
    M --> RL
    RL <--> W8
    R <-->|1. GET / SET| C
    R -.->|2. cache miss only| PG
    R -->|3. XADD fire-and-forget| Q
    Q -->|XREADGROUP batch| WK
    WK -->|createMany + UPDATE counters| PG
    M <--> PG
```

The backend follows **Clean Architecture**: the `domain` layer (entities, errors, ports) has no
dependencies; `application` services implement use cases against those ports; `infrastructure`
provides Prisma/Redis adapters; `http` and `workers` are delivery mechanisms. Everything is wired
once in a **composition root** (`src/container.ts`).

```mermaid
flowchart TB
    http["http/ — Fastify routes, plugins (auth, rate limit, errors)"]
    workers["workers/ — ClickEventWorker"]
    app["application/ — services (use cases), DTOs (Zod), presenters"]
    domain["domain/ — entities, errors, ports (interfaces)"]
    infra["infrastructure/ — Prisma repositories, Redis cache / stream / limiter"]
    http --> app
    workers --> app
    app --> domain
    infra -.implements.-> domain
```

## Request flows

### Redirect hot path + asynchronous ingestion

```mermaid
sequenceDiagram
    autonumber
    participant V as Visitor
    participant A as API (GET /:code)
    participant RL as Redis (rate limit)
    participant C as Redis (cache)
    participant P as PostgreSQL
    participant S as Redis Stream
    participant W as Worker

    V->>A: GET /Xq7pL2m
    A->>RL: EVALSHA sliding_window(ip)
    RL-->>A: allowed, remaining
    A->>C: GET url:Xq7pL2m
    alt cache hit
        C-->>A: {id, targetUrl, isActive, expiresAt}
    else cache miss
        A->>P: SELECT ... WHERE code = $1
        P-->>A: row
        A-)C: SET url:Xq7pL2m EX 3600±10%
    end
    A-)S: XADD pulse:clicks {ipHash, UA, referer, country}
    A-->>V: 302 Location: target (X-Cache: HIT)
    Note over A,V: The response never waits for analytics
    loop every batch (≤500 events)
        W->>S: XREADGROUP GROUP click-writers ... BLOCK 2000
        W->>W: parse User-Agent, normalize referrer
        W->>P: BEGIN · INSERT … (batch) · UPDATE click_count · COMMIT
        W->>S: XACK + XDEL
    end
```

## Data model & indexes

```mermaid
erDiagram
    users ||--o{ short_urls : owns
    short_urls ||--o{ click_events : receives

    users {
        uuid id PK
        varchar email UK
        varchar name
        varchar password_hash
        timestamptz created_at
        timestamptz updated_at
    }
    short_urls {
        uuid id PK
        varchar code UK "Base62 or custom slug"
        text target_url
        varchar title
        boolean is_custom
        boolean is_active
        timestamptz expires_at
        int click_count "denormalized counter"
        uuid user_id FK
        timestamptz created_at
    }
    click_events {
        bigint id PK
        uuid short_url_id FK
        timestamptz clicked_at
        varchar ip_hash "HMAC-SHA256"
        varchar browser
        varchar os
        varchar device_type
        varchar referrer "host only"
        char country "ISO-3166 alpha-2"
    }
```

| Index                                    | Type     | Purpose                                                                        |
| ---------------------------------------- | -------- | ------------------------------------------------------------------------------ |
| `short_urls(code)` unique                | B-tree   | O(log n) lookup on every cache miss; enforces code uniqueness.                 |
| `short_urls(user_id, created_at DESC)`   | B-tree   | Dashboard listing "my links, newest first" without a sort step.                |
| `click_events(short_url_id, clicked_at)` | B-tree   | **Composite time-series index**: every analytics query is a narrow range scan. |
| `click_events(clicked_at)`               | BRIN     | Kilobyte-sized index for global time-range scans (retention / purge jobs).     |
| `users(email)` unique                    | B-tree   | Login lookup and uniqueness.                                                   |
| `short_url_code_seq`                     | SEQUENCE | Monotonic ids that feed the Feistel permutation.                               |

Time series are aggregated in SQL with `date_trunc(…, 'UTC')` and gap-filled with
`generate_series`, so charts always receive one point per bucket — including empty ones.

## Engineering decisions

- **Feistel-permuted sequence instead of random codes.** A PostgreSQL sequence guarantees
  uniqueness across replicas; a 4-round, HMAC-keyed Feistel network over a 40-bit domain is a
  bijection, so scrambled ids stay unique (no "does this code exist?" retry loop) while consecutive
  links get unrelated codes. Base62 with left padding yields constant 7-char codes
  (62⁷ ≈ 3.5 × 10¹² > 2⁴⁰).
- **`302` not `301`.** Browsers cache `301` forever, which would bypass analytics, target edits
  and deactivation. Redirects also send `Cache-Control: private, no-store`.
- **Negative caching + TTL jitter.** Unknown codes are cached for 30 s so random-code floods do
  not reach PostgreSQL; positive TTLs vary ±10 % to avoid synchronized expirations (stampedes).
- **Graceful degradation.** Redis failures in the cache or limiter are logged and the request
  falls back to PostgreSQL / fail-open admission; an analytics enqueue failure never breaks a
  redirect.
- **Redis Streams over lists.** Consumer groups give at-least-once delivery (`XACK` after commit,
  `XAUTOCLAIM` for crashed consumers) and horizontal scaling of workers; `MAXLEN ~` bounds memory.
- **Sliding-window log in Lua.** Exact limits with no boundary bursts, atomic under concurrency,
  using Redis `TIME` as a single clock for all API replicas.
- **Privacy by design.** IP → truncate → HMAC (keyed, so the 2³² IPv4 space cannot be
  rainbow-tabled). Only referrer host names are stored. Country comes from edge headers
  (`CF-IPCountry`, CloudFront, Vercel) instead of shipping a GeoIP database.
- **Trusting proxies carefully.** `X-Forwarded-For` is honoured only from loopback/private
  networks by default, otherwise clients could spoof their IP to dodge rate limits.

## Quick start (one command)

Requirements: Docker with Compose v2.

```bash
docker compose up --build
```

| Service            | URL                                                             |
| ------------------ | --------------------------------------------------------------- |
| Dashboard (React)  | <http://localhost:8088>                                         |
| API + short links  | <http://localhost:3000> (e.g. <http://localhost:3000/winter26>) |
| Health check       | <http://localhost:3000/health>                                  |
| PostgreSQL / Redis | `localhost:5434` / `localhost:6380`                             |

On first start the API container applies migrations and seeds a demo account with 9 campaign
links and ~2,300 clicks spread over the last 14 days:

| E-mail           | Password       |
| ---------------- | -------------- |
| `demo@pulse.dev` | `DemoPass123!` |

> Ports can be changed with `API_PORT`, `FRONTEND_PORT`, `POSTGRES_PORT` and `REDIS_PORT`
> (see `.env.example`). Change every secret before deploying anywhere public.

## Local development

```bash
nvm use                                # Node 24 (.nvmrc)
docker compose up -d postgres redis    # infrastructure only

cd backend
cp .env.example .env
npm install
npm run db:deploy && npm run db:seed   # schema + demo data (use -- --force to reset)
npm run dev                            # API on :3000 (+ in-process worker)

cd ../frontend
npm install
npm run dev                            # Vite on :5173, proxies /api to :3000
```

Useful scripts (root): `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`,
`npm run format`.

## Testing

```bash
docker compose up -d postgres redis
cd backend && npm test            # unit + integration (90 tests)
npm run test:unit                 # no infrastructure required
npm run test:coverage             # v8 coverage report
```

| Suite         | Covers                                                                                                                                                                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unit`        | Base62 codec, Feistel bijectivity/unpredictability, code generator, UA parsing, IP anonymization, referrer normalization, redirect service (cache-aside, negative cache, non-blocking enqueue), range resolution.                                                                       |
| `integration` | Real Fastify app via **Supertest** against PostgreSQL + Redis: auth, link CRUD & ownership, redirects (302/404/410, cache HIT/MISS, invalidation), rate limiting (headers, 429, atomicity under 50 concurrent calls, window sliding), end-to-end analytics pipeline through the worker. |

Integration tests use a dedicated `pulse_test` database and Redis logical DB 1. CI runs them
against service containers.

## REST API

All `/api/v1` endpoints except `register` and `login` require `Authorization: Bearer <jwt>`.
Errors use one envelope: `{ "error": { "code", "message", "details?" }, "requestId" }`.

| Method   | Path                                            | Description                                                      | Rate limit      |
| -------- | ----------------------------------------------- | ---------------------------------------------------------------- | --------------- |
| `POST`   | `/api/v1/auth/register`                         | Create account → `{ token, user }` (`201`)                       | 10/min per IP   |
| `POST`   | `/api/v1/auth/login`                            | Exchange credentials → `{ token, user }`                         | 10/min per IP   |
| `GET`    | `/api/v1/auth/me`                               | Current user profile                                             | 10/min per IP   |
| `POST`   | `/api/v1/links`                                 | Create link `{ targetUrl, customCode?, title?, expiresAt? }`     | 30/min per user |
| `GET`    | `/api/v1/links?page&pageSize&search`            | Paginated list of own links                                      | —               |
| `GET`    | `/api/v1/links/:id`                             | Link details                                                     | —               |
| `PATCH`  | `/api/v1/links/:id`                             | Update `targetUrl`, `title`, `isActive`, `expiresAt`             | —               |
| `DELETE` | `/api/v1/links/:id`                             | Delete link and its analytics (`204`)                            | —               |
| `GET`    | `/api/v1/links/:id/analytics?range&granularity` | KPIs, time series, browser/OS/device/referrer/country breakdowns | —               |
| `GET`    | `/api/v1/analytics/overview?range`              | Account KPIs, time series, top links, top referrers              | —               |
| `GET`    | `/:code`                                        | **Redirect** (`302`, `404`, `410` disabled/expired)              | 120/min per IP  |
| `GET`    | `/health`                                       | PostgreSQL + Redis readiness (`200` / `503`)                     | —               |

`range` ∈ `24h | 7d | 14d | 30d` (default `14d`); `granularity` ∈ `hour | day`.

<details>
<summary>Example</summary>

```bash
TOKEN=$(curl -s localhost:3000/api/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"demo@pulse.dev","password":"DemoPass123!"}' | jq -r .token)

curl -s localhost:3000/api/v1/links -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"targetUrl":"https://nodejs.org"}' | jq .link.shortUrl

curl -sI localhost:3000/<code>   # → 302, X-Cache, X-RateLimit-Remaining
```

</details>

## Configuration

Every variable is validated with Zod at boot (fail fast). See
[`backend/.env.example`](backend/.env.example) for the full list; the most relevant:

| Variable                                           | Default                          | Meaning                                        |
| -------------------------------------------------- | -------------------------------- | ---------------------------------------------- |
| `JWT_SECRET` / `JWT_EXPIRES_IN`                    | — / `12h`                        | HS256 signing key (≥ 32 chars) and token TTL   |
| `CODE_SECRET`                                      | —                                | Feistel key for generated codes                |
| `IP_HASH_SECRET`                                   | —                                | HMAC key for IP pseudonymization               |
| `PUBLIC_BASE_URL`                                  | `http://localhost:3000`          | Origin used to build short URLs                |
| `CACHE_TTL_SECONDS` / `NEGATIVE_CACHE_TTL_SECONDS` | `3600` / `30`                    | Redirect cache TTLs                            |
| `RATE_LIMIT_{REDIRECT,CREATE,AUTH}_MAX`            | `120` / `30` / `10`              | Requests per window (`*_WINDOW_MS`, 60 s)      |
| `WORKER_BATCH_SIZE` / `WORKER_BLOCK_MS`            | `500` / `2000`                   | Ingestion batch size and blocking read timeout |
| `TRUST_PROXY`                                      | `loopback,linklocal,uniquelocal` | Proxies allowed to set `X-Forwarded-For`       |

## Project structure

```text
.
├── backend/
│   ├── prisma/                 # schema.prisma + SQL migrations
│   ├── src/
│   │   ├── domain/             # entities, errors, ports (interfaces)
│   │   ├── application/        # use-case services, Zod DTOs, presenters
│   │   ├── infrastructure/     # Prisma repositories, Redis cache/stream/limiter
│   │   ├── http/               # Fastify app, plugins, routes
│   │   ├── workers/            # click ingestion worker
│   │   ├── shared/             # Base62, Feistel, UA/referrer/IP/geo helpers
│   │   ├── scripts/seed.ts     # deterministic demo data
│   │   ├── container.ts        # composition root
│   │   ├── server.ts           # API entry point
│   │   └── worker.ts           # worker entry point
│   └── tests/                  # unit + integration (Vitest, Supertest)
├── frontend/
│   └── src/                    # pages, components, charts, API client, auth
├── docker/postgres/init/       # creates the test database
├── .github/workflows/ci.yml    # lint · typecheck · build · tests · docker
└── docker-compose.yml          # postgres · redis · api · worker · frontend
```

## License

[MIT](LICENSE)
