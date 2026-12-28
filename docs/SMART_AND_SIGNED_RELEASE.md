# SMART-inspired access and signed release evidence reference

## Scope and status

This milestone builds on PR #6 (50 mandatory enterprise scenarios, all 11 CI jobs green in [run #75](https://github.com/samalpartha/unified-test-framework/actions/runs/52230809378)). ENT-051 through ENT-070 add 20 mandatory cases for a 70-case enterprise catalog. The new code is a synthetic reference, not a standards-certified authorization server, FHIR server, production access-control library or release-signing service.

The package has no new runtime dependencies. Node's built-in crypto verifies actual RSA and Ed25519 signatures; the fixture tests generate fresh ephemeral key pairs. No real tokens, private keys, patient data, issuer endpoints or signing infrastructure are committed.

## Run locally

```bash
npm ci
npm run test:smart
npm run test:attestation
npm run test:enterprise:coverage
npm run quality:benchmark
npm run quality:package-smoke
```

The enterprise coverage gate now instruments ten core modules. The two new modules achieved 100% lines, branches and functions in local Node coverage. The dependency-free 69-case subset passed; Pact requires the installed dev dependency and is mandatory in the complete catalog. Eight targeted seeded defects in the new code were detected by assertions; this is not the scoped Stryker score or an exhaustive mutation campaign. The advisory constructed selection benchmark detects 25/25 seeded failing-test references across nine cases (539 selected of 630 possible); it is not measured production defect recall or elapsed-time savings.

## SMART-inspired synthetic access profile

The SMART App Launch specification distinguishes resource, context and identity scopes, and patient-level resource scopes are confined to the patient in context. See the [published HL7 SMART App Launch v2.2 scopes and launch context](https://hl7.org/fhir/smart-app-launch/STU2.2/scopes-and-launch-context.html). This fixture deliberately supports only an explicit read/search subset of patient-level scopes for Patient, Observation and Condition. Wildcards, user/system scopes, writes, granular scopes, remote key discovery and unsupported profile extensions are denied rather than approximated.

`createSyntheticSmartGate(policy)` compiles a test-only policy using pinned local RSA public keys (minimum 2048-bit modulus), reserved HTTPS .invalid issuer and audience, TEST-prefixed key, client, tenant, subject, patient and token IDs, a bounded lifetime in integer seconds, key activation/retirement windows and a synthetic token revocation list. The compact access token must use RS256 and at+jwt, with exact canonical JSON.stringify header/claim serialization and no extra fields. This strict fixture serialization rejects duplicates and ambiguous encodings; it is not a general JWT or JOSE implementation. The signed patient and tenant claims are a private synthetic profile, not mandatory SMART access-token claim names or a guarantee that a real SMART provider issues JWT access tokens. The token response and resource-server authorization context in a real integration must be independently verified.

The gate verifies the signature before relying on claims, checks issuer, audience and client binding, enforces issuance, not-before, expiry and lifetime, rejects revoked token IDs, then checks the exact resource action and server-resolved patient/tenant. Invalid authentication returns 401; authenticated policy denials return 403; valid synthetic requests return 200. Outputs contain only safe reason codes, not token contents. The caller supplies a trusted clock and target ownership resolution; never infer ownership from request parameters or trust unverified claims. This is a bearer-token fixture, not a replay-prevention or sender-constrained token solution.

`assessSyntheticPatientSearch(bundle,context)` checks a complete single-page synthetic searchset with exact match entries, a declared total, unique synthetic resource IDs and exact patient references. Zero matches are valid. Duplicates, missing or surplus entries, include/outcome entries, malformed or cross-patient resources and pagination are blocked. The oracle does not follow URLs and intentionally does not certify arbitrary FHIR search responses, paging, reference normalization or search parameter semantics.

An owned loopback HTTP fixture proves the 200/401/403 boundaries and safe OperationOutcome error responses. No network request leaves the test machine.

## Signed release evidence reference

`releaseAttestationBytes(manifest, signerId)` produces deterministic domain-separated bytes for an explicit versioned manifest. Signed fields include signer ID, revision, environment, run ID, observation timestamp and each required gate's ID, status, flake flag and SHA-256 digest. Gate ordering is normalized without accepting duplicate IDs. Extra or missing fields block verification.

`verifyReleaseAttestation(policy, manifest, signatures, artifacts, now)` requires at least two distinct configured Ed25519 public keys, verifies every required signer and key window, matches the exact revision/run/environment and freshness, and then invokes the prior release evidence oracle against actual artifact bytes. Signing a failing, skipped, flaky, missing or unknown gate does not promote it. Signatures alone are insufficient without content integrity and mandatory outcomes. Duplicate signer IDs, duplicate public keys and unexpected signatures block promotion.

This verifier is reusable but not wired into real CI signing or production promotion. The current enterprise runner continues to enforce its existing run-bound digest manifest; the new tests verify a separate multi-signer reference using ephemeral keys. Distinct keys do not establish distinct human identities or organizational separation of duties. Production requires trusted signer configuration/provenance, controlled key custody, revocation and identity binding, authorized policy governance, trusted timestamps, artifact acquisition, audit retention, deployment-specific gates and independently reviewed rollback procedures.

## Next acceptance milestones

1. Integrate an authorized SMART sandbox with reviewed OAuth/OIDC client libraries and approved key discovery/rotation, token exchange, refresh and revocation, patient context, backend service flows, and a real resource server.
2. Validate positive and negative FHIR profile, terminology and paginated search corpora; implement X12 999/277CA and partner-specific adjudication semantics from authorized guides, HL7 engine and NCPDP adapters.
3. Run workload, failure and restore drills against isolated distributed infrastructure with agreed latency, throughput, RTO/RPO and availability targets.
4. Integrate real CI provenance and independent trusted signers, with policy and key governance; maintain a separate human release authorization gate.
5. Add authorized native iOS, live model evaluation, accessibility/UAT and independent pilot evidence. No production or regulatory certification follows from these reference checks.
