# GrowEasy — AI-Powered CSV Lead Importer

Import leads from **any** CSV — Facebook Lead Ads, Google Ads, Excel, real-estate CRMs, sales reports, or hand-made sheets — and let an LLM map whatever columns exist into a fixed, clean CRM schema. No column configuration, no per-file code.

The hard problem this solves is **universality**: the file shape is never known in advance. Headers can be missing, misspelled, duplicated, non-English, or synthetic (`column_3`). Column meaning is inferred from **values, not just headers**. The only fixed vocabulary is the CRM schema itself.

> **Try it:** drop a lead CSV → preview it untouched → confirm → watch records stream in, batch by batch, with a live view of how the AI mapped each column.

---

## Table of contents

- [Features](#features)
- [Architecture](#architecture)
- [Prompt Engineering Design](#prompt-engineering-design-the-heart-of-the-project)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [API reference](#api-reference)
- [Testing](#testing)
- [Docker](#docker)
- [Deployment](#deployment)
- [Project structure](#project-structure)

---

## Features

**Core**
- Upload any `.csv` (≤ 5 MB, ≤ 2000 rows) with drag-and-drop or file picker.
- **100% client-side preview** — see the raw file untouched before any AI runs.
- Two-stage AI extraction into 15 fixed CRM fields with server-side validation.
- Uniform results: imported records, skipped rows **with reasons**, totals.

**Bonus (all implemented)**
- ✅ Drag & drop upload with live drag/reject states
- ✅ Progress indicators (percent bar, "Batch X of Y", live counters)
- ✅ **Streaming / incremental results** over SSE — records appear as they're extracted
- ✅ **Retry with backoff** for failed AI batches (429-aware, `Retry-After` honored)
- ✅ **Virtualized tables** (`@tanstack/react-virtual`) for preview & results
- ✅ Dark mode (`next-themes`, system-aware) audited in both themes
- ✅ Unit tests (`bun test`, 33 tests / 51 assertions)
- ✅ Dockerfile (non-root, frozen lockfile) + `.dockerignore`
- ✅ Deploy-ready as a single native Render service (API serves the built UI on one port; no Docker)
- ✅ This README + a live **mapping-chips** view of the AI's understanding

---

## Architecture

| Layer | Choice |
|---|---|
| Frontend | Next.js 16 (App Router, RSC), TypeScript, Tailwind v4, PapaParse, react-dropzone, react-virtual, next-themes, sonner |
| Backend | Bun, Express 5, TypeScript (strict), Multer (memory), PapaParse, Zod |
| AI | **OpenAI** via the `openai` SDK — default `gpt-4.1-mini`, Structured Outputs (`json_schema`, `strict: true`), `temperature: 0`. Model is env-swappable. |
| Transport | REST upload → `jobId` → **SSE** for progress + incremental results |
| Storage | In-memory job store (`Map`) with a 30-min TTL sweep — stateless, no DB |

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server (Express)
    participant AI as OpenAI

    B->>B: Parse CSV locally (preview, no AI)
    B->>S: POST /api/import (file)
    S->>S: Parse · header-detect · validate
    S-->>B: 202 { jobId, totalRows, headers }
    B->>S: GET /api/import/:id/stream (SSE)
    S-->>B: event: init (snapshot)
    S->>AI: STAGE A — profile (headers + row sample)
    AI-->>S: MappingProfile (column map, date format, …)
    S-->>B: event: profile
    loop batches (concurrency 3, retry/backoff)
        S->>AI: STAGE B — extract batch (profile pinned)
        AI-->>S: records + skipped
        S->>S: normalize · validate · reconcile indices
        S-->>B: event: batch + event: progress
    end
    S-->>B: event: done { summary }
```

**Key design decisions**
- **Preview is client-side**; the backend re-parses the raw file on confirm and is the source of truth.
- **Two-step import**: `POST` returns a `jobId` (202); a native `EventSource` consumes the stream. An `init` snapshot on every connect makes a mid-job page refresh fully recoverable.
- **Provider isolation**: only `services/ai.service.ts` imports the OpenAI SDK. Swapping models is an env change; swapping providers touches one file.
- **Invariant everywhere**: `imported + skipped === totalRows`, enforced by a final reconciliation pass and unit-tested.
- **SSE hygiene**: no compression on the stream route; correct headers + 15 s heartbeat; a client disconnect never stops the job.

---

## Prompt Engineering Design (the heart of the project)

Accurate extraction from arbitrary CSVs is the primary goal. Five ideas make it reliable.

### 1. Two-stage extraction: profile once, then extract with the profile pinned

Independent batches make independent guesses — batch 1 might read a date as `DD/MM`, batch 4 as `MM/DD`; batch 2 maps `Contact` to phone, batch 5 to notes. That's inconsistency baked into one file.

- **Stage A — Profiling** (`prompts/profiling.prompt.ts`) runs **once**. It sees the headers plus a sample of rows (first 10 + last 5, cells truncated) and returns a **`MappingProfile`**: a per-column map, the file-wide `date_format`, the default `phone_context` dial code, the observed `status_vocabulary`, multi-value columns, and junk-row patterns.
- **Stage B — Extraction** (`prompts/extraction.prompt.ts`) runs per batch with that profile **pinned into every call**, so batch 7 agrees with batch 1. It also carries complete standalone rules, so if profiling fails after retries, extraction proceeds with `profile: null` and still works. **Profiling is an accuracy multiplier, never a single point of failure.**

This also produces a UI artifact — the **mapping chips** — that shows evaluators exactly how the AI understood the file.

### 2. Values over headers — true universality

Headers can be garbage. Both prompts are instructed to infer meaning from **value shapes**: email patterns, phone shapes, date shapes, city/country names, status vocabulary, free text. Headerless files (synthesized `column_1..N`) are mapped purely from values. The extractor is told to trust **values over headers, and headers over column position**, deviating from the profile for a single cell only when its content clearly contradicts it (e.g. an email sitting in a phone column).

### 3. Strict Structured Outputs — the model can't return the wrong shape

Every call uses OpenAI Structured Outputs with a hand-written JSON Schema (`strict: true`, all properties required, `additionalProperties: false`). The model **cannot** omit a field, add a key, or return malformed JSON. Enum coercion is deliberately kept **off the wire** (statuses/sources come back as plain strings) and done server-side — this keeps the schema simple and the model unconstrained where human-like judgement helps.

### 4. Explicit rules for the messy middle

The extraction prompt encodes concrete, testable rules for every hard case:
- **Dates** → `YYYY-MM-DD HH:mm:ss`: ISO, `DD/MM`, `MM-DD-YY`, epoch s/ms, Excel serials; a first component > 12 proves day-first; last-resort locale default.
- **Phones** → split `country_code` / national number for `+`, `00`, `p:`/`tel:` prefixes, brackets/dots/dashes, leading zeros, 12-digit `91…`; never discard digits.
- **Status → enum** and **source → enum** with semantic mapping tables (e.g. "already bought from us" → `SALE_DONE`, "Eden Park Ph-2" → `eden_park`), in any language.
- **Overflow to `crm_note`**: alt emails/phones, unmatched sources, budget/ad-name/keyword columns — each prefixed by its header; real newlines escaped to literal `\n` so one record stays one CSV line.
- **Skip rules**: no email AND no mobile → skipped with a reason.

### 5. The normalization layer — never trust the model

`services/normalize.service.ts` re-checks **every** record before it counts as imported (`normalizeRecord`):
- coerce to trimmed strings, strip unknown keys, escape remaining newlines;
- `crm_status` / `data_source` not in their enums → `""` (case-insensitive match first);
- `created_at` kept only if `new Date()`-parseable (hard rule 3);
- `email` lowercased + regex-validated (invalid text moved to `crm_note`);
- `mobile` reduced to 5–15 digits; `country_code` must match `^\+\d{1,4}$`;
- **final skip enforcement**: no email and no mobile after normalization → skipped, even if the model called it a record.

This is what makes the system **model-agnostic** — swap `OPENAI_MODEL` freely; output stays valid because validity is *enforced here*, not hoped for. `reconcileIndices` then guarantees every input row appears exactly once across records ∪ skipped.

**Token economics.** All-empty columns are dropped; obvious junk rows are pre-filtered without AI; cells are truncated; and `computeBatchSize` adapts — a 6-column file batches at 25 rows, a 60-column monster automatically drops to ~8. A full 2000-row import stays well under a few cents.

---

## Getting started

**Prerequisites:** [Bun](https://bun.sh) ≥ 1.1, Node 20.9+ (for the Next.js client), and an OpenAI API key.

### 1. Backend

```bash
cd server
cp .env.example .env          # then set OPENAI_API_KEY
bun install
bun run dev                   # http://localhost:8000
```

### 2. Frontend

```bash
cd client
cp .env.example .env.local    # NEXT_PUBLIC_API_URL=http://localhost:8000
bun install
bun run dev                   # http://localhost:3000
```

Open http://localhost:3000 and drop a file from [`samples/`](./samples).

### Prompt-tuning harness

Iterate on prompts against any CSV without touching the UI:

```bash
cd server
bun scripts/try-batch.ts ../samples/real_estate_crm.csv
```

It prints the column map, the derived date format / dial code, and the first extracted batch.

---

## Environment variables

### Server (`server/.env`)

| Var | Default | Notes |
|---|---|---|
| `OPENAI_API_KEY` | — **required** | Server crashes on boot if missing. |
| `OPENAI_MODEL` | `gpt-4.1-mini` | `gpt-4o-mini` (cheapest), `gpt-5-mini` (smarter; `temperature` auto-omitted). |
| `PORT` | `8000` | |
| `CLIENT_ORIGIN` | `http://localhost:3000` | CORS allow-list. |
| `BATCH_SIZE` | `25` | Upper bound for adaptive batch sizing. |
| `BATCH_CONCURRENCY` | `3` | Concurrent AI batch calls. |
| `MAX_FILE_SIZE_MB` | `5` | |
| `MAX_ROWS` | `2000` | |

### Client (`client/.env.local`)

| Var | Default |
|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` |

---

## API reference

Errors are always `{ "error": { "code", "message" } }`.

**`GET /health`** → `200 { "status": "ok" }`

**`POST /api/import`** — `multipart/form-data`, field `file`
- Validates extension + mimetype, size ≤ `MAX_FILE_SIZE_MB`, 1..`MAX_ROWS` rows.
- `202 { jobId, totalRows, headers }`
- Errors: `400 INVALID_FILE`, `400 EMPTY_CSV`, `413 FILE_TOO_LARGE`, `422 TOO_MANY_ROWS`.

**`GET /api/import/:jobId/stream`** — Server-Sent Events:

| event | data |
|---|---|
| `init` | `{ status, progress, profile\|null, records[], skipped[] }` (snapshot on connect) |
| `profile` | `MappingProfile` (after Stage A) |
| `batch` | `{ records[], skipped[] }` (incremental) |
| `progress` | `{ processedRows, totalRows, batchesDone, totalBatches, imported, skipped }` |
| `done` | `{ summary }` |
| `error` | `{ message }` |

If the job is already `done` on connect, the server sends `init` + `done` and ends.

**`GET /api/import/:jobId/result`** → `200 { status, profile, summary, records, skipped }` (non-SSE fallback).

---

## Testing

```bash
cd server
bun test
```

33 tests / 51 assertions covering `splitPhone` (`+91`/`+1`/`+44`/`00`/`p:`/leading-zero/unsplittable), `isJsParseableDate`, `normalizeRecord` (enum coercion, newline escaping, email/phone validation, final skip enforcement), `chunk`, `computeBatchSize`, `reconcileIndices` (missing + duplicate), `detectHeaderRow` (header vs headerless), and header dedupe.

---

## Docker

```bash
cd server
docker build -t groweasy-api .
docker run --rm -p 8000:8000 --env-file .env groweasy-api
```

The image uses `oven/bun:1-slim`, installs against the frozen lockfile in production mode, and runs as the non-root `bun` user.

---

## Deployment

The whole app ships as **one native service** on **Render** (no Docker). The build step compiles the client into a static site inside the server's `public/`, and the Express server serves that UI and the `/api` routes from the **same origin** — one process, one port, no CORS, no second service, no build-time API URL to wire.

### Run it locally (both services, one command)

From the repo root:

```bash
bun run start   # production: builds the UI, then serves UI + API on http://localhost:3000
bun run dev     # development: UI (Next, HMR) on :3000 + API (watch) on :8000 — open :3000
```

`start` is the single-port, production-like mode (exactly what Render runs). `dev` keeps hot-reload by running the two dev servers together; you still just open `http://localhost:3000`.

### Deploy to Render

The repo includes a [`render.yaml`](./render.yaml) blueprint. Render's native runtime already includes Bun — no Docker needed. Create a **Web Service** (or use the blueprint) with:

| Setting | Value |
|---|---|
| Runtime | **Node** (ships Bun) |
| Build command | `bun run build` |
| Start command | `bun run start` |
| Health check path | `/health` |

Then set the one required env var, **`OPENAI_API_KEY`** (optionally `OPENAI_MODEL`). Render injects `PORT` and the server binds it via `env.PORT` (defaults to `3000` locally), then serves the whole app at one public URL. SSE streams cleanly because no compression middleware sits near the stream route (it sets `X-Accel-Buffering: no`).

**Env vars** (set on the single Render service)

| Variable | Required | Value |
|---|---|---|
| `OPENAI_API_KEY` | ✅ | your OpenAI key |
| `OPENAI_MODEL` | — | e.g. `gpt-4.1-mini` (defaults to that) |

> `PORT`, `CLIENT_ORIGIN`, and `NEXT_PUBLIC_API_URL` are **not** needed in production: the UI is same-origin. `CLIENT_ORIGIN` only matters for local `bun run dev`, where the client runs separately on `:3000`.

### Universality proof

The six files in [`samples/`](./samples) exercise every rule (Facebook ISO dates, Google `MM/DD` + double-email cell, an Indian CRM with `DD-MM` + ALL-CAPS names + multi-value phones + a real newline, a misspelled-header manual sheet with an Excel-serial date and junk rows, an international file proving nothing is hardcoded to India, and a fully **headerless** dump). To prove true universality, download 2–3 lead/contact CSVs you've never seen and import them — they work with **zero code changes**.

---

## Project structure

```
server/src/
  config/env.ts            # zod-validated env; crashes on boot if invalid
  routes/ controllers/     # thin HTTP layer
  middleware/              # multer upload + central error envelope
  services/
    csv.service.ts         # buffer → { headers, rows }; header detection; ragged rows
    ai.service.ts          # ONLY file importing the OpenAI SDK (provider isolation)
    normalize.service.ts   # normalizeRecord + reconcileIndices (the trust layer)
    job.service.ts         # in-memory job store + SSE subscribers + TTL
    pipeline.service.ts    # profile → batch → normalize → reconcile → broadcast
  prompts/                 # profiling + extraction system prompts
  schemas/                 # zod wire schemas + strict JSON Schemas + types
  utils/                   # phone, dates, batch, retry, text, sse, logger
  scripts/try-batch.ts     # prompt-tuning harness
tests/                     # bun test

client/src/
  app/                     # layout, page state machine, globals
  components/              # dropzone, preview table, progress, mapping chips, results
  hooks/use-import-job.ts  # EventSource consumer
  lib/                     # api, csv, types, constants, utils
```
