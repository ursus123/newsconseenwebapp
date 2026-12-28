# Newsconseen platform roadmap · Phases 1–19

[Architectural principles](NEWSCONSEEN_ARCHITECTURE.md) · [Audit register](PLATFORM_AUDIT.md) · [ETL guide](ETL.md)

**Current position — Phase 11 audit and pilot complete locally.** Phases 12–16 remain in local development. See the [acceptance record](WORKSPACE_ACCEPTANCE.md) for implementation coverage and remaining checks. Phases 17–19 are deferred. These numbers track this ETL-to-platform program independently of earlier ontology and Company Graph release numbers.

**Resume the election exercise in Phase 16.** Save the original snapshot and use a separate draft for recovery tests. Use the exercise itself to validate Phases 17–19.

## Phases 1–10 · ETL baseline

| Phase | Capability | Evidence to retain |
|---|---|---|
| 1 | Source connections | A configured source returns a preview |
| 2 | Server extraction | Authorized requests report provider and service outcomes |
| 3 | Response exploration and mapping, including 3.5 | Nested metadata becomes selectable rows and columns |
| 4 | Chained API requests | A selected upstream value feeds a bounded request |
| 5 | File extraction | Worksheet and range settings reproduce the FEC preview |
| 6 | Pagination and batching | Multiple pages and stored batches retain row counts |
| 7 | Provider credentials | Credentials remain scoped to their owner and provider |
| 8 | Provenance and lineage | The saved FEC snapshot verifies all 51 ordered rows |
| 9 | Scheduling and monitoring | Staging timer test produced the expected row and lineage |
| 10 | Visual connectivity | Browser checks covered insertion, reconnect, undo and row labels |

Delivery evidence includes [ETL PR 4](https://github.com/ursus123/newsconseenwebapp/pull/4). Staging checks and pull request submission do not establish a production release.

## Phases 11–16 · Restore continuity and return to the exercise

| Phase | Deliverable | Acceptance test |
|---|---|---|
| 11 | Audit routes, authority, ontology and storage. Pilot shared resource references across ETL, Warehouse and Query Builder. | Resolve the same snapshot and version across all three. Deny another organization and record remaining module gaps. |
| 12 | [Workspace persistence](WORKSPACE_CORE.md), local recovery, cloud drafts and conflict resolution | Navigate away, reload, reconnect and restore on a second device. Preserve both conflicting revisions without rerunning work. |
| 13 | Activity history, last-used dates, Continue working and preferences | Opening and verifying an older snapshot today leaves its creation date unchanged. Selecting a recent item restores the intended version. |
| 14 | [Idjwi Chat](IDJWI_INTELLIGENCE_ARCHITECTURE.md) with visible page context and shared conversations | Ask “What am I looking at?” on two pages. Verify the answer changes with selection, respects pins and excludes inaccessible data. |
| 15 | Evidence-based guidance, visual walkthroughs and approved actions | Idjwi explains missing values cautiously, proposes a transformation draft and changes nothing on cancellation. Revoke access before approval and confirm denial. |
| 16 | Cross-module rollout, recovery, security and the FEC acceptance exercise | Review every audited route. Run the return checklist below on staging, record failures and resolve blocking issues before wider release. |

## Phase 16 return checklist

Local evidence is in the [acceptance record](WORKSPACE_ACCEPTANCE.md). The workbook digest, ordered row digest, data profile and normalization checks passed against a fresh public copy. The staging checklist remains open until the original asset and its access rules can be checked in the target organization.

- [ ] Reopen the FEC snapshot saved December 25, 2026 at 10:26:01 AM. Match its ID in lineage, worksheet **OFFICIAL 2024 PRES GE RESULTS**, header 1, rows 2–52, 51 records and 31 columns. Verify rows again. If the original cannot be found, explicitly identify any replacement.
- [ ] Use it as the source of a separate transformation draft. Insert Python notebook between Saved dataset and Data Warehouse. Leave for Query Builder and return. Confirm the graph, selection and pinned version survive navigation and refresh.
- [ ] Ask Idjwi “Where did I stop?” Expect a link to this snapshot and a distinction between the December 25 save, the December 26 verification and any new work. No invented activity or automatic execution.
- [ ] **Resume Step 6, data profiling.** Check the exact set of 50 states plus DC, duplicates, missing values, types, totals and workbook notes. A checksum establishes integrity only.
- [ ] Normalize popular votes and electoral allocations separately. Reconcile each jurisdiction with reported totals, explain exceptions and review outputs before loading. Preserve the original and compare independent sources when available.

## Phases 17–19 · Use the exercise to build organizational AI

| Phase | Deliverable | Acceptance test |
|---|---|---|
| 17 | [Ontology Manager](ONTOLOGY_ARCHITECTURE.md) pilot for versioned domain extensions | Define a contest, jurisdiction, candidacy, ballot choice and allocation. Review identity rules, dependencies and rollback before publishing. |
| 18 | Governed ETL mapping and publication | Preview matches and conflicts, approve a bounded import, trace a fact to its workbook and replay without duplicating facts. |
| 19 | First AI Studio pilot using the governed election domain | Configure an organization assistant, a restricted analyst variant and personal preferences. Compare answers against known results, test denied access, publish a reviewed correction and roll it back. |

Phase 19 demonstrates a business creating and governing one assistant. Broader agent creation, external deployment, advanced model customization and an ecosystem require separate scope decisions after the pilot.

## How to close a phase

Record the owner, status, changed modules, evidence links, staging build, tests, unresolved risks and next action here. Test permissions, isolation, accessibility, data freshness and recovery throughout. Update the audit register as gaps close. Record staging, review and production status separately.
