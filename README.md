[![Tests](https://github.com/samalpartha/unified-test-framework/actions/workflows/web-api.yml/badge.svg)](https://github.com/samalpartha/unified-test-framework/actions/workflows/web-api.yml)

# Unified Test Framework v2.0

Playwright for Web and API, Mobilewright for native Android/iOS, with specification-driven development, test-design generators, automated accessibility, security checks, k6 performance profiles, mutation testing and consolidated Allure evidence.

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

Set ANDROID_DEVICE_ID explicitly if multiple devices are attached, as the ADB helper rejects ambiguity. The Android public demo runs only F-Droid tests. The iOS project selects the existing user-app template separately, with IOS_BUNDLE_ID/IOS_DEVICE_NAME and test credentials configured. No iOS test is asserted as executed without a real simulator and suitable app. Native view-tree checks are accessibility signals, not full TalkBack/VoiceOver coverage. The original F-Droid UI dump is susceptible to emulator infrastructure failures; those remain visible and CI fails on flaky runs.

## Allure and CI

`npm run report:clean` resets old results. Playwright and Mobilewright write separate result directories, while k6 and Stryker contribute gate summaries and raw JSON attachments. `npm run report:allure` merges existing result directories into `allure-report/` (requires Java). Keep result directories for separate runs when comparing outcomes; generated reports and artifacts are ignored by Git. The pipeline runs typecheck, SDD validation, unit, BVT, full local browser/API, mutation, performance, enterprise coverage and real PostgreSQL/Kafka integration. Android runs on pull requests; optional dispatch inputs run Android, public checks, cross-browser and passive ZAP. The report job downloads artifacts even if a test job fails; report generation never converts a failed suite into a passing gate.

## Layout

```
demo/                         original local Task Lab + testable domain policy
src/design/                   BVA, equivalence partitions, pairwise, OA L9, state model
src/sdd/                      strict schema and YAML loader
src/fixtures/                 isolated sessions and existing public API/Web fixtures
specs/                        channel-independent requirement/scenario declarations
tests/local-web/              Playwright, accessibility, reliability, model-based exploration
tests/local-api/              contracts, model-based and generated design cases
tests/unit/                   domain/design/SDD/report assertions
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

## Contributing

[Contribution guide](CONTRIBUTING.md). New features need observable tests and reviewed specifications. Use approved test targets and keep failures, skipped device runs and evidence intact. MIT, see [LICENSE](LICENSE).

### Code coverage, automation coverage and acceptance

- `npm run test:coverage`: unit + owned Web/API tests with separate Node and Chromium code coverage, per-file thresholds, HTML/LCOV/JSON, and Allure gate evidence.
- `npm run coverage:automation -- web api`: observed scenario/requirement and technique coverage; missing, skipped or flaky cases do not earn credit.
- `npm run test:ab`, `npm run test:uat`, `npm run test:integration`, `npm run test:unit`: independent test suites.
- See [Coverage and gates](docs/COVERAGE.md) and [UAT checklist](docs/UAT.md) for precise scope and limitations.

### Synthetic healthcare payer mock

`npm run test:healthcare` exercises an isolated, fictional mock service with seed-based test data, JSON Schema contracts, eligibility, network, prior authorization, claim lifecycle and idempotency. See [Synthetic healthcare payer reference suite](docs/HEALTHCARE_MOCK.md).

## Enterprise architecture and reference quality core

See [enterprise architecture](docs/enterprise-architecture.md) for the executable
enterprise test matrix, evidence boundaries, container-backed database/event adapters,
Pact consumer/provider verification, synthetic healthcare interoperability, resilient
service virtualization, change-aware selection, requirement gates and package CLI.
Run `npm run test:enterprise:coverage` for the scoped enterprise quality gate.
The package is tested as an installable tarball; it is not yet published to npm.
