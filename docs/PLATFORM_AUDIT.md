# Phase 11 platform audit

**Phase 11 closed locally for route classification and the resource pilot.** The [inventory](WORKSPACE_ROUTE_INVENTORY.md) assigns a disposition to 84 named entries, the root and the fallback. The authenticated wildcard delegates to the inner router. Warehouse is an ETL view. The findings below describe the Phase 11 baseline. See [Phase 16 evidence](WORKSPACE_ACCEPTANCE.md) for subsequent fixes to the 23 shell-only entries, route allowlist, storage scope and SQL handoffs.

## How to use the matrix

Run `node scripts/audit-workspace.mjs --check` after routing changes. Review new routes before regenerating. Source links identify the owner area’s evidence. Hook names show opted-in state. Shell-only indicates risk of losing component state on unmount. A zero direct storage count leaves nested components and services unmeasured.

For each row, open a permitted record, change the listed state, leave, return and reload on desktop and mobile. Compare against the last column. Switch organizations and revoke the role before reopening. Require fresh authorization and no prior user's content in chat, suggestions or history. Assert that navigation never submits a pending operation. Public and fallback paths should record no personal activity. The current page-name pattern in WorkspaceCore can admit unknown paths and redirects. Test an explicit allowlist before rollout.

## Findings and decisions

| Area | Evidence and decision | Phase 16 regression |
|---|---|---|
| Identity and access | [Workspace scope](../src/workspace/core.js) partitions device keys by tenant, actor and role. Browser keys cannot enforce grants. [020](../src/migrations/020_etl.sql) limits assets to company administrators. [024](../src/migrations/024_workspace_core.sql) checks workspace calls. | Switch users on one device, revoke admin while a preview is open and verify cached data clears. |
| Data Core | [Resolver](../src/workspace/asset.js) reads the company and root UUID, checks child batches and rejects mismatched kind or saved time for inspection. Each insert creates a version. ETL and Warehouse share this reader. Query Builder displays first-row fields and count only. | Use two same-name saves and confirm the older UUID survives navigation. Never substitute a newer result. |
| Ontology and Idjwi | [Graph fixture](../src/services/companyGraphService.test.js) traces tenant-a enterprise e1 through the governed graph packet, exposure filtering and Idjwi intent. A graph projection is evidence about a canonical entity. An election row is a source observation and has no automatic entity mapping. | Check a live answer against the permitted source and assertion status. Exclude hidden fields, distinguish derived assertions and test with external advisors disabled. |
| History | [WorkspaceCore](../src/workspace/WorkspaceCore.jsx) handles personal activity separately from saved lineage. The local list is bounded to 60 and migration 024 caps events at 240. | Opening or verifying a snapshot must leave its creation time and checksum intact. |
| Browser storage | Scanner, application recents, market history and last enterprise use email keys. ML kernels use company keys. StockCounter uses differing enterprise and company fallbacks. Desktop and advisor preferences include device-wide keys. | Scope sensitive state and normalize stock draft keys before shared-device use. Verify no cross-user suggestions or kernel execution. |
| SQL handoff | MapView, ChartCard, DashboardWidgetsGrid and copilotchat use browser session handoffs read by QueryBuilder. Legacy qb_load_sql and qb_preload_sql lack tenant and actor binding. | Replace with scoped, expiring handoffs. Test a user switch between creation and consumption. |

## Legacy recovery decision

Keep old SQL tabs, notebook stores and company API drafts untouched and separate. Do not infer ownership from a browser, email or company alone. A recovery tool must require independent ownership evidence and current access to the destination organization. Without evidence leave the entry quarantined. On a verified device, preview names and counts only, remove secrets and response bodies, require explicit selection, and copy to new IDs without overwriting existing work. Rebind notebook references in a new pipeline version only after review. Compare counts, reopen without execution and support rollback of imported copies. Deletion of originals requires a separate decision. The recovery tool remains a rollout task.

## Findings from the election exercise

| Observation | Evidence and limits | Next check |
|---|---|---|
| The user lost working context after leaving a page. | Reported during ETL navigation. The underlying cause and other affected routes remain unverified. | Reproduce with an unsaved draft, then distinguish navigation, reload, sign-out and account switch. |
| An older saved snapshot was easy to mistake for today's work. | The December 25 snapshot was verified on December 26. The saved timestamp remained visible. | Check whether open, verification and reuse events are recorded separately. Never infer historical activity from a save date. |
| The green button says Add with AI. | The screenshot shows a creation entry point. | Inventory the current creation flows, permissions and conversation ownership before changing the entry point. |
| A saved snapshot retained source evidence. | The FEC lineage view reported 51 matching rows, 31 fields and worksheet rows 2–52. | Reopen by snapshot ID and check uniqueness, coverage and totals separately. |

## Original audit scope

| Area | Starting points | Evidence required |
|---|---|---|
| Routes and state | src/App.jsx, src/Layout.jsx, src/pages | For each route record owner, active resource, unmount behavior, cache, recovery and mobile behavior. |
| Editing and storage | ETL, Query Builder, forms, reports and notebook storage | Identify durable versions, browser-only inputs, secrets, conflict handling and replay risks. |
| Business meaning | Ontology registry, Company Graph, operational units | Trace one entity from canonical record through permissions, projection and an Idjwi answer. Record conflicting definitions. |
| Data and history | ETL migrations 020–023, lineage, activity and audit records | Trace identifiers, timestamps, event authors, retention and load approval. |
| Assistance | Existing Idjwi chat, engine, memory, advisor adapters and tools | Test current-page awareness, evidence, denied actions, correction and operation with external advisors disabled. |

For each module, record a reproduction, expected outcome, observed outcome, evidence link, risk, owner, reuse or change decision and regression test. Include two organizations, distinct roles, revoked access and shared-device switching. Phase 11 closes when every route has a disposition and the shared contracts have working pilot tests.
