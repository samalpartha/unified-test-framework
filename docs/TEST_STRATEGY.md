# Test architecture and coverage model

## Test target and ownership

Task Lab is a deliberately small, original practice application with an accessible web UI and JSON API backed by isolated in-memory test sessions. The default runs entirely on 127.0.0.1. It is not a production service or a production authentication design. Each test owns its session and may create/delete its own data. A single public repository contains the app, tests, specs and CI; no account, paid device cloud, secrets or third-party service is required for the default suite.

The existing public examples stay intact but are explicitly selected: Playwright TodoMVC, JSONPlaceholder (simulated create only), F-Droid repository and GitHub REST metadata. F-Droid Basic Android APK is pinned and checksum-verified in CI. No load, scanning, destructive security probes, spam or credential tests target these external services. Public uptime/network errors are environment failures and are never counted as local passes.

## Layered design

| Concern | Implementation and evidence |
|---|---|
| Web UI | Playwright, role-based selectors, isolated browser contexts, Chromium, optional Firefox/WebKit/mobile viewport matrix |
| API | Playwright request, JSON contract schema, status/body/state assertions, isolation, concurrent writes, deterministic fixtures |
| Native mobile | Mobilewright Android, F-Droid Basic, device foreground/app process, navigation tree, named tabs, SDD and exploratory relaunch/navigation; iOS template is a separate project requiring a configured app on macOS |
| SDD | YAML requirements/scenarios, schema validation, enumerated actions, channel adapters, executable assertions, requirement identifiers and attached source specs |
| Accessibility | axe-core WCAG 2/2.1 A/AA rule tags, keyboard behavior, positive violation control, editable-host oracle; Android view-tree accessibility proxies, human review still required |
| Quality gates | BVT then full local regression on each PR, fail on flaky CI tests; unit and SDD validation, separate mutation and load gates; aggregate reports without masking job errors |
| Security | Local unauthorized request, cross-session resource isolation, malformed/incorrect media type and extra-field input, CSP, frame/header checks, safe text rendering. Not penetration testing or production identity certification. |
| Performance | k6 loopback-only bounded smoke, load, stress, spike and 60-second short soak profiles, response/data checks, p95/error-rate/request-count thresholds |
| Mutation | Stryker on demo/domain.mjs only, no claim about whole-repo mutation coverage |
| Failure recovery | Routed network failure, retry workflow, state invariant and reload checks |
| Reporting | Allure Playwright test steps, tags, traces, screenshots and axe/spec JSON; k6 and Stryker native summaries attached to synthesized gate results with real exit status |
| Exploratory | Seeded API/UI model walks with replay attachments; native navigation exercise, manual charters below |

## Test design

