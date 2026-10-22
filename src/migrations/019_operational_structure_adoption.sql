-- Apply after 018. Non-destructive: existing enterprise rows are not converted.
BEGIN;

CREATE TABLE IF NOT EXISTS public.operational_structure_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id TEXT NOT NULL,
  actor_user_id UUID NOT NULL,
  entity_type TEXT NOT NULL,
  record_id UUID NOT NULL,
  operation TEXT NOT NULL,
  previous_record JSONB,
  current_record JSONB NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS operational_structure_events_tenant_idx
  ON public.operational_structure_events(company_id, occurred_at DESC);
ALTER TABLE public.operational_structure_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.operational_structure_events FROM anon, authenticated;
GRANT SELECT ON public.operational_structure_events TO authenticated;
CREATE POLICY structure_events_admin_read ON public.operational_structure_events
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.user_profiles p WHERE p.id = auth.uid()
    AND p.company_id = operational_structure_events.company_id AND p.role IN ('admin','super_admin')
  ));

CREATE OR REPLACE FUNCTION public.structure_events_append_only()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Operational structure audit events are append-only'; END $$;
CREATE TRIGGER structure_events_immutable BEFORE UPDATE OR DELETE ON public.operational_structure_events
  FOR EACH ROW EXECUTE FUNCTION public.structure_events_append_only();

CREATE OR REPLACE FUNCTION public.can_read_operational_unit(target_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.operational_units u
    JOIN public.user_profiles p ON p.id = auth.uid() AND p.company_id = u.company_id
    WHERE u.id = target_id AND (
      p.role IN ('admin','super_admin') OR EXISTS (
        SELECT 1 FROM public.operational_unit_memberships m
        WHERE m.company_id = u.company_id AND m.operational_unit_id = u.id
          AND m.user_id = p.id AND m.status = 'active'
          AND (m.valid_from IS NULL OR m.valid_from <= now())
          AND (m.valid_to IS NULL OR m.valid_to > now())
      )
    )
  )
$$;
REVOKE ALL ON FUNCTION public.can_read_operational_unit(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_operational_unit(UUID) TO authenticated;

-- Unit membership can grant scope: ordinary tenant-wide writes are prohibited.
DROP POLICY IF EXISTS operational_units_tenant_all ON public.operational_units;
DROP POLICY IF EXISTS operational_unit_memberships_tenant_all ON public.operational_unit_memberships;
DROP POLICY IF EXISTS operational_unit_relationships_tenant_all ON public.operational_unit_relationships;
CREATE POLICY units_governed_read ON public.operational_units FOR SELECT TO authenticated
  USING (public.can_read_operational_unit(id));
CREATE POLICY memberships_governed_read ON public.operational_unit_memberships FOR SELECT TO authenticated
  USING (company_id = public.my_company_id() AND (user_id = auth.uid() OR EXISTS (
    SELECT 1 FROM public.user_profiles p WHERE p.id = auth.uid() AND p.company_id = operational_unit_memberships.company_id
      AND p.role IN ('admin','super_admin')
  )));
CREATE POLICY unit_relationships_governed_read ON public.operational_unit_relationships FOR SELECT TO authenticated
  USING (public.can_read_operational_unit(source_unit_id) AND public.can_read_operational_unit(target_unit_id));

CREATE OR REPLACE FUNCTION public.validate_operational_unit_structure()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.company_id <> OLD.company_id OR NEW.organization_id <> OLD.organization_id) THEN
    RAISE EXCEPTION 'Unit identity cannot be reassigned to another organization';
  END IF;
  IF NEW.organization_id <> NEW.company_id THEN
    RAISE EXCEPTION 'Organization identity must match the verified tenant';
  END IF;
  IF NEW.manager_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.user_profiles
      WHERE id = NEW.manager_user_id AND company_id = NEW.company_id) THEN
    RAISE EXCEPTION 'Unit manager must belong to the same tenant';
  END IF;
  IF NEW.manager_person_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.persons
      WHERE id = NEW.manager_person_id AND company_id = NEW.company_id) THEN
    RAISE EXCEPTION 'Unit manager person must belong to the same tenant';
  END IF;
  IF NEW.parent_unit_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.operational_units p WHERE p.id = NEW.parent_unit_id
                   AND p.company_id = NEW.company_id AND p.status = 'active') THEN
      RAISE EXCEPTION 'Parent must be an active unit in the same tenant';
    END IF;
    IF EXISTS (
      WITH RECURSIVE ancestry AS (
        SELECT id, parent_unit_id FROM public.operational_units WHERE id = NEW.parent_unit_id
        UNION SELECT p.id, p.parent_unit_id FROM public.operational_units p JOIN ancestry a ON p.id = a.parent_unit_id
      ) SELECT 1 FROM ancestry WHERE id = NEW.id
    ) THEN RAISE EXCEPTION 'Operational-unit hierarchy cycle'; END IF;
  END IF;
  IF NEW.status <> 'active' AND EXISTS (SELECT 1 FROM public.operational_units
     WHERE parent_unit_id = NEW.id AND company_id = NEW.company_id AND status = 'active') THEN
    RAISE EXCEPTION 'Active child units require an active parent';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER operational_structure_validate BEFORE INSERT OR UPDATE ON public.operational_units
  FOR EACH ROW EXECUTE FUNCTION public.validate_operational_unit_structure();

