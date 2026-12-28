# Unified Test Framework

[![MIT License](https://img.shields.io/badge/License-MIT-22C55E.svg)](LICENSE)
[![Tests](https://github.com/samalpartha/unified-test-framework/actions/workflows/web-api.yml/badge.svg)](https://github.com/samalpartha/unified-test-framework/actions/workflows/web-api.yml)
[![Node.js 22.12+](https://img.shields.io/badge/Node.js-22.12%2B-339933?logo=node.js&logoColor=white)](package.json)
[![Playwright](https://img.shields.io/badge/Web%20%26%20API-Playwright-2EAD33)](playwright.config.ts)
[![Mobilewright](https://img.shields.io/badge/Native-Mobilewright-2563EB)](playwright.mobile.config.ts)

An open-source, specification-driven quality engineering reference framework for Web, API and native mobile applications. Built to demonstrate enterprise test architecture with testable requirements, reproducible data, service virtualization, independent quality gates and consolidated evidence. Designed for adoption across industries, including regulated healthcare payer workflows, without relying on proprietary systems or real member data.

**One repository, multiple execution engines, traceable quality decisions.**

[Quick start](#quick-start) · [Architecture](#architecture) · [Capability matrix](#capability-matrix) · [Validation evidence](#validation-evidence) · [Test targets](#test-targets) · [Contributing](#contributing) · [License](#license)

## Architecture

![Logical architecture: specifications and risk-aware orchestration feed Playwright, Mobilewright, enterprise test modules and specialized runners; isolated targets feed evidence gates and consolidated Allure reports.](docs/architecture.svg)

The diagram is a logical view, not a claim that every runner targets every service. Playwright and Mobilewright retain ownership of the Web/API and native execution engines. The independently installable quality-core package provides data, resilience, payer, trace and test-selection utilities. Full suites remain the CI gate; changed-file selection is advisory. See [architecture decisions and production integration](docs/enterprise-architecture.md) and the [editable diagram source](docs/architecture.dot).

## Capability matrix

| Quality area | Implemented scope |
|---|---|
| Functional and acceptance | Unit, integration, smoke, BVT, regression, automated UAT scenarios, deterministic A/B allocation, cross-channel assertions |
| Specification-driven development | Strict YAML scenarios, explicit requirement IDs, observed requirement/technique coverage gates |
| Systematic test design | Boundary value analysis, equivalence partitioning, state transitions, OA(9,4,3,2), pairwise decision tables |
| Exploration | Seeded ad hoc and exploratory checks, replayable data and documented human charters |
| Web and mobile | Chromium, Firefox, WebKit, mobile Web, Android native; iOS user-app template |
| Accessibility and visual | axe-core, keyboard/focus oracles, Android UI-tree signals, same-run visual checks, Unicode/localization/responsive checks |
| API and service virtualization | JSON Schema and Pact consumer/provider verification, deterministic synthetic test data, mock services |
| Security and privacy | Authorization-negative checks, isolation, security headers, passive OWASP ZAP, dependency audit/SBOM, structured-field redaction |
| Performance and resilience | k6 smoke/load/spike/stress/soak, retries, transport errors, idempotency, restore/reconciliation |
| Data and distributed systems | SQLite constraints/transactions/ETL, real containerized PostgreSQL and Kafka, duplicate/stale/out-of-order event checks |
| Healthcare reference suite | Fictional eligibility, enrollment, network, prior authorization, claims, appeals, pharmacy; FHIR graph, X12 transaction correlation, HL7 v2 acknowledgments, cross-format reconciliation, COB ledger, durable exchange replay and access-policy fixtures |
| Code and automation coverage | V8/c8 code coverage, per-file thresholds, Stryker mutation, observed requirement and technique coverage |
| Quality intelligence | Advisory risk/change-impact selection, synthetic selection benchmark, failure taxonomy, correlated traces, offline AI-output checks |
| Delivery and evidence | GitHub Actions, reusable workflow, local Docker/Compose, tarball installation smoke check, Allure and raw artifacts |

## Validation evidence

The following results refer to the December 27, 2026 enterprise implementation, before this documentation update. Each result is scoped to the listed suite.

| Verified scope | Observed result |
|---|---:|
| Local owned Web/API suite | 68/68 passed |
| Unit tests | 23/23 passed |
| Enterprise tests | 19/19 passed |
| Android emulator | 5/5 passed, no flakes |
| Cross-browser and mobile Web | 76/76 passed |
| Opt-in public Web/API | 7/7 passed |
| Real PostgreSQL and Kafka | 2/2 passed |
| Mutation, demo/domain.mjs only | 51/51 mutants killed |
| Enterprise code coverage, five instrumented modules | 100% lines, 97.84% branches |
| Passive ZAP against local synthetic app | 0 failed rules, 2 warnings |
| k6 owned-loopback smoke | CI thresholds passed |

Evidence: [PR validation run #57](https://github.com/samalpartha/unified-test-framework/actions/runs/52167552140), [extended run #58](https://github.com/samalpartha/unified-test-framework/actions/runs/52167712295), [public-job run #54](https://github.com/samalpartha/unified-test-framework/actions/runs/52166939239) (public checks passed; an unrelated ZAP container startup failure was fixed in later runs), and [validation history](docs/VALIDATION.md). CI artifacts have finite retention.

The framework is a reference implementation, not production certification. iOS execution, human UAT sign-off, production-scale performance, full FHIR/X12 conformance, live LLM evaluation and independent downstream adoption remain unverified. The synthetic payer rules do not represent any real insurer.

## Quick start

Node.js 22.12+ (latest Node 22 LTS recommended). Java 17+ for Allure generation, k6 for performance, and Android SDK/ADB or Xcode for native devices.

```bash
npm ci
npx playwright install chromium
npm run report:clean
npm run typecheck
npm run test:unit
npm run spec:validate
npm run test:bvt
npm test
npm run test:mutation
npm run test:enterprise:coverage
npm run report:allure
npm run report:open
```

The default checks run against an original local Task Lab app (UI + API), bound to 127.0.0.1. Playwright starts and stops it automatically. No account, network dependency or secrets. Use `npm run demo` and open http://127.0.0.1:4173 to explore manually. Stop the demo before running automated tests. See [test strategy](docs/TEST_STRATEGY.md) for scope, coverage, charters and quality gates.

## Test targets

| Channel | Free target | Command |
|---|---|---|
| Web + API | Owned Task Lab, offline | `npm test` |
| Public Web | [Playwright TodoMVC](https://demo.playwright.dev/todomvc) | `npx playwright test --project=public-web` |
| Public API | [JSONPlaceholder](https://jsonplaceholder.typicode.com), F-Droid index and GitHub public metadata | `npm run test:public` |
| Native Android | [F-Droid Basic](https://f-droid.org/packages/org.fdroid.basic/), pin in CI | `npm run test:mobile:android` |
| Native iOS | Existing app template; bring authorized app and simulator | `npm run test:mobile:ios` |
| Mobile Web | Chromium mobile viewport/device emulation | `npm run test:cross-browser` |

Public tests are explicitly opted in, single worker, and do not run load or security probes. JSONPlaceholder's POST is a documented simulated resource creation, not persistent remote data. Public availability and device issues remain distinct from local product failures. The large APK checksum test in the public API suite requires `VERIFY_PUBLIC_APK=1`; Android CI always verifies the downloaded APK before installation. Prefer a dedicated emulator; the native suite launches the pinned F-Droid app and grants notification permission. Never run on personal devices without permission.

## Suites and test design

| Command | Scope |
|---|---|
| `npm run test:smoke` | Basic service and application behavior |
| `npm run test:bvt` | Build-verification gates |
| `npm run test:regression` | Functional, negative and resilience checks |
| `npm run test:accessibility` | axe-core, keyboard behavior and focus oracles |
| `npm run test:security` | Loopback-only isolation, malformed input, authorization-negative and browser security assertions |
| `npm run test:contract` | JSON response contract |
| `npm run test:design` | Boundary, equivalence partition, state transition, L9 orthogonal array, pairwise decision table |
| `npm run test:sdd` | YAML-driven Web and API scenarios |
| `npm run test:exploratory` / `test:adhoc` | Reproducible seeded API and UI exploration |
| `npm run test:mutation` | Stryker domain mutation gate, threshold 80% |
| `npm run test:performance` | k6 owned local smoke; set K6_PROFILE to load, spike, stress or soak |
| `npm run test:cross-browser` | Install Chromium/Firefox/WebKit first; desktop and mobile Web |
| `npm run test:mobile:bvt` / `test:mobile:accessibility` | Android native subset |

Use `npm test -- --grep @state` or another tag for selected runs. Use `EXPLORATORY_SEED` to replay deterministic sequences. The default test run intentionally excludes native, public, performance and mutation projects.

## Native setup

```bash
npx mobilewright doctor
npx mobilewright devices
# install pinned F-Droid APK on a dedicated Android emulator (see workflow)
npm run test:mobile:android -- --list
npm run test:mobile:android
```

Set ANDROID_DEVICE_ID explicitly if multiple devices are attached, as the ADB helper rejects ambiguity. The Android public demo runs only F-Droid tests. The iOS project selects the existing user-app template separately, with IOS_BUNDLE_ID/IOS_DEVICE_NAME and test credentials configured. No iOS test is asserted as executed without a real simulator and suitable app. Native view-tree checks are accessibility signals, not full TalkBack/VoiceOver coverage. The Android launch helper resolves and activates the exact installed activity, polls the foreground state and preserves infrastructure failures in the results. CI fails on flaky runs.

## Allure and CI

`npm run report:clean` resets old results. Playwright and Mobilewright write separate result directories, while k6 and Stryker contribute gate summaries and raw JSON attachments. `npm run report:allure` merges existing result directories into `allure-report/` (requires Java). Keep result directories for separate runs when comparing outcomes; generated reports and artifacts are ignored by Git. The pipeline runs typecheck, SDD validation, unit, BVT, full local browser/API, mutation, performance, enterprise coverage and real PostgreSQL/Kafka integration. Android runs on pull requests; optional dispatch inputs run Android, public checks, cross-browser and passive ZAP. The report job downloads artifacts even if a test job fails; report generation never converts a failed suite into a passing gate.

## Layout

```
demo/                         original local Task Lab + testable domain policy
contracts/                    contract definitions
packages/quality-core/        installable enterprise utilities and CLI
src/design/                   BVA, equivalence partitions, pairwise, OA L9, state model
src/sdd/                      strict schema and YAML loader
src/fixtures/                 isolated sessions and existing public API/Web fixtures
specs/                        channel-independent requirement/scenario declarations
tests/local-web/              Playwright, accessibility, reliability, model-based exploration
tests/local-api/              contracts, model-based and generated design cases
tests/unit/                   domain/design/SDD/report assertions
tests/enterprise/              core utilities, Pact, payer, trace tests
tests/infrastructure/         real PostgreSQL and Kafka checks
tests/web/                    public TodoMVC
tests/api/                    public API checks
tests/mobile/                 Android F-Droid Basic
tests/mobile-template/        iOS/user-app template
performance/                  k6 loopback-only bounded scenarios
scripts/                      report converters, static traceability, runners
.github/workflows/            quality gates and consolidated evidence
```

## Project provenance

Part of the accessibility oracle is inspired by [axe-core issue #5651](https://github.com/dequelabs/axe-core/issues/5651) and [PR #5653](https://github.com/dequelabs/axe-core/pull/5653). The framework uses the released axe package, not an unmerged change. Browser-based focus assertions and raw scan evidence distinguish independently observed behavior from package rule results. The new domain, fixture and test code is AI-assisted; independent human review and downstream adoption are not inferred from local tests.

## Code coverage, automation coverage and acceptance

- `npm run test:coverage`: unit + owned Web/API tests with separate Node and Chromium code coverage, per-file thresholds, HTML/LCOV/JSON, and Allure gate evidence.
- `npm run coverage:automation -- web api`: observed scenario/requirement and technique coverage; missing, skipped or flaky cases do not earn credit.
- `npm run test:ab`, `npm run test:uat`, `npm run test:integration`, `npm run test:unit`: independent test suites.
- See [Coverage and gates](docs/COVERAGE.md) and [UAT checklist](docs/UAT.md) for precise scope and limitations.

## Synthetic healthcare payer mock

`npm run test:healthcare` exercises an isolated, fictional mock service with seed-based test data, JSON Schema contracts, eligibility, network, prior authorization, claim lifecycle and idempotency. See [Synthetic healthcare payer reference suite](docs/HEALTHCARE_MOCK.md). Run `npm run test:healthcare:interop` for the additional mandatory enterprise scenarios and see [Healthcare interoperability and enterprise assurance](docs/HEALTHCARE_INTEROPERABILITY.md) for exact fixture profiles, evidence and production integration boundaries.

## Enterprise architecture and reference quality core

See [enterprise architecture](docs/enterprise-architecture.md) for the executable
enterprise test matrix, evidence boundaries, container-backed database/event adapters,
Pact consumer/provider verification, synthetic healthcare interoperability, resilient
service virtualization, change-aware selection, requirement gates and package CLI.
Run `npm run test:enterprise:coverage` for the scoped enterprise quality gate.
The package is tested as an installable tarball; it is not yet published to npm.

## Enterprise quick run

```bash
npm run test:enterprise:coverage
npm run quality:plan -- packages/quality-core/data.mjs
npm run quality:benchmark
npm run quality:package-smoke

docker compose -f compose.enterprise.yml up -d --wait
npm run test:infrastructure
docker compose -f compose.enterprise.yml down -v
npm run report:allure
```

Keep full-suite execution as the release gate. Use the synthetic benchmark to evaluate advisory selection, not to claim production savings or defect recall. Run the Compose commands only in an isolated test environment; the final command removes the local test volumes.

## Documentation

- [Test strategy and test design](docs/TEST_STRATEGY.md)
- [Enterprise architecture and boundaries](docs/enterprise-architecture.md)
- [Coverage and quality gates](docs/COVERAGE.md)
- [Synthetic healthcare mock](docs/HEALTHCARE_MOCK.md)
- [Healthcare interoperability and enterprise assurance](docs/HEALTHCARE_INTEROPERABILITY.md)
- [Human UAT checklist](docs/UAT.md)
- [Validation history](docs/VALIDATION.md)
- [Architecture decision record](docs/adr/0001-enterprise-core.md)
- [Quality-core package](packages/quality-core/README.md)
- [Security policy](SECURITY.md)

## Contributing

See the [contribution guide](CONTRIBUTING.md). New features need observable tests and reviewed specifications. Use approved test targets, synthetic data and explicit evidence scopes. Reproducible issues, test cases, integration adapters and independent feedback are welcome.

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Partha Sarathi Samal. The [quality-core package](packages/quality-core/LICENSE) retains the same license. Third-party dependencies retain their respective licenses.
