# Unified Quality Core

Node.js 22.12+ library and CLI. No runtime dependencies. Reconcile datasets, validate
a limited synthetic healthcare schema, exercise event delivery and retry behavior,
plan change-aware test runs, and gate requirements on observed outcomes.

Run `npm pack` in this directory, then install the tarball in an isolated project.
Registry publication is not required. See repository docs for limitations and examples.

Reconciliation accepts arrays of objects with their own reconciliation key.
When selecting explicit fields, provide a nonempty list of unique names; a
missing field on either matched row is a discrepancy, even if the other value
is undefined. Monetary totals require own safe-integer minor-unit fields.

The impact planner expects canonical, repository-relative POSIX paths.
Unknown or ambiguous changed paths (including traversal, drive-qualified paths,
backslashes, or empty segments) trigger the full catalog rather than an
optimistically partial test run. A catalog prefix may end in one slash.

The healthcare utilities expose bounded synthetic FHIR graph checks, X12 and HL7 acknowledgment correlation, payer ledger reconciliation, cross-format fixture checks and a minimal access-policy oracle. They are not full standards validators, clinical rules or production authorization. See the repository healthcare interoperability guide for exact scope.

The production-assurance reference exposes `openDurableOutbox`, `classifyFhirValidation`, `runProfileAssurance`, `healthcareScopeDecision`, `assessReleaseEvidence` and `verifyEnterpriseEvidence`. The outbox requires SQLite (Node 22.13+ by default, or Node 22.12 with `--experimental-sqlite`). Other library utilities and CLI commands remain available without SQLite. The SQLite outbox persists synthetic identifiers and digests, not payloads; delivery is at least once. Validator and verified identity context adapters require independently authorized sources. Evidence digests are integrity checks, not signatures. See the repository production-assurance guide for trust boundaries.

The next reference exposes `createSyntheticSmartGate`, `assessSyntheticPatientSearch`, `releaseAttestationBytes` and `verifyReleaseAttestation`. Strict synthetic RSA tokens and single-page patient search fixtures are not a general JWT/SMART implementation. The Ed25519 verifier checks configured distinct keys and actual artifact bytes, not signer identity or deployed CI provenance. Use the SMART and signed release guide for boundaries and examples.
