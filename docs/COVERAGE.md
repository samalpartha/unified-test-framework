# Coverage and acceptance quality gates

The framework deliberately separates **code coverage** from **automation coverage**. A line exercised does not prove the assertion is meaningful. Mutation testing supplies an additional check on the demo domain oracle. A tagged test that did not pass does not count toward automation coverage.

## Code coverage

Run `npm run test:coverage` after installing Chromium. This runs the unit and local Web/API suites then generates HTML, LCOV and JSON summaries under `artifacts/coverage`. Each source file must meet 85% lines and statements, 80% functions and 70% branches.

| Scope | Instrumentation | Explicit files |
|---|---|---|
| Unit | c8 native V8 | Domain, experiment assignment, test design, SDD parser, Allure result writer |
| API server | c8 native V8 across the Playwright-owned server subprocess | Server, domain, experiment, synthetic healthcare mock |
| Browser UI | Playwright Chromium JavaScript coverage converted with v8-to-istanbul | Task Lab app.js only |

The runner refuses to credit missing evidence, a nonzero execution status, empty metrics, or a browser script whose bytes differ from the local owned source. Browser raw data is collected per test attempt and merged by source. Coverage excludes third-party apps, external libraries, platform internals, and test fixture code not included in the listed scopes. Browser code coverage only supports Chromium. Firefox/WebKit remain functional regression projects. Native Android/iOS code coverage requires access to instrumented app builds and is **not measured** for the public F-Droid APK.

Artifacts: HTML, LCOV and summary JSON for each scope; `quality-gate.json`; native Allure gate result with raw summary.

## Automation coverage

`npm run coverage:automation -- web api` consumes the execution manifest produced by the custom reporter. For device runs use `npm run coverage:automation -- mobile-android`. Run a fresh complete suite first. The declared plan in `specs/coverage-plan.json` defines technique minimums per project. YAML scenario IDs and requirement annotations must match a unique discovered test in the expected project.

Only a single clean expected pass counts. Skipped, undispatched, expected-failure, failed, interrupted, timed-out, retried/flaky and missing cases receive no credit. Requirements are verified only when every in-scope scenario passes. Runner errors and incomplete evidence fail the gate. This coverage reflects declared requirements and test-technique minimums, not all conceivable requirements or production code. The CI job summary and Allure gate expose results instead of deriving a misleading percentage from discovered tests.

## A/B testing and UAT

Run `npm run test:ab` for deterministic experiment assignment, stable bucketing, both variants, and equivalent task lifecycle. The synthetic unit sample checks reasonable assignment balance but makes no statistical claim about actual users, conversion, or causation. No real user analytics are collected. Experiment UI opt-in uses the local Task Lab only.

Run `npm run test:uat` for automated acceptance scenarios. SDD acceptance coverage is distinct from actual stakeholder UAT. See [UAT checklist](UAT.md). `npm run test:integration` exercises interactions across UI and API. Unit tests run independently with `npm run test:unit`.

## Reference patterns

- [Playwright coverage](https://playwright.dev/docs/api/class-coverage): Chromium precise coverage and Istanbul conversion.
- [c8](https://github.com/bcoe/c8): process-level V8 coverage, explicit include lists and per-file gates.
- [Allure history and retries](https://allurereport.org/docs/history-and-retries/): keep retry evidence distinct from final status.
- [WebdriverIO visual reporter](https://webdriver.io/docs/visual-testing/visual-reporter): baseline/diff reporting is a useful future extension, not implemented by this coverage gate.

No upstream implementation was copied. These tools/patterns inform the original integration.

## Supply-chain security

`npm run test:supply-chain` emits a CycloneDX SBOM from the lockfile and a full npm audit JSON. CI fails for missing evidence, audit failure, or high/critical findings. Moderate/low findings remain visible and require review; the gate is not a vulnerability-free certification. No automatic major downgrades are performed.
