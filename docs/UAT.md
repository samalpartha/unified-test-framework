# User acceptance checklist

Automated checks provide evidence for review. The following acceptance record requires a human business owner. Do not mark stakeholder approval as complete based on CI alone.

| Requirement | Automated evidence | Business acceptance |
|---|---|---|
| REQ-TASK-001 | SDD-WEB-001, SDD-API-001 | Create, complete, reopen, delete; expected data persists across refresh |
| REQ-FDROID-001 | SDD-MOBILE-001 | Open F-Droid and verify navigation is usable on a supported device |
| REQ-PAYER-001 | SDD-API-002 | Review fictional eligibility, claim submission and workflow transitions with the payer-domain owner |
| Synthetic CTA experiment | A/B tests in the local Web/API suites | Both CTAs lead to the same workflow; no claim about real-user preference |

Manual session:
- [ ] Review acceptance criteria with product owner.
- [ ] Validate representative personas, keyboard and assistive technology where appropriate.
- [ ] Exercise realistic workflows using safe synthetic data.
- [ ] Record unmet criteria, defects, severity and evidence.
- [ ] Confirm known limitations, environment, build/commit and device/browser.
- [ ] Record reviewer name, date, disposition and sign-off in the organization's approved system.

Reviewer: pending. Date: pending. Decision: pending. Do not infer sign-off.
