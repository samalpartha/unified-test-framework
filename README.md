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

Green CI is evidence for the exact tested revision, not independent adoption, production certification or a promise of regulatory compliance.

| Milestone | State on `main` | Evidence |
|---|---|---|
| Web, API, Android and enterprise foundation | Merged into main | [Enterprise upgrade #2](https://github.com/samalpartha/unified-test-framework/pull/2) |
| Fail-closed reconciliation, test impact selection and dependency remediation | Merged into main | [PR #3](https://github.com/samalpartha/unified-test-framework/pull/3), [full run #64](https://github.com/samalpartha/unified-test-framework/actions/runs/52217096081) |
| CI supply-chain hardening (45 immutable SHA pins + `persist-credentials: false`) | Merged into main | [Run #89](https://github.com/samalpartha/unified-test-framework/actions/runs/53243162631) (supersedes [PR #4](https://github.com/samalpartha/unified-test-framework/pull/4)) |
| Waves A–C: Hybrid API→UI, CWV, Network, OpenAPI 3.1, JWT/RBAC, WCAG 2.2, SSE, AI Eval, OTLP, Scorecard & `utf` CLI | Merged into main | [Run #89](https://github.com/samalpartha/unified-test-framework/actions/runs/53243162631): 102/102 Web+API, 49/49 Unit, 71/71 Mutants, 4/4 Infra |
| Healthcare interoperability, durable production assurance & SMART/Ed25519 signed release evidence | Merged into main (PRs #5, #6, #7) | 70/70 enterprise catalog across 10 `quality-core` modules; [Interoperability](docs/HEALTHCARE_INTEROPERABILITY.md), [Production Assurance](docs/PRODUCTION_ASSURANCE.md), [SMART & Signed Release](docs/SMART_AND_SIGNED_RELEASE.md) |

The `main` branch now includes the full **70-case enterprise catalog** (19 baseline + 15 healthcare interoperability + 16 durable production assurance + 20 SMART-inspired access and Ed25519 signed release attestation cases), **102 Playwright Web/API checks**, **49 unit tests**, **14 c8-gated framework modules**, and **45 SHA-pinned GitHub Actions** across all 11 CI jobs.

## Architecture

```mermaid
flowchart TB
    subgraph SPEC["1. Specification, Design & Policy Layer"]
        direction LR
        SDD["SDD Specs<br/>YAML · REQ-IDs · SDD-IDs"]
        ROLES["Role Manifests & Presets<br/>RBAC JSON · Seeded Payloads"]
        DESIGN["Systematic Test Design<br/>BVA · EP · State · OA L9 · Pairwise"]
        AICONTEXT["Advisory AI Context<br/>AI_TEST_CONTEXT.md · KaneAI template"]
    end

    subgraph ORCH["2. Orchestration & Advisory Selection"]
        direction LR
        CI["CI / CD Pipelines<br/>GitHub Actions (45 SHA-pinned · PR + Nightly) · Jenkins · HyperExecute"]
        RUNNERS["Local & Container Runners<br/>utf CLI · npm scripts · compose.runners.yml"]
        IMPACT["Change-Impact Planners<br/>quality-core CLI · git-diff impact mapper (advisory)"]
    end

    subgraph EXEC["3. Execution Engines & Oracles"]
        direction LR
        WEB["Web & Hybrid (Playwright)<br/>Hybrid API→UI · CWV · Network · Chaos · Memory<br/>WCAG 2.2 · 6-Breakpoint · PNG Diff · Fail-Closed LocatorAdvisor"]
        API["API, Contracts & Real-Time<br/>OpenAPI 3.1 + Fuzzer · SSE Stream & Replay<br/>Live HS256 JWT/RBAC · PII Redactor · Hygiene"]
        MOB["Native Mobile (Mobilewright)<br/>ADB Activity Oracle · Android APK<br/>iOS User-App Template"]
        ENT["Enterprise & Non-Functional<br/>quality-core (10 modules · 70 cases) · Pact · SQLite/Postgres/Kafka<br/>k6 · Stryker (100%) · Passive ZAP · Secret Scan · SBOM"]
    end

    subgraph TARGETS["4. Isolated Targets & Cloud Hooks"]
        direction LR
        LOCAL["Owned Loopback Services<br/>Task Lab (127.0.0.1) · Healthcare, SMART & Pact Mocks"]
        INFRA["Container Infrastructure<br/>PostgreSQL 16 · Apache Kafka 3.9"]
        EXT["Opt-In External / Cloud<br/>Pinned Android APK · Remote CDP Grid · Public Demos"]
    end

    subgraph GATES["5. Fail-Closed Quality Gates & Evidence"]
        direction LR
        COVGATE["Observed Coverage & Flake Gates<br/>Rejects skipped, missing, flaky, expired quarantine & healed runs"]
        CODEGATE["Code, Mutation, Security & Attestation Gates<br/>V8/c8 Per-File · Stryker · Audit/SBOM · Secrets · Ed25519 Signed Evidence"]
        REPORT["Consolidated Reporting<br/>Unified Quality Scorecard · Allure · JUnit XML · OTLP Spans"]
    end

    SPEC --> ORCH
    ORCH --> WEB
    ORCH --> API
    ORCH --> MOB
    ORCH --> ENT
    WEB --> LOCAL
    WEB --> EXT
    API --> LOCAL
    API --> EXT
    MOB --> EXT
    ENT --> LOCAL
    ENT --> INFRA
    LOCAL --> GATES
    INFRA --> GATES
    EXT --> GATES
    COVGATE --> REPORT
    CODEGATE --> REPORT

    style SPEC fill:#eef2ff,stroke:#6366f1,color:#1e1b4b
    style ORCH fill:#f5f3ff,stroke:#7c3aed,color:#2e1065
    style EXEC fill:#eff6ff,stroke:#2563eb,color:#1e3a8a
    style TARGETS fill:#ecfdf5,stroke:#059669,color:#064e3b
    style GATES fill:#fffbeb,stroke:#d97706,color:#78350f
    style COVGATE fill:#fef3c7,stroke:#d97706,color:#78350f
    style CODEGATE fill:#fef3c7,stroke:#d97706,color:#78350f
    style REPORT fill:#0f766e,stroke:#0f766e,color:#ffffff
```

### Quality Gate & Execution Flow

```mermaid
flowchart LR
    TRIGGER["Push / PR / Nightly"] --> STATIC["Static Gates<br/>typecheck · lint · secrets<br/>spec:validate · unit (49)"]
    STATIC --> BVT["Fast Gates<br/>BVT · Hybrid API→UI"]
    BVT --> FULL["Full Local Regression<br/>Web + API (102) · Enterprise (70)"]
    TRIGGER --> SPECIAL["Parallel Assurance<br/>Postgres/Kafka (4) · Mutation (71/71) · k6 · SBOM"]
    TRIGGER -.->|PR / Dispatch| ANDROID["Android Emulator"]
    TRIGGER -.->|Nightly / Dispatch| NIGHTLY["Cross-Browser · Passive ZAP · Oracle Mutation"]

    FULL --> CHECK{"Fail-Closed Gate<br/>cleanPass only<br/>0 flaky · 0 healed · 100% REQ"}
    SPECIAL --> CHECK
    ANDROID --> CHECK
    NIGHTLY --> CHECK

    CHECK -->|Pass| MERGE["Release Evidence<br/>Scorecard · Allure · JUnit · OTLP · Signed Manifest"]
    CHECK -->|Fail| BLOCK["Block Promotion<br/>Preserve Full Diagnostics"]

    style TRIGGER fill:#4f46e5,stroke:#4f46e5,color:#ffffff
    style STATIC fill:#2563eb,stroke:#2563eb,color:#ffffff
    style BVT fill:#0891b2,stroke:#0891b2,color:#ffffff
    style FULL fill:#0284c7,stroke:#0284c7,color:#ffffff
    style CHECK fill:#d97706,stroke:#b45309,color:#ffffff
    style MERGE fill:#059669,stroke:#047857,color:#ffffff
    style BLOCK fill:#dc2626,stroke:#b91c1c,color:#ffffff
```

| Layer | Responsibility | Key Components |
|---|---|---|
| **Specification & Design** | Requirements, RBAC rules, deterministic inputs, AI golden evals, quarantine policy | `specs/task-lab.yaml`, `specs/roles/*.json`, `specs/ai-eval-golden.json`, `specs/quarantine.json`, `src/design/techniques.ts` |
| **Orchestration** | Tiered execution, containerized runs, advisory change-impact | `.github/workflows/web-api.yml`, `scripts/utf-cli.mjs`, `compose.runners.yml`, `examples/ci/` |
| **Execution Engines** | Channel-native test execution and specialized oracles | Playwright (`src/web/`, `src/api/`), Mobilewright (`src/mobile/`), `packages/quality-core/` (10 modules), k6, Stryker, ZAP |
| **Targets & Virtualization** | Isolated, deterministic systems under test | `demo/server.mjs` (127.0.0.1), Healthcare/SMART/Pact mocks, `compose.enterprise.yml` (Postgres + Kafka) |
| **Fail-Closed Gates & Evidence** | Observed coverage, strict pass criteria, signed & auditable reports | `scripts/automation-coverage.mjs`, `scripts/coverage.mjs`, `scripts/quality-scorecard.mjs`, `scripts/secret-scan.mjs`, Allure + JUnit + OTLP |

The diagrams represent a logical view, not a claim that every runner targets every service. Playwright and Mobilewright retain ownership of Web/API and native execution engines; `quality-core` remains a dependency-free library of 10 enterprise modules. Full suites remain the CI gate; changed-file selection and AI PR validation are strictly advisory. See [enterprise architecture diagrams & boundaries](docs/enterprise-architecture.md), [workflow diagrams & tag taxonomy](docs/TEST_STRATEGY.md), and the [Graphviz source](docs/architecture.dot) ([SVG](docs/architecture.svg)).

## Capability matrix

| Quality area | Implemented scope |
|---|---|
| Functional and acceptance | Unit, integration, smoke, BVT, regression, automated UAT scenarios, deterministic A/B and multi-armed A/B/C feature flags with kill-switch fallback and SRM exposure parity, cross-channel assertions |
| Specification-driven development | Strict YAML scenarios, explicit requirement IDs, observed requirement/technique coverage gates |
| Systematic test design | Boundary value analysis, equivalence partitioning, state transitions, OA(9,4,3,2), mixed-level Taguchi L18 OA(18,2¹×3⁷,2) with UI matrix, pairwise decision tables |
| Exploration | Seeded ad hoc and exploratory checks, replayable data and documented human charters |
| Web and mobile | Chromium, Firefox, WebKit, mobile Web, 6-breakpoint cross-device matrix, Android native; iOS user-app template |
| Hybrid, network and CWV | Fast-fail HTTP precondition gates (`@hybrid`), browser Core Web Vitals & page-weight budgets (`@cwv`), same-origin network egress & degraded-mode asset auditing (`@network`), leaked-header/redirect/link hygiene (`@hygiene`) |
| Accessibility and visual | axe-core (WCAG 2.1 + 2.2 AA, dark mode, forced-colors, reduced-motion, 200% zoom reflow, aria-live), keyboard/focus oracles, Android UI-tree signals, pixel-level PNG visual diff & highlighted diff PNG artifact |
| API and service virtualization | OpenAPI 3.1 contract drift validator & schema-driven fuzzer, SSE real-time stream & `Last-Event-ID` replay, JSON Schema and Pact consumer/provider verification, live synthetic HS256 JWT/RBAC, mock services |
| Security and privacy | Live JWT/RBAC 200/401/403 enforcement, CORS preflight checks, free-text PII/secret redactor (Luhn card/SSN/JWT/email/phone), repository secret scanning, passive OWASP ZAP, dependency audit/SBOM |
| Performance and resilience | k6 mixed CRUD & healthcare load profiles (p95/p99), deterministic chaos/fault injection, browser DOM/memory-leak checks, retries, idempotency, restore/reconciliation |
| Data and distributed systems | SQLite constraints/transactions/multi-stage SCD Type 2 warehouse ETL (cleansing, dedup, late-arriving backfill, monetary conservation)/durable outbox leases, real containerized PostgreSQL (transactional outbox & rollback) and Kafka (duplicate suppression & poison-pill DLQ routing) |
| Healthcare payer & interoperability (main) | Fictional eligibility, enrollment, network, prior authorization, claims, appeals, pharmacy; FHIR resource graph & profile validation, X12 transaction correlation, HL7 v2 acknowledgments, cross-format reconciliation, COB ledger |
| SMART-inspired access & signed release (main) | Pinned RSA verification, exact patient/read/search isolation, explicit single-page response checks, Ed25519 multi-signer release artifact evidence verification; synthetic only |
| Code and automation coverage | V8/c8 code coverage, per-file thresholds, Stryker mutation, observed requirement and technique coverage |
| Quality intelligence | Unified Quality Scorecard, flake tracker & time-boxed quarantine policy, git-diff advisory change-impact mapper, AI/Agentic golden eval harness (citations, tool contracts, prompt-injection & PII safety), fail-closed `LocatorAdvisor`, OpenTelemetry OTLP/JSON trace exporter |
| Delivery and evidence | Unified `utf` CLI (`doctor`, `scorecard`, `tags`, `flakes`, `otlp`, `impact`, `scaffold`), GitHub Actions (PR + nightly cron, hardened `persist-credentials: false`), reusable workflow, reference Jenkinsfile & HyperExecute config, local Docker/Compose runners & Allure viewer, JUnit XML, OTLP spans, Allure and raw artifacts |

## Validation evidence

Live GitHub Actions verification on `main` ([Run #89](https://github.com/samalpartha/unified-test-framework/actions/runs/53243162631) at commit [`9b78c38`](https://github.com/samalpartha/unified-test-framework/commit/9b78c388dce4c5161ae86868f6a4bf416d108411)) passed all executed CI jobs with 45 SHA-pinned Actions, and the stacked PR #5 / PR #6 / PR #7 enterprise assurance branches have now been merged onto `main`:

| Verified scope | Observed result on `main` |
|---|---:|
| Owned Web/API Playwright suite | 102/102 passed (7/7 SDD scenarios, 6/6 requirements, 0 flaky, 0 healed) |
| Unit tests & 14 framework-core modules (`c8`) | 49/49 passed · 97.66% statements, 88.88% branches, 98.07% functions |
| Enterprise requirement & artifact gate | 70/70 passed across 10 `quality-core` modules (19 baseline + 15 interop + 16 production assurance + 20 SMART/attestation) |
| Real PostgreSQL and Kafka integration | 4/4 passed (rollback, transactional outbox, dedup, poison-pill DLQ) |
| Mutation (`demo/domain.mjs` + `demo/experiment.mjs`) | 71/71 mutants killed (100.00% in 6s) |
| Repository secret scan & dependency audit | 0 secret findings · 0 npm audit vulnerabilities · CycloneDX SBOM verified |
| k6 owned-loopback mixed CRUD smoke | CI thresholds passed (`p95 < 500ms`, `p99 < 1000ms`) |
| Installable `quality-core` tarball & Pact provider verification | Passed |
| OpenTelemetry OTLP/JSON export & Unified Quality Scorecard | 103 OTLP spans exported · `Decision: PASS` |
| Extended CI channels (dispatch / PR / nightly) | Android emulator 5/5 · Cross-browser 76/76 · Passive ZAP 66 passed / 0 failed (runs #69, #75) |

Evidence: [Run #89](https://github.com/samalpartha/unified-test-framework/actions/runs/53243162631), [PR #6 full run #75](https://github.com/samalpartha/unified-test-framework/actions/runs/52230809378), [PR #5 full run #69](https://github.com/samalpartha/unified-test-framework/actions/runs/52224298002), and [validation history](docs/VALIDATION.md). CI artifacts have finite retention. The counts overlap across suites and are not an aggregate unique-test total.

These are scoped results, not whole-repository coverage, a penetration-test certificate or production readiness certification. No native iOS execution, human UAT sign-off, production-scale performance, licensed full FHIR/X12/HL7 conformance, live LLM evaluation or independent downstream adoption has been demonstrated.

### Merged Enterprise Assurance Foundations (PRs #5, #6, #7)

- **Healthcare Interoperability (`npm run test:healthcare:interop`):** 15 mandatory scenarios covering FHIR resource graphs, X12 transaction correlation, HL7 v2 acknowledgments, cross-format reconciliation, and COB ledger conservation. See [docs/HEALTHCARE_INTEROPERABILITY.md](docs/HEALTHCARE_INTEROPERABILITY.md).
- **Durable Production Assurance (`npm run test:roadmap`):** 16 mandatory scenarios adding SQLite leases/retry/dead-letter and process contention checks, fail-closed profile-validator adapter, identity-context scope oracle, and revision/run-bound enterprise evidence integrity checking. See [docs/PRODUCTION_ASSURANCE.md](docs/PRODUCTION_ASSURANCE.md).
- **SMART-Inspired Access & Signed Release Evidence (`npm run test:smart`, `npm run test:attestation`):** 20 mandatory scenarios adding pinned RSA token verification, key rotation, strict patient/read/search isolation, and multi-signer Ed25519 release artifact verification. See [docs/SMART_AND_SIGNED_RELEASE.md](docs/SMART_AND_SIGNED_RELEASE.md).
## Roadmap

The roadmap is prioritized by risk, dependency and evidence readiness rather than calendar commitments. Planned entries are proposed engineering targets, not completed features. Each phase ends with objective acceptance criteria; a failed or missing mandatory gate blocks promotion.

| Phase / priority | What we have achieved or plan to achieve | Acceptance evidence |
|---|---|---|
| 1. Foundation (complete) | Specification-driven Web/API/mobile execution, deterministic data and test-design utilities, standard reporting, PR CI, coverage and mutation | Reproducible full suites, requirement and technique gates, zero false-pass on missing observations |
| 2. Enterprise core (complete) | Pact, PostgreSQL/Kafka/SQLite, synthetic payer rules, retry/replay/idempotency, test selection, tracing, SBOM and installable quality-core | 19-case baseline gate and reproducible container integration |
| 3. Reliability and interoperability (complete on main) | Immutable 45 SHA pins, disabled persisted credentials, healthcare interoperability, durable outbox and cross-format reconciliation | Merged on `main`; 70-case enterprise catalog, artifact-backed coverage and negative scenarios |
| 4. Healthcare standards and payer adapters (reference implemented on main, sandbox next) | Authorized FHIR profile/terminology validation, SMART/OAuth scope tests, full X12 and HL7 adapters, NCPDP and partner-specific contracts | Reference suites merged on `main`; partner sandbox and licensed implementation guides next |
| 5. Production-grade enterprise assurance (reference implemented on main, deployment validation next) | Workload and disaster recovery baselines, signed release evidence, identity and secret management, durable distributed replay, observability, accessibility and native iOS | Reference suites merged on `main`; production SLOs, live recovery drills and human acceptance next |
| 6. Quality intelligence (reference implemented on main) | Unified Quality Scorecard, flake/quarantine policy, git-diff impact mapper, fail-closed `LocatorAdvisor`, AI/Agentic golden eval harness, OTLP exporter | Merged on `main`; empirical production defect corpus and optional live LLM eval next |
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
npm run utf -- doctor
npm run report:clean
npm run typecheck
npm run lint
npm run test:secrets
npm run test:unit
npm run spec:validate
npm run test:bvt
npm run test:hybrid
npm test
npm run coverage:automation -- web api
npm run test:enterprise:coverage
npm run quality:scorecard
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
| `npm run test:hybrid` | Fast-fail API precondition gates unlocking browser E2E journeys |
| `npm run test:cwv` | Browser Core Web Vitals (LCP/CLS on Chromium) and universal navigation/page-weight budgets |
| `npm run test:network` | Same-origin outbound network auditing and degraded-mode asset blocking |
| `npm run test:responsive` | 6-breakpoint cross-device overflow and control-visibility matrix |
| `npm run test:intelligence` | Fail-closed `LocatorAdvisor` 4-strategy diagnostics and CI enforcement |
| `npm run test:openapi` | OpenAPI 3.1 live response & schema-drift validation against `contracts/task-lab.openapi.json` |
| `npm run test:fuzz` | OpenAPI schema-driven fuzzing, prototype-pollution & CORS preflight checks |
| `npm run test:realtime` | SSE real-time stream ordering, session isolation, and `Last-Event-ID` reconnect replay |
| `npm run test:a11y:extended` | WCAG 2.2 AA, dark mode, forced-colors, reduced motion, 200% zoom reflow & `aria-live` checks |
| `npm run test:memory` | Browser DOM-node & JS heap leak detection across repeated UI mutation cycles |
| `npm run test:chaos` | Deterministic fault injection: transient HTTP 503 bursts, latency spikes, and offline recovery |
| `npm run test:framework:coverage` | Per-file `c8` coverage gate across 14 core framework modules |
| `npm run quality:scorecard` | Unified Quality Scorecard aggregating all observed gates (`PASS` / `INCOMPLETE` / `BLOCKED`) |
| `npm run quality:flakes` | Flake rate, p95 duration leaderboard, and fail-closed time-boxed quarantine audit |
| `npm run quality:otlp` | Exports `artifacts/execution.json` as OpenTelemetry OTLP/JSON spans (`artifacts/otlp-traces.json`) |
| `npm run quality:impact` | Advisory git-diff change-impact mapper to targeted Playwright tags/projects |
| `npm run utf -- doctor` | Unified developer CLI (`doctor`, `scorecard`, `tags`, `flakes`, `otlp`, `impact`, `scaffold`) |
| `npm run lint` / `test:secrets` | Strict JSON/SDD/role/OpenAPI/quarantine validation and deterministic repository secret scan |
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
contracts/                    OpenAPI 3.1 & JSON Schema contract definitions
packages/quality-core/        installable zero-dependency enterprise utilities and CLI
src/api/                      API client, hybrid precondition gate, HTTP hygiene, OpenAPI validator
src/web/                      BasePage, CWV, network auditor, fault injector, PNG visual diff, LocatorAdvisor
src/config/                   env loader, 6-breakpoint viewport matrix, opt-in cloud CDP grid
src/data/                     RBAC role oracle and deterministic seeded edge/security presets
src/quality/                  flake tracker and fail-closed time-boxed quarantine policy
src/design/                   BVA, equivalence partitions, pairwise, OA L9, state model
src/sdd/                      strict schema and YAML loader
src/fixtures/                 isolated sessions, hybridGate, and public API/Web fixtures
specs/                        YAML SDD scenarios, coverage plan, role manifests, AI evals, quarantine, 70-case enterprise catalog
tests/local-web/              Playwright UI, hybrid, CWV, network, chaos, WCAG 2.2, memory, visual diff, LocatorAdvisor
tests/local-api/              OpenAPI 3.1, fuzz, SSE real-time, hygiene, JWT/RBAC, contracts, healthcare, design cases
tests/unit/                   domain, design, SDD, testing-core, quality-intelligence, hygiene, waves A–C
tests/enterprise/             70-case catalog: core, Pact, SQLite/ETL, payer, healthcare interop, durable outbox, SMART, Ed25519 attestation
tests/infrastructure/         real PostgreSQL and Kafka checks
tests/web/ & tests/api/       opt-in public TodoMVC & public API checks
tests/mobile/                 Android F-Droid Basic & iOS user-app template
performance/                  k6 loopback-only bounded scenarios
scripts/                      utf CLI, quality scorecard, repo lint, secret scan, coverage, Allure
examples/ci/                  reference Jenkinsfile and HyperExecute configuration
integrations/kaneai/          opt-in credential-free AI PR validation template
compose.runners.yml           containerized smoke/hybrid/web-api/cross-browser runners & Allure viewer
.github/workflows/            PR + nightly cron quality gates and consolidated evidence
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

- [Test strategy, Mermaid workflows, tag taxonomy and troubleshooting](docs/TEST_STRATEGY.md)
- [AI PR validation context (vendor-neutral)](docs/AI_TEST_CONTEXT.md)
- [Optional KaneAI integration template](integrations/kaneai/README.md)
- [Enterprise architecture and boundaries](docs/enterprise-architecture.md)
- [Coverage and quality gates](docs/COVERAGE.md)
- [Synthetic healthcare mock](docs/HEALTHCARE_MOCK.md)
- [Healthcare interoperability and enterprise assurance](docs/HEALTHCARE_INTEROPERABILITY.md)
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
