# Unified Test Framework

[![MIT License](https://img.shields.io/badge/License-MIT-22C55E.svg)](LICENSE)
[![Tests](https://github.com/samalpartha/unified-test-framework/actions/workflows/web-api.yml/badge.svg)](https://github.com/samalpartha/unified-test-framework/actions/workflows/web-api.yml)
[![Node.js 22.12+](https://img.shields.io/badge/Node.js-22.12%2B-339933?logo=node.js&logoColor=white)](package.json)
[![Playwright](https://img.shields.io/badge/Web%20%26%20API-Playwright-2EAD33)](playwright.config.ts)
[![Mobilewright](https://img.shields.io/badge/Native-Mobilewright-2563EB)](playwright.mobile.config.ts)

An MIT-licensed, specification-driven quality engineering reference framework for Web, API, native mobile, data, distributed systems and healthcare payer interoperability. The framework connects testable specifications, reusable execution adapters, synthetic test data, fail-closed quality gates and auditable evidence from design through release.

**Mission:** make enterprise quality decisions reproducible, traceable and explainable across channels, systems and regulated industries. Healthcare payer assurance is a flagship reference domain; the framework is designed for adaptation beyond healthcare.

[Project status](#project-status) · [Architecture](#architecture) · [Capabilities](#capability-matrix) · [Validation evidence](#validation-evidence) · [Roadmap](#roadmap) · [Quick start](#quick-start) · [Contributing](#contributing)

## Project status

Snapshot: December 28, 2026 (US Eastern time). Green CI is evidence for the exact tested revision, not independent adoption, production certification or a promise of regulatory compliance.

| Milestone | State at snapshot | Evidence |
|---|---|---|
| Web, API, Android and enterprise foundation | Merged into main | [Enterprise upgrade #2](https://github.com/samalpartha/unified-test-framework/pull/2) |
| Fail-closed reconciliation, test impact selection and dependency remediation | Merged into main | [PR #3](https://github.com/samalpartha/unified-test-framework/pull/3), [full run #64](https://github.com/samalpartha/unified-test-framework/actions/runs/52217096081) |
| CI supply-chain hardening | CI-validated, pending merge at snapshot | [PR #4](https://github.com/samalpartha/unified-test-framework/pull/4), [full run #67](https://github.com/samalpartha/unified-test-framework/actions/runs/52217639828) |
| Healthcare interoperability and enterprise assurance extension | CI-validated, pending merge at snapshot | [PR #5](https://github.com/samalpartha/unified-test-framework/pull/5), [full run #69](https://github.com/samalpartha/unified-test-framework/actions/runs/52224298002) |
| Durable production assurance reference | CI-validated, pending merge | [PR #6](https://github.com/samalpartha/unified-test-framework/pull/6), [all-options run #75](https://github.com/samalpartha/unified-test-framework/actions/runs/52230809378): 50/50 enterprise, 11/11 jobs |
| SMART-inspired access and signed release evidence | Implemented on stacked feature branch; hosted validation tracked in its PR | [SMART and signed release guide](docs/SMART_AND_SIGNED_RELEASE.md); 70-case catalog |

The main branch provides the 19-case enterprise baseline. PR #5 adds 15 mandatory healthcare cases for a 34-case enterprise catalog; until the PR merges, use the PR branch for those new capabilities. PR #4 independently migrates seven GitHub Actions to Node.js 24, pins 45 references to full commit SHAs and disables persisted checkout credentials across 11 jobs. PR #6 extends PR #5 to 50 cases, and the next stacked feature adds 20 further mandatory cases (70 total). These pending changes are not represented as already merged.

## Architecture

![Logical architecture: specifications and risk-aware orchestration feed Playwright, Mobilewright, enterprise test modules and specialized runners; isolated targets feed evidence gates and consolidated Allure reports.](docs/architecture.svg)

The diagram is a logical view, not a claim that every runner targets every service. Playwright and Mobilewright retain ownership of the Web/API and native execution engines. The independently installable quality-core package provides data, resilience, payer, trace and test-selection utilities. PR #5 adds the healthcare interoperability and cross-format reconciliation oracles. Full suites remain the CI gate; changed-file selection is advisory. See [architecture decisions and production integration](docs/enterprise-architecture.md) and the [editable diagram source](docs/architecture.dot).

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
| Healthcare payer reference suite (main) | Fictional eligibility, enrollment, network, prior authorization, claims, appeals, pharmacy; scoped FHIR and X12 checks |
| Healthcare interoperability extension (PR #5, validated) | FHIR resource graph, X12 transaction correlation, HL7 v2 acknowledgments, cross-format reconciliation, COB ledger, durable exchange replay and access-policy fixtures |
| SMART-inspired access and signed release reference (stacked feature) | Pinned RSA verification, exact patient/read/search isolation, explicit single-page response checks, Ed25519 multi-signer artifact evidence verification; synthetic only |
| Code and automation coverage | V8/c8 code coverage, per-file thresholds, Stryker mutation, observed requirement and technique coverage |
| Quality intelligence | Advisory risk/change-impact selection, synthetic selection benchmark, failure taxonomy, correlated traces, offline AI-output checks |
| Delivery and evidence | GitHub Actions, reusable workflow, local Docker/Compose, tarball installation smoke check, Allure and raw artifacts |

## Validation evidence

The historical full regression of the healthcare feature branch at commit [`c9d4682`](https://github.com/samalpartha/unified-test-framework/commit/c9d4682d37126189fb689ea8659ab33e1a4dc9bb) passed all **11 CI jobs**, with 19 non-expired artifacts at the time of verification. The standard PR run passed all 8 executed jobs; 3 optional jobs were excluded. The main baseline and the independent CI-hardening branch were also validated using all 11 jobs (runs #64 and #67).

| Verified scope | Observed result on the tested feature branch |
|---|---:|
| Owned Web/API suite | 68/68 passed |
| Unit tests | 23/23 passed |
| Enterprise requirement gate | 34/34 passed (19 baseline + 15 healthcare) |
| Android emulator | 5/5 passed |
| Cross-browser and mobile Web | 76/76 passed |
| Opt-in public Web/API | 7 passed; 1 opt-in APK check skipped |
| Real PostgreSQL and Kafka integration | 2/2 passed |
| Mutation, demo/domain.mjs only | 51/51 mutants killed |
| Targeted healthcare oracle fault experiment | 8/8 deliberately seeded faults detected locally, not a full mutation campaign |
| Enterprise coverage, six instrumented modules | 100% lines, 98.54% branches, 100% functions/statements |
| New healthcare module coverage | 100% lines, 98.62% branches |
| Passive ZAP against owned synthetic app | 66 passed rules, 0 failed, 2 warnings |
| Dependency audit | 0 findings in the verified lockfile |
| k6 owned-loopback smoke | CI thresholds passed |
| Installable quality-core tarball & Pact provider verification | Passed |
| Consolidated report | Allure and supporting evidence artifacts generated |

Evidence: [main baseline full run #64](https://github.com/samalpartha/unified-test-framework/actions/runs/52217096081), [CI modernization run #67](https://github.com/samalpartha/unified-test-framework/actions/runs/52217639828), [healthcare standard PR run #68](https://github.com/samalpartha/unified-test-framework/actions/runs/52224107349), [healthcare all-options run #69](https://github.com/samalpartha/unified-test-framework/actions/runs/52224298002), and [validation history](docs/VALIDATION.md). CI artifacts have finite retention. The counts overlap across suites and are not an aggregate unique-test total.

These are scoped results, not whole-repository coverage, a penetration-test certificate or production readiness certification. The two ZAP warnings concern non-storable content and modern web application detection. No native iOS execution, human UAT sign-off, production-scale performance, full FHIR/X12/HL7 conformance, live LLM evaluation or independent downstream adoption has been demonstrated.

## Roadmap progress: production assurance increment

On the stacked production-assurance feature branch (based on PR #5), 16 additional mandatory enterprise scenarios extend the catalog to 50. This increment adds reusable SQLite leases/retry/dead-letter and process contention checks, a fail-closed profile-validator adapter and owned HTTP FHIR validation fixture, an independently verified identity-context scope oracle, and revision/run-bound enterprise evidence integrity checking. Run `npm run test:roadmap` on this branch; see [Production-oriented assurance reference](docs/PRODUCTION_ASSURANCE.md) for setup, exact coverage and trust boundaries.

PR #6 [extended run #75](https://github.com/samalpartha/unified-test-framework/actions/runs/52230809378) verified 50/50 mandatory enterprise scenarios and all 11 CI jobs, with 100% line and function coverage and 99.03% branches across eight modules. The independent enterprise artifact gate passed.

## Roadmap progress: signed access and release evidence

The next stacked feature implements 20 additional mandatory scenarios for a total catalog of 70: signed synthetic SMART-style read/search access, strict token lifecycle and key rotation, isolation and complete single-page search-response oracles, plus independent pinned Ed25519 release-signature checks against actual artifact bytes. Run `npm run test:smart` and `npm run test:attestation`. See [SMART and signed release evidence](docs/SMART_AND_SIGNED_RELEASE.md) for scope, local results, setup and remaining requirements.

These additions address local reference foundations for roadmap phases 4 and 5. Real standards conformance, external partner/identity integrations, production performance and recovery, live AI evaluation, independently trusted production attestations and external adoption remain planned. No production certification is implied.

## Roadmap

The roadmap is prioritized by risk, dependency and evidence readiness rather than calendar commitments. Planned entries are proposed engineering targets, not completed features. Each phase ends with objective acceptance criteria; a failed or missing mandatory gate blocks promotion.

| Phase / priority | What we have achieved or plan to achieve | Acceptance evidence |
|---|---|---|
| 1. Foundation (complete) | Specification-driven Web/API/mobile execution, deterministic data and test-design utilities, standard reporting, PR CI, coverage and mutation | Reproducible full suites, requirement and technique gates, zero false-pass on missing observations |
| 2. Enterprise core (complete) | Pact, PostgreSQL/Kafka/SQLite, synthetic payer rules, retry/replay/idempotency, test selection, tracing, SBOM and installable quality-core | 19-case baseline gate and reproducible container integration |
| 3. Reliability and interoperability (validated PRs #4/#5) | Immutable action pins, Node.js 24 action runtimes, wider healthcare fixture coverage, transactional outbox and cross-format reconciliation | 11/11 jobs per feature branch, 34 enterprise cases for PR #5, artifact-backed coverage and negative scenarios; review and merge pending at snapshot |
| 4. Healthcare standards and payer adapters (reference implemented, sandbox next) | Authorized FHIR profile/terminology validation, SMART/OAuth scope tests, full X12 and HL7 adapters, NCPDP and partner-specific contracts | Approved implementation guides and sandbox; positive and negative conformance corpus; correlation, acknowledgments, authorization, reconciliation and error recovery observed |
| 5. Production-grade enterprise assurance (reference implemented, deployment validation next) | Workload and disaster recovery baselines, identity and secret management, durable distributed replay, data migration, observability, accessibility and native iOS | Approved SLOs measured under load; restore/replay drills; environment-specific security and data handling review; device and human acceptance evidence |
| 6. Quality intelligence (planned) | Expand change-impact analytics, flaky test isolation, evidence-aware AI-assisted diagnosis and optional live model evaluation | Independently reviewed blind fault corpus, measured recall and precision, no false-pass conversion, privacy and human override controls |
| 7. Distribution and adoption (planned) | Versioned packages, public release notes, example adapters, onboarding, contributor and integration guides | Reproducible package build, version compatibility and upgrade evidence; external pilot feedback and verified adoption where available |

### Healthcare delivery priorities

- **P0, standards and authorization:** bind FHIR resources to authorized R4 profiles and implementation guides; verify terminology, reference semantics, search and SMART/OAuth/OIDC token lifecycle. Use actual partner companion guides for X12 270/271, 276/277, 278, 820, 834, 835 and 837; add full interchange, 999/277CA acknowledgments and business-loop checks. Extend HL7 v2 through authorized interface engines, ADT events, orders and results. No claim of full standards conformance until validated against the applicable profiles and guides.
- **P0, payer lifecycle:** model member eligibility, benefit and enrollment changes, provider/network and directory validation, claims submission/pricing/adjudication, prior authorization, appeals, premium payment, remittance and coordination of benefits. Add commercial, Medicaid and Medicare plan variants only with reviewed policy oracles. Use authorized NCPDP pharmacy implementation guides for pharmacy claim workflows.
- **P0, data integrity and privacy:** verify end-to-end source/target mapping, financial ledger conservation, migration and reconciliation, duplicates, late/out-of-order events, tenant isolation, role and scope enforcement, audit integrity and sensitive-data-safe artifacts. Use invented or explicitly approved synthetic datasets; never import employer or patient records.
- **P1, resilience and scale:** progress from owned-loopback k6 smoke to sandbox-specific load, spike, stress and soak tests using agreed thresholds; exercise retry, dead-letter, backpressure, failover, crash recovery, transactional inbox/outbox, restore and replay with observed durable state.
- **P1, experience and accessibility:** exercise member/provider/admin portals, mobile web, native Android and authorized iOS apps; extend reviewed visual baselines, keyboard and assistive-technology checks, localization and human UAT.
- **P1, compliance and release governance:** map applicable requirements to auditable test cases, environment and revision evidence, review and sign-off. Independent security, privacy, legal and compliance review is required for regulated deployment; synthetic test success alone is not HIPAA or other compliance certification.

### Enterprise engineering acceptance gates

| Gate | Current baseline | Planned target or decision |
|---|---|---|
| Requirement and technique coverage | Mandatory cases must have observed passes; skip/missing/fail does not earn credit | Expand traceability for every approved domain requirement; keep fail-closed promotion |
| Code and mutation coverage | Existing scoped per-file thresholds and domain mutation gate | Instrument new code, extend mutation campaigns and report actual scope rather than inflate global coverage |
| Contract/data quality | Local Pact and reference reconciliation | Partner sandbox contract verification, schema/version drift, data lineage and source-total checks |
| Reliability/performance | Smoke thresholds and container/SQLite recovery tests | Agree p95/p99, error-rate, throughput, recovery time and recovery point targets per environment |
| Security/privacy | Negative authorization checks, audit/SBOM and passive ZAP | Independent risk-based security testing, actual identity/scopes, encrypted transport/storage, PHI-safe logs and access review |
| Delivery and reporting | Reusable CI, traceability, reports, installable tarball | Reproducible release, compatibility matrix, rollback protocol, reviewed provenance and independent pilot acceptance |

Use [the healthcare interoperability guide at the verified PR #5 revision](https://github.com/samalpartha/unified-test-framework/blob/c9d4682d37126189fb689ea8659ab33e1a4dc9bb/docs/HEALTHCARE_INTEROPERABILITY.md) for exact fixture scope and integration backlog. Contributions are welcome in the form of independently reproducible defect reports, reviewed specs, adapters and evidence. Production integration requires authorization and agreed acceptance criteria before execution.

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
tests/enterprise/              core utilities, Pact, payer, trace tests; interoperability on PR #5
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

`npm run test:healthcare` exercises an isolated, fictional mock service with seed-based test data, JSON Schema contracts, eligibility, network, prior authorization, claim lifecycle and idempotency. See [Synthetic healthcare payer reference suite](docs/HEALTHCARE_MOCK.md). On the validated PR #5 branch, run `npm run test:healthcare:interop` for the 15 additional mandatory enterprise scenarios. See the [healthcare interoperability guide at the verified revision](https://github.com/samalpartha/unified-test-framework/blob/c9d4682d37126189fb689ea8659ab33e1a4dc9bb/docs/HEALTHCARE_INTEROPERABILITY.md) for exact fixture profiles, evidence and production integration boundaries. This command becomes available on main when PR #5 merges.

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
- [Healthcare interoperability and enterprise assurance (verified PR #5 revision)](https://github.com/samalpartha/unified-test-framework/blob/c9d4682d37126189fb689ea8659ab33e1a4dc9bb/docs/HEALTHCARE_INTEROPERABILITY.md)
- [Human UAT checklist](docs/UAT.md)
- [Production-oriented assurance reference](docs/PRODUCTION_ASSURANCE.md)
- [SMART-inspired authorization and signed release evidence](docs/SMART_AND_SIGNED_RELEASE.md)
- [Validation history](docs/VALIDATION.md)
- [Architecture decision record](docs/adr/0001-enterprise-core.md)
- [Quality-core package](packages/quality-core/README.md)
- [Security policy](SECURITY.md)

## Contributing

See the [contribution guide](CONTRIBUTING.md). New features need observable tests and reviewed specifications. Use approved test targets, synthetic data and explicit evidence scopes. Reproducible issues, test cases, integration adapters and independent feedback are welcome.

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Partha Sarathi Samal. The [quality-core package](packages/quality-core/LICENSE) retains the same license. Third-party dependencies retain their respective licenses.
