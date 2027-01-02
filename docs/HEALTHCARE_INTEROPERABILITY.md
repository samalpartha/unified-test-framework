# Healthcare interoperability and enterprise assurance

This reference suite uses only invented TEST-prefixed identifiers, fixture rules and an owned loopback service. No patient information, real insurer policies, clinical decisions, licensed implementation guides or external endpoints are used.

## Run

```bash
npm ci
npm run test:healthcare:interop
npm run test:healthcare
npm run test:enterprise:coverage
npm run quality:benchmark
npm run quality:package-smoke
npm run report:allure
```

The 15 additional enterprise scenarios (ENT-020 through ENT-034) are mandatory in the existing requirement gate and generate individual Allure evidence. The enterprise c8 coverage gate now instruments the healthcare module as a sixth file. The standalone interoperability command does not run browser tests. The existing healthcare command exercises the payer HTTP mock via Playwright.

## Executable coverage

| Domain | Implemented checks | Scope boundary |
|---|---|---|
| FHIR R4-shaped exchange | Closed collection graph: Patient, Coverage, Claim, ExplanationOfBenefit; local reference integrity, duplicate IDs, status/outcome and patient/coverage consistency | Not a FHIR validator; no full required-element, profile, terminology, SMART, search or server conformance |
| X12 eligibility and benefits | 270/271 synthetic TRN02 correlation, wrong or missing trace, reject invalid envelope | Transaction-set fragments only, no actual benefit loops or partner guides |
| X12 claim status | 276/277 synthetic trace correlation | No production claim-status code mapping |
| X12 claims/remittance | 837/835 CLM01/CLP01 one-to-one fixture identifiers, missing, extra and duplicate claims, ST/SE counts and control IDs | Not a general 837/835 mapper or monetary segment parser; no ISA/GS, 999/277CA, split/partial remittances or licensed guide validation |
| X12 other families | 278 authorization, 834 enrollment and 820 premium transaction-set envelope checks | No business-loop/operating-rule validation for these transaction families |
| HL7 v2.5.1 shaped messages | ADT A01 and ACK fixed delimiters, synthetic PID, control and sender/receiver correlation, AA/AE/AR | No full HL7 parsing, escaping, MLLP, clinical orders or results |
| Financial and data integrity | Integer-cent primary/secondary/member/adjustment ledger; row-level conservation; missing/extra/duplicate data; 1,000-row order-independent fixture batch | Fictional COB equation, not payer adjudication or reconciliation of monetary EDI/FHIR fields |
| Cross-format traceability | Synthetic FHIR Claim.id = CLM01/CLP01 = ledger id; one EOB per claim and matching coverage | Only the declared fixture crosswalk; IDs and payment conservation are checked independently |
| Privacy and access | Member/reviewer/auditor policy matrix (80 role/action/identity/assignment combinations); default deny; minimal audit without member IDs or payload | Policy oracle only, no real identity provider, HIPAA certification or penetration test |
| Operational resilience | Real HTTP and on-disk SQLite test-local adapter; content-type, invalid JSON, payload limit, unauthorized access, concurrent duplicate, changed-payload conflict, atomic receipt/outbox rollback, restart and durable replay | Not production ingestion; no outbox dispatcher, distributed lock/store, cryptographic identity or third-party clearinghouse |

The existing suites cover synthetic eligibility dates, enrollment, network status, prior authorization, claims lifecycle, appeals, pharmacy, service faults, contract checks, database and Kafka integration, accessibility, performance, and supply-chain evidence. The new test adapter stores only synthetic idempotency identifiers and request digests; it never persists raw messages. Real implementations need a reviewed sensitive-data handling and retention policy, not an assumption that hashing constitutes de-identification.

## Production integration backlog

- Partner-authorized FHIR R4 validation with the actual required implementation guides (e.g. payer-specific or Da Vinci profiles where applicable), terminology, OAuth/OIDC/SMART scopes and token lifecycle; patient access and provider access isolation.
- Licensed X12 005010 guides and companion guides: full ISA/GS envelopes, acknowledgments including 999 and 277CA, COB, enrollment, prior authorization, remittance adjustments, premium payment and provider-specific negative cases.
- NCPDP pharmacy transactions through authorized guides; benefit/formulary, refill and authorization paths. No claim of NCPDP conformance in the current suite.
- Authorized HL7 interface engines and transport; ADT lifecycle, laboratory/result and order workflows, sequence and duplicate recovery.
- Approved test environments for clinical and payer rule validation, Medicare/Medicaid/commercial plan variants, provider directories, claims pricing, appeals, financial balancing and data migration.
- Security review: actual access tokens and scopes, PHI-safe observability across logs, traces and attachments, encryption and key rotation, retention, auditability and cross-tenant tests.
- Performance and reliability at environment-specific volumes: SLA and percentile baselines, throughput, failover, backpressure, replay, restore and disaster-recovery drills; human UAT, real assistive technology and native iOS.
- Production promotion based on reviewed contracts, evidence, tester sign-off and explicit environment authorization.

## Reference points

- [HL7 FHIR R4 Claim](https://hl7.org/fhir/R4/claim.html)
- [HL7 FHIR R4 ExplanationOfBenefit](https://hl7.org/fhir/R4/explanationofbenefit.html)
- [CMS adopted standards and operating rules](https://www.cms.gov/priorities/key-initiatives/burden-reduction/administrative-simplification/hipaa/adopted-standards-operating-rules)

These resources explain the domains; they do not certify this synthetic subset.
