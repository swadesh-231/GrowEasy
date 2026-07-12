# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

GrowEasy is an AI-powered CSV lead importer: given a CSV of any shape (any tool, industry, language, or no header row at all), it extracts 15 fixed CRM fields. **`prd.md` is the single source of truth** — read it before non-trivial work. AI provider is **OpenAI only**.

## Layout & commands

Two independent projects, no root workspace. Run commands inside each.

**`server/`** — Bun + Express 5 + strict TS (the API + AI pipeline):
```bash
bun install
cp .env.example .env          # set OPENAI_API_KEY (required; server crashes at boot without it)
bun run dev                   # watch mode on :8000
bun test                      # unit suite (pure functions; no API key needed)
bun test tests/unit.test.ts   # single file
bunx tsc --noEmit             # typecheck
bun scripts/try-batch.ts ../samples/real_estate_crm.csv   # prompt-tuning harness (needs a real key)
```

**`client/`** — Next.js 16 (App Router, RSC) + Tailwind v4:
```bash
bun install
cp .env.example .env.local     # NEXT_PUBLIC_API_URL=http://localhost:8000
bun run dev                    # :3000
bun run build                  # prod build (also typechecks + static-generates)
bun run lint                   # eslint (Next 16 removed `next lint`; `next build` no longer lints)
```

## Architecture (the parts that span files)

**Request lifecycle.** `POST /api/import` parses+validates the CSV, creates an in-memory job, returns `202 { jobId }`, and fires `runPipeline` **without awaiting**. The client then opens `GET /api/import/:jobId/stream` (SSE). An `init` snapshot on every connect makes a mid-job refresh or a transport drop fully recoverable. A client disconnect never stops the job. `/result` is a non-SSE fallback.

**Two-stage AI (`services/pipeline.service.ts`).** Stage A profiles the file **once** (`profiling.prompt.ts` → a `MappingProfile`: column map, date format, dial code, status vocab). Stage B extracts each batch (`extraction.prompt.ts`) with that profile **pinned into every call**, so all batches agree. If profiling fails after retries, extraction proceeds with `profile: null` — the extraction prompt is fully standalone. Batches run through a bounded promise pool with retry/backoff; a dead batch skips its rows rather than failing the job.

**The trust boundary.** The AI's output is never trusted. `services/normalize.service.ts` re-checks every record (`normalizeRecord`): enum coercion, `new Date()`-parseable dates, email/phone validation, and final skip enforcement. `reconcileIndices` guarantees the invariant **`imported + skipped === totalRows`** (missing rows → skipped, duplicates → first wins). Swapping `OPENAI_MODEL` is safe because validity is *enforced here*, not hoped for.

**Contracts.** Types + Zod wire schemas live in `server/src/schemas/crm.schema.ts`, mirrored (hand-copied) in `client/src/lib/types.ts`. Wire schemas keep `crm_status`/`data_source` as **plain strings** — enum coercion happens server-side in `normalizeRecord`, never on the wire.

## Conventions that are easy to break

- **Universality is binding.** Never special-case sample files, their headers, or their values in code or prompts. The *only* allowed fixed vocabulary is the 15 CRM fields, the 4 `crm_status` enums, and the 5 `data_source` enums. Column meaning must be inferable from **values, not just headers**.
- **Provider isolation.** `services/ai.service.ts` is the ONLY file that imports the OpenAI SDK. Structured Outputs use hand-written strict JSON Schemas in `schemas/openai.schema.ts` (all props required, `additionalProperties: false`), re-validated with Zod after parsing.
- **Prompts are the primary evaluation surface.** `prompts/*.prompt.ts` are transcribed verbatim from `prd.md` §4.3/§4.4. Tune them with `scripts/try-batch.ts`, not in the UI.
- **GPT-5 models** (`OPENAI_MODEL` starting `gpt-5`) reject an explicit `temperature`; `IS_GPT5` in `config/env.ts` handles this — don't hardcode temperature in `ai.service.ts`.
- **SSE hygiene.** No compression middleware anywhere near the stream route; keep the heartbeat and the no-buffering headers in `utils/sse.ts`.
- **Ignore `server/CLAUDE.md`'s "don't use express" line.** The PRD mandates Express 5 and the project is built on it; that nested file is boilerplate Bun guidance, not a directive for this repo.
- **`client/AGENTS.md`:** Next.js 16 has real breaking changes (async `params`/`searchParams`, Turbopack default, `next lint` removed). Consult `node_modules/next/dist/docs/` before using unfamiliar Next APIs.
- Keep pure functions pure and exported (`splitPhone`, `isJsParseableDate`, `normalizeRecord`, `reconcileIndices`, `detectHeaderRow`, `chunk`, `computeBatchSize`, `truncateCell`) — they are unit-tested directly.