CREATE OR REPLACE FUNCTION public.validate_unit_membership_identity()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.operational_units u WHERE u.id = NEW.operational_unit_id
      AND u.company_id = NEW.company_id AND (NEW.status <> 'active' OR u.status = 'active')) THEN
    RAISE EXCEPTION 'Membership requires a unit in the same tenant';
  END IF;
  IF NEW.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.user_profiles p
      WHERE p.id = NEW.user_id AND p.company_id = NEW.company_id) THEN
    RAISE EXCEPTION 'Membership user must belong to the same tenant';
  END IF;
  IF NEW.person_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.persons p
      WHERE p.id = NEW.person_id AND p.company_id = NEW.company_id) THEN
    RAISE EXCEPTION 'Membership person must belong to the same tenant';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER operational_membership_validate BEFORE INSERT OR UPDATE ON public.operational_unit_memberships
  FOR EACH ROW EXECUTE FUNCTION public.validate_unit_membership_identity();

CREATE OR REPLACE FUNCTION public.validate_unit_relationship_tenant()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.operational_units WHERE id = NEW.source_unit_id AND company_id = NEW.company_id)
     OR NOT EXISTS (SELECT 1 FROM public.operational_units WHERE id = NEW.target_unit_id AND company_id = NEW.company_id) THEN
    RAISE EXCEPTION 'Unit relationship endpoints must belong to the same tenant';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER operational_unit_relationship_tenant BEFORE INSERT OR UPDATE ON public.operational_unit_relationships
  FOR EACH ROW EXECUTE FUNCTION public.validate_unit_relationship_tenant();

CREATE OR REPLACE FUNCTION public.prevent_new_internal_enterprises()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.enterprise_tier IN ('regional_office','branch','department','unit','project') THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'Internal structures must be operational units';
    ELSIF NEW.enterprise_tier IS DISTINCT FROM OLD.enterprise_tier THEN
      RAISE EXCEPTION 'Internal structures must be operational units';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER enterprises_internal_structure_guard BEFORE INSERT OR UPDATE ON public.enterprises
  FOR EACH ROW EXECUTE FUNCTION public.prevent_new_internal_enterprises();

CREATE OR REPLACE FUNCTION public.write_operational_structure(
  p_entity TEXT, p_id UUID, p_payload JSONB, p_actor UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_table TEXT;
  allowed TEXT[];
  columns_sql TEXT;
  before_row JSONB;
  after_row JSONB;
  tenant TEXT := p_payload->>'company_id';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_profiles WHERE id = p_actor
    AND (role = 'super_admin' OR (company_id = tenant AND role = 'admin'))) THEN
    RAISE EXCEPTION 'Verified organization administrator required';
  END IF;
  -- Serialize structure mutations within a tenant, including hierarchy checks.
  PERFORM pg_advisory_xact_lock(hashtextextended('operational-structure:' || tenant, 0));
  IF p_entity = 'operational_unit' THEN
    target_table := 'operational_units';
    allowed := ARRAY['company_id','organization_id','unit_name','unit_type','parent_unit_id','status','created_by'];
  ELSIF p_entity = 'operational_unit_membership' THEN
    target_table := 'operational_unit_memberships';
    allowed := ARRAY['company_id','operational_unit_id','user_id','membership_role','status','permissions','valid_to'];
  ELSE RAISE EXCEPTION 'Unregistered structure mutation'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_payload) AS fields(key) WHERE NOT (key = ANY(allowed))) THEN
    RAISE EXCEPTION 'Unregistered structure fields';
  END IF;
  SELECT string_agg(format('%I', key), ',') INTO columns_sql FROM jsonb_object_keys(p_payload) AS fields(key);
  IF p_id IS NULL THEN
    IF p_entity = 'operational_unit_membership' AND EXISTS (
      SELECT 1 FROM public.operational_unit_memberships WHERE company_id = tenant
        AND operational_unit_id = (p_payload->>'operational_unit_id')::UUID
        AND user_id = (p_payload->>'user_id')::UUID AND status = 'active'
    ) THEN RAISE EXCEPTION 'Account already has an active membership in this unit'; END IF;
    EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I, $1) RETURNING to_jsonb(%I.*)',
      target_table, columns_sql, columns_sql, target_table, target_table) INTO after_row USING p_payload;
  ELSE
    EXECUTE format('SELECT to_jsonb(t.*) FROM public.%I t WHERE id=$1 AND company_id=$2 FOR UPDATE', target_table)
      INTO before_row USING p_id, tenant;
    IF before_row IS NULL THEN RAISE EXCEPTION 'Record not found in tenant'; END IF;
    EXECUTE format('UPDATE public.%I SET (%s) = (SELECT %s FROM jsonb_populate_record(NULL::public.%I, $1)) WHERE id=$2 AND company_id=$3 RETURNING to_jsonb(%I.*)',
      target_table, columns_sql, columns_sql, target_table, target_table) INTO after_row USING p_payload, p_id, tenant;
  END IF;
  INSERT INTO public.operational_structure_events(company_id, actor_user_id, entity_type, record_id, operation, previous_record, current_record)
    VALUES (tenant, p_actor, p_entity, (after_row->>'id')::UUID,
            CASE WHEN p_id IS NULL THEN 'created' ELSE 'updated' END, before_row, after_row);
  RETURN after_row;
END $$;
REVOKE ALL ON FUNCTION public.write_operational_structure(TEXT, UUID, JSONB, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.write_operational_structure(TEXT, UUID, JSONB, UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
