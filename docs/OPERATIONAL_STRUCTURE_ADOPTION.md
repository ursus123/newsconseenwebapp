# Operational structure contract adoption

**Authority:** Implementation and migration boundary for `operational-structure.v1`

**Updated:** 2026-10-22

**Scope:** Shared foundation; individual operational pages will be refined separately.

## Identity and authority

- Tenant/company is the authenticated isolation boundary, not an Enterprise UUID.
- Enterprise represents an organization or counterparty. A distinct subsidiary or
  independently operated franchise may be an Enterprise; its internal structure
  still uses units. Industry does not determine legal/organization type.
- OperationalUnit represents an internal department, branch, warehouse, pharmacy,
  field team, project, temporary operation or generic bounded operation.
- `enterprise_id` is a business reference; `operational_unit_id` owns operational
  scope. Neither can be substituted for the other.
- Hierarchy is structural. Membership validity, role and backend policy authorize
  actions; parent access does not automatically grant sibling/descendant access.

## Implemented foundation

The web route `/OperationalUnits` and desktop entry expose bounded authorized unit
identity, hierarchy and lifecycle. Administrators can create/edit units, assign
same-tenant accounts and end memberships without deleting history. Other callers
receive only explicitly verified membership units. Units and user memberships
already feed canonical tenant context and registry-driven Company Graph reads.

`GET /tenant-context/operational-structure` returns `operational-structure.v1`,
capabilities, registered unit types, units, administrator account/membership data,
legacy review candidates and partial-state diagnostics. Backend failure remains
visible. Requests carry a Supabase bearer session; browser context never grants
authority. Administrator status is revalidated on each write, bypassing the
short-lived context cache.

Unit and membership commands use a service-only Supabase RPC, with same-transaction
actor-attributed events in `public.operational_structure_events`. Per-tenant
transaction locks serialize hierarchy changes. Cache invalidation makes subsequent
Idjwi/graph requests rebuild canonical context; it does not mark an agent action
executed or promote chat to truth.

Shared list helpers query a single explicit tenant and propagate source failures.
They no longer merge creator-email matches or silently reassign tenant ownership.
Platform administrators also choose an explicit tenant for ordinary entity lists.
Platform-wide administrative APIs retain their separate authorization paths.

`dataService.updateRecord` now uses the governed canonical PATCH endpoint, preserving
the original creator and tenant. Shared write allowlists retain operational-unit
ownership. Canonical repositories validate active same-tenant ownership and
management authority on both existing and target units before updates.

Enterprise creation no longer offers internal tiers. Existing legacy internal-tier
rows remain readable/editable without changing their classification. The database
guard rejects new internal-tier enterprises. Internal organization-chart authoring
is replaced with a link to unit management; management descriptions are not access
controls. The enterprise subtype field uses the canonical field name and shared
taxonomy selector. Onboarding explicitly asks for canonical organization type and
does not infer it from education/healthcare or save an industry as a subtype.

## Migration and environment boundary

1. Identify the database used by `python_layer/.env` and confirm whether it is
   dedicated testing or shared. A local process can still connect to hosted data.
2. Verify migration 004 and its tables exist. Migration 019 introduces no enterprise
   conversion, deletion, bulk ownership assignment or tenant reassignment.
3. Apply `src/migrations/019_operational_structure_adoption.sql` transactionally.
   It creates the canonical structure event table, guarded mutation RPC,
   tenant/hierarchy/identity checks, read policies and enterprise-tier guard.
4. Direct browser unit/membership writes are removed. The service-role key remains
   server-only. Missing RPC/migration produces a visible unavailable response.
5. Verify administrator create/edit, unit parent validation, account membership,
   membership ending, cross-tenant denial, worker identity and graph/Idjwi scope
   under separate role sessions. Test concurrent hierarchy changes and audit
   rollback in a disposable database before shared-environment rollout.

Automated tests and a build do not establish migration application or live
role/device acceptance. Do not mark those checks passed until observed.

## Explicit page-by-page follow-up

- Review each record form, import and specialized application for an ownership
  selector and the governed create/update paths. Unassigned existing records stay
  organization-wide; membership alone does not assign workers to tasks.
- Review remaining direct SDK reads/writes, deletes, exports, scope selectors,
  background workflows and legacy custom app definitions against role/unit policy.
  This foundation does not claim every legacy RLS policy is already unit-aware.
- Replace old branch/departments terminology and analytics that still interpret
  enterprise tiers as internal structure.
- Build explicit reviewed legacy conversion: classify internal vs distinct
  organizations, preview reference and ownership changes, preserve old IDs/history,
  apply approved changes transactionally and verify graph and access afterward.
  The review list in this release is not a conversion tool.
- Add governed record-assignment and cross-unit relationship editors, mobile
  role/device acceptance, and principal-safe live refresh across sessions.
- Do not add browser fallback to Graph, Intelligence Inbox or unit administration.

## Verification commands

```powershell
.\.venv311\Scripts\python.exe -m pytest python_layer/tests/test_operational_structure.py python_layer/tests/test_onboarding_workspace.py python_layer/tests/test_tenant_context_repository.py python_layer/tests/test_tenant_context_concurrency.py python_layer/tests/test_company_graph.py python_layer/tests/test_operational_snapshot.py -q
node --test src/lib/tenantScope.test.js
npx.cmd vitest run src/pages/OperationalUnits.test.jsx
npm.cmd run lint
npm.cmd run build
```

## Observed verification (2026-10-21)

Migration 019 was applied to the shared staging Supabase database after frontend,
backend and database project identities were verified. The enterprise row count
was unchanged. The local API was restarted from `python_layer` and six live checks
passed: administrator read, manager read, manager mutation denial, both accounts'
cross-tenant denial, and anonymous denial. These checks made no canonical record
changes. Create/edit/end-membership, atomic audit rollback, hierarchy cycles,
reference isolation and RLS were exercised in disposable embedded PostgreSQL.

The final backend regression selection passed 106 tests, including five local CORS
checks. Explicit localhost and loopback origins on ports 5173/5174 now share the
same trusted-origin definition; wildcard configuration never permits arbitrary
origins. A final browser preflight was included in live local validation on October 22.
The new page's four interaction
tests, nine tenant/identity/boundary checks, 22 disposable PostgreSQL checks and
the production build passed. Changed UI files pass targeted lint. Repository-wide
lint remains blocked by unrelated existing errors. This work has not deployed the
updated backend/frontend to hosted staging, and does not claim native/mobile or
all-page acceptance. The local app uses the migrated shared staging database.
