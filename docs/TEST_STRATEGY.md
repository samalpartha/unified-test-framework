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
