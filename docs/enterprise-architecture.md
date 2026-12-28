# Enterprise quality engineering architecture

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
