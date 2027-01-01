# AI Quality Engineering Context (Vendor-Neutral)

This document provides structured, tool-agnostic context for AI-assisted PR validation, change-impact review, and test generation workflows. It complements [TEST_STRATEGY.md](TEST_STRATEGY.md) and [enterprise-architecture.md](enterprise-architecture.md).

## Non-Negotiable Principles

1. **Advisory only — never replace deterministic gates.** AI-generated test suggestions and root-cause analyses advise human reviewers; merge decisions remain gated by deterministic CI checks (`typecheck`, `spec:validate`, `test:unit`, `test:bvt`, `test:coverage`, `coverage:automation`, `test:enterprise:coverage`).
2. **Fail closed — zero false-pass conversion.** Never mask flaky failures with silent retries, never convert skipped/missing checks into passes, and never enable silent locator auto-healing in CI (`LOCATOR_ADVISOR_MODE` is forced to `diagnose` under `CI=true`).
3. **Synthetic data only.** Use deterministic seeded generators (`packages/quality-core/data.mjs`, `src/data/presets.ts`, `EXPLORATORY_SEED`). Never introduce real customer, member, patient, or credential data.
4. **Honest evidence boundaries.** Report exact executed scope and runtime (e.g., Chromium vs. Firefox/WebKit CWV support; loopback synthetic Task Lab vs. production).

## Target Surfaces & Critical Journeys

| Surface | Entry / Target | Critical Flows to Validate | Mandatory Commands |
|---|---|---|---|
| Local Web + API (Task Lab) | `http://127.0.0.1:4173` (managed by Playwright `webServer`) | Task CRUD lifecycle, hybrid API→UI precondition gates, accessibility (axe + keyboard), security headers + XSS literal rendering, CWV budgets, same-origin network audit, 6-breakpoint responsive layout | `npm run test:bvt`, `npm run test:hybrid`, `npm test`, `npm run coverage:automation -- web api` |
| Synthetic Healthcare Mock | `/api/mock/v1/*` on local server | Seeded member eligibility boundaries, prior authorization decisions, claim lifecycle, idempotency, schema contract validation | `npm run test:healthcare` |
| Specification-Driven (SDD) | `specs/task-lab.yaml` | Schema validation, executable requirement traceability (`REQ-*` / `SDD-*`) | `npm run spec:validate`, `npm run test:sdd` |
| Enterprise Core (`quality-core`) | `packages/quality-core/*` | Reconciliation, FHIR/X12 subset checks, change-impact planning, failure taxonomy, retries, event consumer, redaction, Pact | `npm run test:enterprise:coverage`, `npm run quality:plan -- <paths>` |
| Native Android (opt-in / PR) | Pinned checksum-verified F-Droid Basic APK | Launch, foreground verification, UI-tree accessibility signals, SDD navigation | `npm run test:mobile:android` |

## Change-Impact Guidance

When reviewing a pull request:
- Run `npm run quality:plan -- <changed-files>` to inspect advisory enterprise test impact.
- If `src/api/*` or `demo/server.mjs` changed: prioritize `test:bvt`, `test:hybrid`, `test:security`, `test:contract`, and `test:api`.
- If `src/web/*`, `demo/app.js`, or `demo/index.html` changed: prioritize `test:bvt`, `test:hybrid`, `test:accessibility`, `test:cwv`, `test:network`, and `test:responsive`.
- If `specs/*` or `src/sdd/*` changed: always run `spec:validate`, `test:sdd`, and `coverage:automation -- web api`.

## Explicit Skip Rules (Do Not Generate Tests For)

- **No destructive probes or load/ZAP scans against public external targets** (`demo.playwright.dev`, `jsonplaceholder.typicode.com`, `f-droid.org`, `api.github.com`).
- **No payment processing or real OAuth/production login flows** (the reference app uses isolated `X-Test-Session` headers by design).
- **No unseeded random inputs** that cannot be replayed from a recorded seed.
- **No hardcoded credentials, tokens, or personal cloud usernames** in source, configs, or docs.
