-- Read-only verification. Run against the same canonical database as the app.
SELECT to_regclass('public.operational_structure_events') IS NOT NULL AS audit_table_present,
       to_regprocedure('public.write_operational_structure(text,uuid,jsonb,uuid)') IS NOT NULL AS atomic_command_present;

SELECT has_function_privilege('authenticated',
  'public.write_operational_structure(text,uuid,jsonb,uuid)', 'EXECUTE') AS browser_can_mutate_structure;
-- Expected false.

SELECT tablename, policyname, cmd FROM pg_policies
WHERE schemaname = 'public' AND tablename IN (
  'operational_units','operational_unit_memberships','operational_unit_relationships','operational_structure_events'
)
ORDER BY tablename, policyname;
-- Structure tables should have SELECT policies, not tenant-wide ALL writes.

SELECT tgname, tgenabled FROM pg_trigger
WHERE NOT tgisinternal AND tgname IN (
  'operational_structure_validate','operational_membership_validate',
  'operational_unit_relationship_tenant','enterprises_internal_structure_guard','structure_events_immutable'
);

SELECT count(*) AS legacy_enterprises_for_explicit_review FROM public.enterprises
WHERE enterprise_tier IN ('regional_office','branch','department','unit','project');
