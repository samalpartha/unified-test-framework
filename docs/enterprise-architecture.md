# Enterprise quality engineering architecture

## System & Module Architecture

```mermaid
flowchart LR
    subgraph CORE["packages/quality-core (Zero-Dependency Library)"]
        DATA["data.mjs<br/>Synthetic Members · Reconcile<br/>FHIR Subset · X12 Envelope"]
        QUAL["quality.mjs<br/>Catalog · Change-Impact<br/>Requirement Gate · Failure Taxonomy"]
        RES["resilience.mjs<br/>Bounded Retry · Event Consumer<br/>Dead-Letter · Redaction · AI Eval"]
        PAYER["payer.mjs<br/>Benefits · Enrollment<br/>Appeals · Pharmacy Rules"]
        TRACE["trace.mjs<br/>W3C traceparent<br/>Correlated Spans"]
        CLI["cli.mjs<br/>plan · benchmark"]
    end

    subgraph VERIFY["Executable Verification Suites"]
        UNIT["Node Enterprise Tests<br/>tests/enterprise/*.test.mjs"]
        PACT["Pact Consumer & Provider<br/>Loopback HTTP Contract"]
        INFRA["Container Integration<br/>PostgreSQL 16 · Kafka 3.9"]
        PACK["Tarball Smoke Test<br/>npm pack → isolated install"]
    end

    subgraph EVIDENCE["Auditable Artifacts"]
        COV["c8 Per-File Coverage<br/>lines ≥85% · branches ≥70%"]
        ALLURE["Allure + Raw JSON<br/>artifacts/enterprise/"]
    end

    CORE --> UNIT
    CORE --> PACT
    CORE --> INFRA
    CORE --> PACK
    UNIT --> COV
    PACT --> ALLURE
    INFRA --> ALLURE
    PACK --> ALLURE
    COV --> ALLURE

    style CORE fill:#eef2ff,stroke:#6366f1,color:#1e1b4b
    style VERIFY fill:#eff6ff,stroke:#2563eb,color:#1e3a8a
    style EVIDENCE fill:#ecfdf5,stroke:#059669,color:#064e3b
```

## End-to-End Hybrid Execution & Fail-Closed Evidence Sequence

```mermaid
sequenceDiagram
    actor Dev as Developer / CI
    participant Plan as Advisory Planner (quality-core)
    participant API as Hybrid API Gate (request)
    participant UI as Browser Engine (Playwright)
    participant Adv as LocatorAdvisor (diagnose)
    participant Rep as ExecutionReporter
    participant Gate as Automation Coverage Gate

    Dev->>Plan: Changed paths (advisory)
    Plan-->>Dev: Risk-ordered impact plan
    Dev->>API: Verify health, headers, latency, body
    alt Precondition fails
        API-->>Rep: Fail fast + hybrid-api-gate JSON
        Note over API,UI: Skips browser startup on backend defect
    else Precondition passes
        API-->>UI: Proceed to browser workflow
        UI->>UI: Collect CWV + audit outbound network
        opt Primary locator misses
            UI->>Adv: Probe 4 strategies (split, registry, fuzzy, region)
            Adv-->>Rep: Attach locator-diagnostic JSON & fail closed in CI
        end
        UI-->>Rep: Record attempts, tags, annotations
    end
    Rep->>Gate: Write artifacts/execution.json + JUnit XML
    Gate->>Gate: Verify cleanPass (no flaky, skipped, or locator-healed)
    Gate-->>Dev: Gate pass/fail + consolidated Allure report
```

## Container & Cloud Execution Topology

```mermaid
flowchart TD
    subgraph LOCAL["Local / CI Host"]
        REPO["unified-test-framework"]
    end

    subgraph ENT_COMP["compose.enterprise.yml (Infra Targets)"]
        PG["PostgreSQL 16<br/>127.0.0.1:55432"]
        KF["Apache Kafka 3.9<br/>127.0.0.1:59092"]
    end

    subgraph RUN_COMP["compose.runners.yml (Test Runners)"]
        SM["smoke / hybrid"]
        WA["web-api + coverage gate"]
        XB["cross-browser<br/>Chromium · Firefox · WebKit"]
        AL["Allure Viewer<br/>127.0.0.1:5050"]
    end

    subgraph CLOUD["Opt-In Remote Execution (Env-Driven)"]
        CDP["Remote CDP Grid<br/>CLOUD_WS_ENDPOINT / LambdaTest"]
        HYP["HyperExecute Matrix<br/>examples/ci/hyperexecute.yaml"]
    end

    REPO --> ENT_COMP
    REPO --> RUN_COMP
    REPO -.->|Opt-in secrets| CLOUD
    SM --> AL
    WA --> AL
    XB --> AL

    style ENT_COMP fill:#ecfdf5,stroke:#059669,color:#064e3b
    style RUN_COMP fill:#eff6ff,stroke:#2563eb,color:#1e3a8a
    style CLOUD fill:#f5f3ff,stroke:#7c3aed,color:#2e1065
```

