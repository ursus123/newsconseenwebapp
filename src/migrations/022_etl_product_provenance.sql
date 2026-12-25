-- Keep the original four-argument RPC for clients running earlier releases.
-- This overload stores provenance in the same transaction as the reviewed edits.
begin;
create function public.etl_update_products(tenant text, edits jsonb, pipeline_name text, lineage text, provenance jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare item jsonb; receipt uuid;
begin
  if not exists(select 1 from public.user_profiles where id=auth.uid()
    and company_id::text=tenant and role in ('admin','super_admin')) then
    raise exception 'Administrator required';
  end if;
  if jsonb_typeof(provenance) is distinct from 'object'
     or provenance->>'version' is distinct from '1'
     or jsonb_typeof(provenance->'steps') is distinct from 'array'
     or jsonb_typeof(edits) is distinct from 'array' then
    raise exception 'Invalid load metadata';
  end if;
  if jsonb_array_length(edits) not between 1 and 1000 or
    (select count(distinct e->>'id') from jsonb_array_elements(edits) e) <> jsonb_array_length(edits)
    then raise exception 'Invalid product selection'; end if;
  for item in select * from jsonb_array_elements(edits) loop
    if jsonb_typeof(item->'description') is distinct from 'string'
      or length(trim(item->>'description')) not between 1 and 2000 then
      raise exception 'Invalid description';
    end if;
    update public.products set description=item->>'description'
      where company_id::text=tenant and id::text=item->>'id'
      and description is not distinct from (item->>'before');
    if not found then raise exception 'Product unavailable or changed. Preview again.'; end if;
  end loop;
  insert into public.etl_assets(company_id,name,kind,source,records,definition)
    values(tenant,pipeline_name,'run',lineage,edits,jsonb_build_object('provenance',provenance)) returning id into receipt;
  return receipt;
end $$;
revoke all on function public.etl_update_products(text,jsonb,text,text,jsonb) from public,anon;
grant execute on function public.etl_update_products(text,jsonb,text,text,jsonb) to authenticated;
commit;
