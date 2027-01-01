# Advisory AI PR Validation Agent Instructions (KaneAI Template)

Use [docs/AI_TEST_CONTEXT.md](../../docs/AI_TEST_CONTEXT.md) as the authoritative source of truth for application scope, deterministic gates, and skip rules.

## Role in This Repository

- Operate strictly as **advisory PR validation** (suggested test cases, root-cause analysis, and diff-based coverage gaps).
- Do **not** override or bypass deterministic CI gates (`typecheck`, `spec:validate`, `test:unit`, `test:bvt`, `test:coverage`, `coverage:automation`, `test:enterprise:coverage`).

## Critical Flows

1. Task Lab hybrid API→UI lifecycle (`/` + `/health` + `/api/todos` with `X-Test-Session`).
2. Accessibility: keyboard-only workflow and WCAG 2.1 A/AA automated scan.
3. Security hygiene: strict CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, absence of `X-Powered-By` / `Server`, and literal XSS rendering.
4. Network isolation: zero unexpected cross-origin egress and graceful degradation when non-critical assets fail.
5. Responsive layout: zero horizontal overflow across the 6 breakpoints in `src/config/viewports.ts`.

## Constraints & Skip Rules

- Never execute load tests, security scanners, or mutating writes against public demo sites.
- Never assume real patient/member data, real payments, or production identity providers.
- Never recommend disabling `failOnFlakyTests` or enabling silent locator auto-healing in CI (`LOCATOR_ADVISOR_MODE` must remain `diagnose` in CI).