## Design decisions
- Playwright and Mobilewright remain the UI/API/native execution engines. The core
  package contains independently testable utilities rather than a second automation engine.
- ADB resolves and starts the exact Android activity; the Mobilewright session and UI tree
  remain the UI oracle. Foreground, process and labels must be observed, not inferred.
- The enterprise catalog maps stable test identifiers to requirements, dependencies and risk.
  Node test events feed an independently checked requirement gate and individual Allure results.
  Missing, skipped, duplicate or failed required tests fail the gate.
- Test impact selection is advisory. Unknown changes select all tests. Always retain mandatory
  tests and run the full suite in CI; use historical outcomes and independent evaluation before
  adopting selective execution as a release gate.
- Synthetic data only. All money represented in integer minor units. Real PostgreSQL and Kafka
  run in isolated local containers. Pact verifies an independent HTTP provider using the generated
  consumer contract, with no broker publication or external traffic.

## Run
```bash
npm ci
npm run test:unit
npm run test:enterprise:coverage
npm run quality:plan -- packages/quality-core/data.mjs
npm run quality:benchmark
npm run quality:package-smoke
docker compose -f compose.enterprise.yml up -d --wait
npm run test:infrastructure
docker compose -f compose.enterprise.yml down -v
npm run report:allure
```

| Area | Executable evidence | Boundary |
|---|---|---|
| Database/ETL/DR | SQLite constraints, transactions, incremental ETL, reconciliation, backup restore; Postgres integration | No Oracle, mainframe, production backup service |
| Contract/mock data | Pact mock and provider verification, synthetic data generator, loopback HTTP service | No broker, production provider or real member data |
| Interoperability | FHIR resource graph, X12 transaction-set correlation, HL7 v2 ADT/ACK, cross-format ledger and transactional HTTP/SQLite replay | Synthetic fixtures only; not full HL7/FHIR profile or X12 guide conformance |
| Events | Duplicate, stale, out-of-order, retry, dead letter; Kafka integration | In-memory model is not crash-durable; production processing requires transactional inbox/outbox |
| Security/privacy | Auth rejection, idempotency conflicts, structured field redaction, existing API checks, SBOM/audit; optional passive ZAP | Redaction only covers named structured keys, not free text; no penetration test or compliance certification |
| Resilience | HTTP 503/retry, application idempotency and SQL restore | No load/chaos against external services |
| AI quality | Offline deterministic required/forbidden phrase and citation checks | No live LLM, no semantic or fairness certification |
| Visual/localization | Same-run image equality and change sentinel, Unicode, locale/date/currency, responsive width | Same-run visual check is not a reviewed persistent pixel baseline |
| Intelligence | Deterministic change impact, failure taxonomy, traceability, synthetic seeded benchmark | Benchmark is a constructed example, not empirical production defect recall |
| Distribution | Dependency-free library, CLI, tarball install/import smoke test | No public npm release or adoption claim |

## Production integration
Extend adapters for environment-owned identity, databases, queues, contracts, and logs.
Run full FHIR profile and licensed EDI conformance suites against the authorized sandbox.
Add reviewed per-platform screenshot baselines and real assistive technology checks.
For public applications, run only low-volume read-only scenarios permitted by the service.
The Android public app is read-only and installed from its checked APK. iOS requires a
supported Mac/device and an authorized app. Performance and fault injection target owned services.

## Evidence
Allure includes observed enterprise cases and the specification gate; coverage artifacts
give exact module scope and thresholds. The selection benchmark reports count reduction and
recall against the explicitly listed synthetic cases, not time savings or production effectiveness.
The GitHub workflow keeps extended results separate from actual pass/fail gates.

The workflow also supports `workflow_call` for reuse from another workflow. For a
containerized local core run, build the repository Dockerfile with
`docker build -t unified-quality .` and run `docker run --rm unified-quality`.
The PostgreSQL/Kafka Compose profile is distinct from the core container.
See [ADR 0001](adr/0001-enterprise-core.md).

See [Healthcare interoperability and enterprise assurance](HEALTHCARE_INTEROPERABILITY.md) for mandatory health exchange scenarios and production boundaries.

Synthetic payer examples cover enrollment overlap, claims cost-sharing arithmetic,
appeal state transitions and pharmacy authorization boundaries. These invented test
rules are intentionally not representative of any insurer's policies.

Dependency overrides are pinned for patched minimatch and qs versions. Verify
both coverage and mutation runners after upgrading these transitive dependencies.
The audit gate still requires review of any residual moderate advisories.

The trace collector emits W3C-format traceparent values and correlated synthetic
operation spans, without retaining exception text, user identifiers or payloads.
The example artifact is local JSON, not an external OpenTelemetry deployment.