- Boundary values include 0, 1, 2, 79, 80, 81 for a 1–80-character title; UI covers outer boundaries and API covers all six. No arbitrary test data.
- Equivalence partitions include null, numeric, object, whitespace, Unicode, and valid trimmed input. The test asserts status and normalized value or no write.
- Decision table: validity × presence of session × extra fields. Generated mixed-level pairwise rows exercise selected combinations, not all combinations or security authorization rules.
- State transition: active → completed → active, deletion, and rejected illegal transitions; after rejection verify no change.
- Orthogonal array: actual OA(9,4,3,2), four 3-level factors, exact pair balance independently checked by the unit suite. API adapters vary title-length class, input format, existing state and follow-up action. When input is invalid, downstream action is intentionally suppressed; pairwise input coverage does not mean every conditional action executed. Add full combinations for safety-critical interactions.
- Stateful seeded exploration: deterministic sequence of actions with an independent state model; record seed and action history as Allure evidence. This is automated exploration, not a substitute for human exploratory judgment.
- Contract checks current app's task object schema and status codes. For stronger provider/consumer compatibility, add an external OpenAPI/Pact versioned contract using an owned service.
- A11y oracle: the contenteditable cases draw on the public [axe-core PR #5653](https://github.com/dequelabs/axe-core/pull/5653). The released axe engine is not assumed to include that pending PR. Capture raw rule results as diagnostics and assert browser focus independently; known hidden-button sentinel prevents a vacuous zero-violation gate.

## Specification-driven development workflow

1. Establish requirement and acceptance criteria before implementation. Use stable IDs REQ-CHANNEL-N and unique SDD-CHANNEL-N.
2. Define channel, title, tags and ordered steps in specs/task-lab.yaml. Use the approved action vocabulary. Never execute commands from YAML.
3. Run npm run spec:validate. Invalid schema, duplicate IDs, unknown action, missing assertion, and invalid initial web/mobile action fail.
4. Add an adapter action only with explicit schema and test changes. Use typed API/UI assertions for expected effects, not raw sleeps.
5. Execute npm run test:sdd for local web/API; use npm run test:mobile:android -- --grep SDD- for native. Requirement and scenario IDs appear in test results and the specification is attached. artifacts/traceability.json is a static inventory, not an execution claim.
6. Review the requirement evidence with test failures, retry details, and deviations. Do not use a successful local suite as a substitute for production or device verification.

## Human exploratory and ad hoc charters

| Channel | Charter | Evidence to capture |
|---|---|---|
| Web | Tab/Shift+Tab, focus order, zoom 200%, keyboard-only task lifecycle, screen-reader announcements, contrast, long/Unicode input, refresh and Back navigation | Steps, screenshot, browser, expected vs observed |
| API | Error semantics, inconsistent payloads, idempotency/retry behavior, malformed requests, parallel sessions, API-to-UI consistency, response size | Sanitized request and response, correlation ID, seed |
| Android/iOS | Orientation, text size, TalkBack/VoiceOver, gesture alternative, foreground/background, offline/reconnect, low power, app install/upgrade, interruptions, permissions denied/granted, localization | Device/OS/app version, video or snapshot, steps |
| Security | Threat model, least privilege, authorization and session lifetime, secret handling, dependency scan, redacted logs | Authorized scope, impact, reproducible test |
| Performance | Compare profile to agreed SLO on owned target, warm-up, steady state, fail thresholds, sustained duration | Hardware/runtime, VUs, requests, p95 and errors |

Human and production-specific work is not auto-marked passing. Visual pixel comparison requires reviewed baselines per browser/OS; device installation, offline behavior, screen-reader usability, localization, chaos, authenticated penetration tests, sustained capacity, production SLAs and disaster recovery need target-specific requirements and permission. Use the framework hooks for these, not fabricated generic pass tests.

## Exit criteria

- No failed local BVT/required regression or typecheck; fail-on-flaky CI results.
- SDD schema and generated-design invariants pass. Every expected requirement has observable assertions.
- Automated accessibility gate has zero selected axe violations on Task Lab (not a full WCAG compliance certification).
- Mutation score at least 80% for selected domain module; investigate surviving, errored or untested mutants.
- k6 checks >99%, requests >0, failed requests <1%, HTTP p95 <500 ms under bounded local profile; tune thresholds to real product SLAs and baseline.
- A failed or skipped public/device run is reported honestly and tracked separately. Never report discovery/listing as execution, or job start as a pass.
- Reports and source are reproducible using npm ci and exact commit; retain CI artifacts and independently verified results.

## Workflow Diagrams

### Hybrid API-Gated UI Execution (`@hybrid`)

```mermaid
flowchart LR
    subgraph API["API Precondition Gate (~20-200ms)"]
        A1["HTTP Status & Latency"]
        A2["Security & Forbidden Headers"]
        A3["Body / Schema Markers"]
    end

    GATE{"All Preconditions Pass?"}

    subgraph UI["Browser Verification"]
        U1["Navigate & Render"]
        U2["User Workflow"]
        U3["API Post-Verification"]
    end

    API --> GATE
    GATE -->|Yes| UI
    GATE -->|No| FAIL["Fail Fast with JSON Evidence"]
```

### Fail-Closed Locator Advisor (`@intelligence`)

```mermaid
flowchart TD
    START["Primary Locator"] -->|visible| OK["Continue Test"]
    START -->|not found| S1["1. Split Comma Selector"]
    S1 -->|miss| S2["2. Locator Registry"]
    S2 -->|miss| S3["3. Fuzzy Semantic Hints"]
    S3 -->|miss| S4["4. Structural Region Proximity"]

    S1 -->|found| MODE{"Mode & Environment"}
    S2 -->|found| MODE
    S3 -->|found| MODE
    S4 -->|found| MODE
    S4 -->|miss| ERR["Throw LocatorDiagnosticError"]

    MODE -->|"CI=true or diagnose (default)"| DIAG["Attach Promotion JSON & Fail Closed"]
    MODE -->|"Local opt-in heal-warn"| WARN["Stamp locator-healed Annotation (Excluded from Clean Gate)"]
```

### Tiered CI/CD Execution

```mermaid
graph LR
    PR["Push / Pull Request"] --> STATIC["typecheck · lint · spec:validate · unit"]
    STATIC --> BVT["BVT + Full Local Web/API + Coverage Gate"]
    PR --> ENT["Enterprise Core · Postgres/Kafka · Mutation · k6 · Secret Scan"]
    PR --> AND["Android Emulator (PR)"]

    NIGHTLY["Nightly Cron (07:00 UTC)"] --> XB["Cross-Browser Matrix"]
    NIGHTLY --> ZAP["Passive OWASP ZAP"]
    NIGHTLY --> BVT

    BVT --> ALLURE["Consolidated Allure + JUnit XML"]
    ENT --> ALLURE
    XB --> ALLURE
    ZAP --> ALLURE
```

## Tag Taxonomy

| Category | Tags | Purpose |
|---|---|---|
| Execution tiers | `@smoke`, `@bvt`, `@regression`, `@uat`, `@integration` | Gate frequency and functional breadth |
| Hybrid & journeys | `@hybrid`, `@e2e_flow` | Fast HTTP preconditions gating browser flows |
| Test design | `@boundary`, `@partition`, `@state`, `@orthogonal`, `@pairwise`, `@decision`, `@exploratory`, `@adhoc` | Systematic black-box and stateful coverage |
| Performance & CWV | `@cwv`, `@performance` | Browser LCP/CLS/TTFB/page-weight budgets (Chromium CWV + universal navigation/resource metrics) |
| Network & hygiene | `@network`, `@hygiene`, `@security`, `@resilience`, `@negative`, `@concurrency` | Same-origin egress, degraded-mode asset blocking, leaked-header checks, redirect chains, link audits |
| Experience & devices | `@accessibility`, `@oracle`, `@responsive`, `@cross_device`, `@visual`, `@localization`, `@compatibility`, `@ab` | WCAG/axe scans, 6-breakpoint matrix, visual sentinel, locale checks |
| Quality intelligence & domain | `@intelligence`, `@contract`, `@healthcare`, `@test-data` | Fail-closed `LocatorAdvisor`, role manifests, seeded presets, payer contracts |

## Troubleshooting

- **Playwright browsers missing on CI or fresh machines:** Run `npx playwright install --with-deps chromium` (or add `firefox webkit` for `npm run test:cross-browser`).
- **Windows PowerShell script execution policy blocks `npm`:** Invoke `npm.cmd` (or adjust user execution policy) when running commands from Windows PowerShell 5.1.
- **`LocatorAdvisor` ignores `LOCATOR_ADVISOR_MODE=heal-warn` in CI:** Intentional fail-closed safeguard (`resolveAdvisorMode` always enforces `diagnose` whenever `CI` is truthy). Use `heal-warn` locally only, and promote suggested selectors from `locator-diagnostic` attachments into your page object or `locator-registry.ts`.
- **Automation coverage gate fails on a passing test with `locator-healed`:** Intentional. `cleanPass()` in `scripts/automation-coverage.mjs` excludes healed tests so broken selectors cannot silently satisfy release gates.
- **Rate limiting (HTTP 429) on external targets:** `auditLinks()` in `src/api/http-hygiene.ts` reports HTTP 429 entries separately under `rateLimited` rather than conflating them with 404/5xx broken links. Keep public checks opt-in and low-concurrency.
- **Allure report is empty:** Ensure tests wrote into `allure-results/` (check `ALLURE_RESULTS_DIR`) before running `npm run report:allure` (requires Java 17+).
