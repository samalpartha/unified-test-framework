# Synthetic healthcare payer reference suite

This is a generic, fictional payer sandbox. The rules are intentionally simple test oracles and do not implement real claim adjudication, actual clinical prior authorization, FHIR/X12 conformance, or regulatory certification. No employer or patient data is used. Supported data is intentionally limited to TEST-prefixed identifiers and fictional plans, service dates and cent amounts.

## Contract and data creation

Run `npm run demo` locally. Send a unique synthetic `X-Test-Session` header on all mock requests to keep data isolated. The exact JSON Schema is [contracts/healthcare-mock.schema.json](../contracts/healthcare-mock.schema.json). The consumer tests independently validate successful response structures and error contracts with Ajv.

| Operation | Method/path | Purpose |
|---|---|---|
| Create synthetic fixture | POST /api/mock/v1/fixtures | Body `{"seed":1234}`; two deterministic fictional members and providers; no PHI |
| Eligibility | GET /api/mock/v1/eligibility?memberId=...&providerId=...&serviceDate=... | Effective/termination dates, network status |
| Authorization | GET /api/mock/v1/authorization?serviceCode=TEST-ADVANCED | Synthetic required/not-required decision |
| Submit claim | POST /api/mock/v1/claims | Member, provider, service date, amount in integer cents, idempotency key |
| Read claim | GET /api/mock/v1/claims/{id} | Session-scoped claim |
| Transition | PATCH /api/mock/v1/claims/{id} | received -> in-review -> completed |
| Fault injection | GET eligible route with fault=unavailable | Controlled 503 followed by successful recovery |

The same seed creates the same identifiers, and each session owns its claim store. Changing the seed resets that session's fictional claim data. Reusing an idempotency key with the same claim returns the previously created claim; changing the payload returns 409. The implementation is an in-memory local test double, not a production service or authority on benefit rules.

## Executable payer-oriented test coverage

- Effective/termination date boundaries, strict calendar validation, network partitioning.
- Contract validations for fixture, eligibility, authorization, claim and error payloads including additional-field rejection.
- Claim workflow, invalid state transitions and integer-cent boundaries.
- Duplicate submission under concurrent requests, idempotency conflict, cross-session isolation.
- Dependency fault injection and recovery, unsupported methods/routes, missing records.
- Specification-driven acceptance path REQ-PAYER-001 / SDD-API-002.
- Synthetic data factory unit tests, repeatability and seed input validation.

Run `npm run test:healthcare`, `npm run test:uat`, `npm run test:contract` and `npm run test:coverage`. Data creation and mock calls are available through the local HTTP interface for additional Web, Mobilewright or other consumer test adapters.

## Interoperability extension

Run `npm run test:healthcare:interop` for the synthetic FHIR graph, X12 correlation, HL7 v2 acknowledgment, cross-format ledger, access policy and durable exchange scenarios. See [Healthcare interoperability and enterprise assurance](HEALTHCARE_INTEROPERABILITY.md) for the exact executable scope and limitations.

## Expansion priorities

For actual authorized payer systems, define contracts with the service owners, integrate approved synthetic members and claims, implement environment-specific access controls, and test EDI 270/271, 276/277, 837/835, FHIR profiles, claim pricing, coordination of benefits, enrollment, appeals, accessibility, reconciliation, and PHI redaction in logs. Production coverage requires source instrumentation and approved test environments. This sandbox does not substitute for these workflows or for compliance review.
