# Workspace acceptance record

Phase 16 has passed local recovery and election data checks. Staging acceptance remains open. No remote data was changed.

| Phase | Available locally | Remaining acceptance |
| --- | --- | --- |
| 11 | [Audit](PLATFORM_AUDIT.md) closed locally. All 86 entries classified. Shared snapshot reader and Query Builder inspector tested. | Confirm route behavior with representative staging roles. |
| 12 | One active ETL draft and a previous copy, selected node, viewport, optional cloud revisions and conflict choices | Test offline recovery and simultaneous edits on two real devices. Confirm storage limits and recovery after session expiration. |
| 13 | Continue working, pins, personal activity and separate usage and verification dates | Reopen yesterday’s snapshot from history and verify its ID and original save date. Personal activity is separate from run lineage. |
| 14 | Idjwi Chat follows the page, supports pinned context and shares the current session conversation | Check real provider answers, keyboard navigation, mobile layout and permission changes with pinned context. |
| 15 | Guided answers and a reviewable transformation draft with cancel, apply and recovery | Exercise access revocation during review and validate walkthroughs on each supported page. Approval changes the draft only. |
| 16 | Verified workbook and row hashes, normalization, two browser sessions, offline conflict resolution, keyboard interaction at mobile width and account switching | Complete the [staging return checklist](PLATFORM_DEVELOPMENT_ROADMAP.md#phase-16-return-checklist) on a separate draft. Preserve the original FEC snapshot. |

## Phase 16 evidence

The [public FEC workbook](https://www.fec.gov/documents/5645/2024presgeresults.xlsx) matched both SHA-256 values shown in the December 25 lineage. This is an independently downloaded copy. The browser fixture assigns its own ID and timestamps. It cannot establish that staging still contains the original record or that a past verification was recorded as personal activity.

The [profile check](../scripts/check-fec-workspace.mjs) reads the official worksheet, header 1 and rows 2–52. All 50 states and DC occur once. The 31 fields contain the jurisdiction and 30 numeric or nullable numeric measures. Every column reconciles to the workbook total. All jurisdictions reconcile independently to 155,238,302 popular votes and 538 electoral votes in aggregate. The check produced 1,326 popular and 102 electoral entries in memory. It preserved missing values and treated them as contributing nothing only for sums. The workbook distinguishes named write-ins from scattered write-ins using formatting and notes. Do not infer ballot access or write-in status from a blank or from the numeric import alone.

The browser check runs ETL, Query Builder and Idjwi with mocked services. It verifies selection and script recovery after navigation and reload, opens the exact fixture version, verifies its rows, cancels proposals, rejects approval after simulated role revocation, applies an authorized proposal, asks where work stopped and reopens the snapshot. Two isolated browser contexts share a mock revision store. A disconnected edit conflicts with a second browser's save and remains recoverable. The database check separately runs the actual asset policy and workspace migration locally.

The 23 formerly shell-only entries now have direct or delegated recovery, shared chat, explicit redirects or a fresh-start decision. The inventory is a static check. Sign-off still needs real navigation checks, mobile accessibility, provider responses, permissions and performance on staging. The production build warns about large bundles.

New SQL transfers are single-use and expire after one minute. Linked queries require manual execution. Offline mobile task entries stay in scoped IndexedDB until the user submits them from Sync. The service worker caches the public shell and static assets only. It no longer replays unowned requests. Inventory any legacy pending work before upgrading shared devices.

## Staging access

The project acceptance script targets https://staging.news-con-seen.com. The public endpoint returned HTTP 200. The required ACCEPTANCE_PASSWORD was unavailable. Before release, provide a staging-only session with authorized access to the source organization, confirm the preview revision and schema, then compare the original snapshot ID, timestamp and both digests. Do not substitute the browser fixture UUID.

## Rollout

1. Review old device storage before shared-device rollout. Legacy SQL history, tabs, notebooks and API drafts lack reliable individual ownership. They remain untouched. Provide owner-verified recovery and check older notebook references before switching users to the new keys.
2. Review storage policy for scripts and SQL. Scoped browser storage persists on the device. Keep secrets out of scripts. Session-only forms and conversations can disappear on reload. Reattach local files and fetch fresh previews explicitly.
3. Apply the reviewed migration in src/migrations/024_workspace_core.sql to staging before enabling cloud drafts in Settings. Sync defaults to off. Test with two organizations and a revoked role. Disable sync if conflicts or permission checks fail and preserve both revisions for recovery.

## Repeat local checks

Run from the repository root with the project dependencies installed. Make PGlite available to Node for the database check. Download the public workbook above to the indicated local path. Omitting FEC_WORKBOOK selects synthetic rows for a smoke test only.

```powershell
node scripts/audit-workspace.mjs --check
node --test src/workspace/*.test.js src/services/companyGraph*.test.js src/services/etl*.test.js src/services/api*.test.js src/services/pipelineExecution.test.js
node scripts/check-workspace-db.cjs
$env:ETL_BROWSER = "msedge"
$env:FEC_WORKBOOK = "windows/dist/phase16-fec.xlsx"
node scripts/check-fec-workspace.mjs $env:FEC_WORKBOOK
node scripts/check-workspace-ui.cjs
npm.cmd run build
```

Local results included 82 passing tests, database isolation and revision checks, browser recovery and proposal checks, and a successful production build.
