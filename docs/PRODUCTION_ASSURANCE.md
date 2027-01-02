# Production-oriented assurance reference

This increment implements executable roadmap foundations on top of the healthcare interoperability feature. It intentionally does not certify a production system or replace standards validators, identity providers, regulated data policies, clearinghouses, clinical reviewers or independent release approval.

## Quick start

```bash
npm ci
npm run test:roadmap
npm run test:enterprise:coverage
npm run quality:benchmark
npm run quality:package-smoke
npm run report:allure
```

ENT-035 through ENT-050 are mandatory enterprise cases. The coverage gate instruments eight core modules (previously six). All tests use synthetic identifiers, fixture responses, local SQLite files and an owned loopback HTTP endpoint.

## Durable outbox

`openDurableOutbox(filename, options)` provides a dependency-free Node SQLite reference with transactions, persistent state, per-tenant idempotency, conflict detection, leases, retry backoff and bounded dead-letter handling. Node 22.12 requires `--experimental-sqlite` (for example, `NODE_OPTIONS=--experimental-sqlite npm run test:roadmap`); Node 22.13+ enables SQLite by default. Without SQLite, the package and CLI still load, and opening the outbox reports `OUTBOX_SQLITE_UNAVAILABLE`.

- submit accepts only TEST-prefixed tenant/event IDs and SHA-256 digests, with replay and changed-digest conflict distinguished even after restart.
- claim atomically leases eligible work using a random fencing token. Two actual Node processes contend for the same database and only one receives the lease.
- complete/fail require an active token and unexpired lease. Expired and superseded acknowledgments are stale. Failed work returns to pending with bounded exponential backoff or enters the dead state; abandoned last attempts enter dead state on subsequent polling.
- configuration (schema version, attempt limit, lease and delay) is stored and checked on reopen. The module never persists raw healthcare payloads and does not dispatch messages itself.
- Delivery semantics are **at least once**, not exactly once. A crash after an external side effect but before acknowledgment requires idempotency at the receiving system.

Example for isolated fixture testing:

```js
import {openDurableOutbox} from '@unified-test-framework/quality-core';
const queue = openDurableOutbox(':memory:');
try {
  queue.submit({tenant:'TEST-T1',eventId:'TEST-E1',sha256:'a'.repeat(64)},Date.now());
  const lease = queue.claim(Date.now());
  if (lease) queue.complete(lease,Date.now());
} finally {
  queue.close();
}
```

The example acknowledges a synthetic item, not an actual external delivery. Production work needs a reviewed secure payload store, durable transactional write/outbox integration with the application database, downstream idempotency, distributed coordination, trusted nondecreasing clock assumptions, operational retention/cleanup, encryption, backups, schema migrations, access controls and monitored dispatcher/backpressure. The SQLite reference provides no multi-node high availability or measured production SLO.

## Healthcare profile assurance

The adapter contract accepts explicitly approved local profile identifiers and requires a valid and invalid fixture for each profile. An authorized adapter provides its configured ID, profile, HTTP status and OperationOutcome. The suite checks exact binding, result severity and expected validity; transport failure, unknown/malformed outcomes, timeout or adapter exceptions become blocked rather than successful negative tests. The report includes only safe outcome codes and fixture identifiers, not raw diagnostic text.

The owned HTTP fixture exercises the FHIR R4-shaped `Patient/$validate` route and distinguishes 200 with an error OperationOutcome from HTTP outage. This distinction follows [HL7 FHIR R4 validation operation](https://hl7.org/fhir/R4/operation-resource-validate.html). The fixture is not a real FHIR server or a standards validator. The adapter is responsible for mapping local profile aliases to canonical profiles, authenticating the target and reporting the actually applied profile. Its identity is configured, not cryptographically verified by this harness. AbortSignal is supplied on timeout; adapters must honor cancellation.

Authorized external validator integrations still require actual approved implementation guides, FHIR profiles and terminology, SMART/OAuth/OIDC token validation, full X12 interchange and guide/acknowledgment semantics, NCPDP guides and HL7 engines. No external partner traffic is sent by these tests.

## Authorization scope oracle

`healthcareScopeDecision` checks an independently verified identity context against exact issuer, audience, issuance and expiry, tenant, operation scope, role and subject/assigned-patient relationship. Unknown operations and malformed contexts deny by default; returned evidence omits subject and tenant identifiers.

**Trust boundary:** this function is a test oracle, not a JWT library or authentication middleware. A caller must authenticate the issuer, signature, audience and token lifecycle independently using a reviewed identity provider integration, then build the trusted context and query authoritative assignment data. Never treat unverified token claims or client-supplied roles as verified.

## Release evidence gate

`assessReleaseEvidence` evaluates an explicit required-gate policy at a particular revision and environment. Missing, duplicate, unknown, stale/future, skipped, flaky, unbound or altered artifacts block promotion. SHA-256 integrity is checked against an expected digest from the evidence manifest. This is not a cryptographic signature or an identity attestation; manifest source and policy need independent authorization.

The enterprise runner now deletes stale results and manifests before execution, assigns a run context, records the report and SHA-256 manifest, and independently reconstructs the current catalog result before returning success. Under GitHub Actions the context binds to GITHUB_SHA (the tested workflow revision), run ID and attempt. Local runs are explicitly marked local-synthetic with a zero revision sentinel and unique run ID. Local evidence is not production evidence. Allure and the standard enterprise artifact upload retain the manifest.

Only the **enterprise requirement report** is currently wired to this new independent gate. Other CI jobs keep their existing gates. Do not use the enterprise manifest as a whole-release attestation. Production sign-off still requires authorized versioned policy, trusted CI provenance, artifact signatures or attestations, environment-specific requirements, independent human review and tested rollback.

## Evidence and remaining roadmap

The new mandatory cases cover durable restart/replay, process contention, lease expiry/fencing, retry/dead-letter boundaries, profile positive and negative corpus integrity, actual loopback HTTP validation and outage, tenant/scope/assignment isolation, artifact integrity and catalog reconstruction. Use existing coverage and mutation commands for their scoped results. External profile conformance, licensed guides, live LLM evaluations, real patient systems, iOS execution, compliance review, production load/failover and independent adoption remain open milestones.

Before adopting in an authorized production environment:

1. Bind real domain contracts, profile validators, scopes, account/tenant directory and reviewer-assigned access rules.
2. Integrate the outbox with durable application data, approved secure storage and a monitored idempotent receiver.
3. Agree workload, p95/p99, RTO/RPO and availability targets; measure them under approved load, failure and restore conditions.
4. Integrate all pipeline and human sign-off evidence with trusted provenance and independently reviewed promotion policy.
5. Validate native iOS, assistive technology, human UAT, privacy, security and applicable compliance with actual approved environments.

## Subsequent increment

See [SMART-inspired access and signed release evidence](SMART_AND_SIGNED_RELEASE.md) for the next stacked feature, which adds a synthetic signed-token fixture and a multi-signer release verifier. The runner in this guide still uses a digest-only manifest; actual signing and production identity integration require independently trusted infrastructure.
