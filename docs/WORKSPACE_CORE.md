# Workspace Core

Proposed shared contract for [Phases 11–16](PLATFORM_DEVELOPMENT_ROADMAP.md).

## Resume work safely

A page registers its module, route, active tab, resource type and ID, pinned version, selected component and eligible view state. Scope drafts by organization, authenticated user and resource or temporary draft ID. Keep a schema version and revision for recovery and conflict detection.

1. Preserve navigation state in memory. Save eligible edits locally after a short pause and flush pending changes on navigation where possible.
2. Sync eligible drafts to the server with revision checks. Show saving, saved locally, synchronized, conflict or failed. Keep both revisions on conflict.
3. Reauthorize before restoring. Offer recovery for incompatible drafts and request reconnection for device-only inputs. Clear active state on sign-out or organization change.
4. Restore the pinned snapshot and warn of newer versions. Refresh live data independently. Never replay a provider request, execution, load, message or approval on restore.

Exclude credentials, secret headers, raw response bodies and sensitive records from general workspace storage. Use approved retention and deletion policies. Autosave keeps a draft. Save version creates a reproducible milestone.

## Activity semantics

| Display | Update only when |
|---|---|
| Created | The resource is first saved |
| Last modified | Its content changes |
| Last opened by me | I explicitly view it |
| Last used by me | A workflow I initiate consumes it as input |
| Last executed / last successful run | An execution starts / finishes successfully |
| Last verified | A verification succeeds for this exact snapshot |
| Last refreshed | New source data is retrieved |

Record actor, organization, resource and version, action, outcome, server time and applicable run ID. Track failed checks and scheduled activity separately. A failed check must remain visible even after an earlier success. Use unknown for unavailable history. Keep personal recents separate from audit records.

## Pilot acceptance

Leave a draft with a selected node, return via Data Warehouse, reload, then open on a second authorized device. Verify draft content and version, local-only warnings, no duplicate executions and correct actor timestamps. Repeat offline, with conflicting edits, with revoked access and after organization switching.
