# Initial implementation validation, December 27, 2026

Validation used a clean lockfile install with Node 24.24.0, Playwright 1.66.1, Mobilewright 1.3.0 and a locally provisioned Chromium 158.0.8127.0 executable. The normal Playwright browser download was blocked by the execution environment (HTTP 403), so the local Chromium override was used; CI installs the Playwright-managed browsers. TypeScript checking completed successfully.

| Check | Observed result |
|---|---|
| npm ci --ignore-scripts | Passed, 276 packages from lockfile |
| npm run typecheck | Passed |
| npm run test:unit | 10/10 passed |
| npm run spec:validate | 3 scenarios, 2 requirement IDs; static traceability inventory |
| npm test (local web/API) | 51/51 passed, 14 web + 37 API, one worker, approximately 28 seconds |
| npm run test:mutation | 51/51 mutants killed in demo/domain.mjs, 100% scoped score, no timeouts/errors/survivors |
| Allure | Native Playwright result files verified, scenario requirement annotations and JSON attachments present; combined HTML generation succeeded; mutation gate raw report and result generated |
| Android discovery | 5 tests listed, not executed |
| iOS discovery | 2 user-app template tests listed, not executed |
| Public demo exercise | 7 network/DNS failures (ERR_EMPTY_RESPONSE and EAI_AGAIN), 1 intentionally skipped large APK verification. No public test passed in this restricted environment. |
| k6 | Runner started local demo and correctly failed with missing k6 executable (ENOENT); failure was recorded in Allure. Actual workload and metrics not obtained. CI installs k6. |
| Firefox/WebKit/native execution | Not verified; browsers and/or devices unavailable |

Verification is not an external adoption claim, whole-project mutation score, penetration-test certificate or WCAG compliance certificate. The draft PR is AI-assisted. Human review and GitHub-hosted CI are still needed. Device and public-target checks remain separate from deterministic local acceptance.

## Coverage, acceptance and synthetic payer extension

Local extension validation used Node 24.24 and an alternate Chromium binary from the npm-distributed Chromium package because the official Playwright browser CDN returned 403 and the system Chromium wrapper lacked a binary. The standard CI configuration still installs the official Playwright browser. The alternate binary is not a project dependency. Results: 18 unit tests, 66 local Web/API tests (10 synthetic healthcare tests), 3/3 scoped API/Web SDD scenarios and 2/2 declared requirements verified, 34/34 scoped technique gates met, zero skipped/flaky cases. Native mobile was discovered but not executed locally. Previous extended CI Android result: 4/5 passed, one UIAutomator dump infrastructure failure; the revised snapshot logic needs a fresh emulator run.

| Instrumented scope | Lines | Statements | Functions | Branches |
|---|---:|---:|---:|---:|
| Unit scope | 100% | 100% | 100% | 95.65% |
| Owned API server scope | 100% | 100% | 100% | 93.90% |
| Owned browser JavaScript | 100% | 100% | 100% | 90.62% |

These percentages do not apply to third-party sites, native applications, or uninstrumented framework modules. npm audit found 7 moderate and 0 high/critical findings; CycloneDX SBOM generated successfully. Human UAT sign-off remains pending. Synthetic payer tests do not certify real-world medical, claims, or regulatory behavior.
