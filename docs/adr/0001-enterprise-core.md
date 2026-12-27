# ADR 0001: separate domain and evidence utilities from automation drivers

Status: proposed for review

Context: Web, API, mobile, database and event tests need shared data invariants and
consistent evidence without forcing every test into the same execution engine.

Decision: retain Playwright and Mobilewright; ship a dependency-free core package
and simple adapter registry. Run infrastructure and enterprise tests independently.
Use manifest IDs and observed test events for requirement coverage. Maintain full CI
regression even when impact analysis recommends a subset.

Consequences: Each driver keeps its own controls, timeouts and reporters. The core
does not certify third-party standards or replace production-grade delivery controls.
New adapters need independent tests and a documented runtime boundary.
