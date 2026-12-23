begin;
create table public.etl_assets (
  id uuid primary key default gen_random_uuid(),
  company_id text not null,
  author uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  name text not null check(length(trim(name)) between 1 and 120),
  kind text not null check(kind in ('pipeline','raw','warehouse','report','run')),
  source text not null,
  definition jsonb not null default '{}',
  records jsonb not null default '[]',
  row_count integer generated always as (jsonb_array_length(records)) stored,
  check(jsonb_typeof(records)='array' and jsonb_array_length(records)<=1000
    and octet_length(records::text)<=5000000)
);
create index on public.etl_assets(company_id, kind, created_at desc);
alter table public.etl_assets enable row level security;
revoke all on public.etl_assets from public, anon, authenticated;
grant select,insert on public.etl_assets to authenticated;
create policy etl_admin on public.etl_assets for all to authenticated using (
  exists(select 1 from public.user_profiles p where p.id=auth.uid()
    and p.company_id::text=etl_assets.company_id and p.role in ('admin','super_admin'))
) with check (
  author=auth.uid() and exists(select 1 from public.user_profiles p where p.id=auth.uid()
    and p.company_id::text=etl_assets.company_id and p.role in ('admin','super_admin'))
);

-- Apply only reviewed product edits, with an optimistic check and an atomic run record.
create function public.etl_update_products(tenant text, edits jsonb, pipeline_name text, lineage text)
returns void language plpgsql security invoker set search_path='' as $$
declare item jsonb;
begin
  if not exists(select 1 from public.user_profiles where id=auth.uid()
    and company_id::text=tenant and role in ('admin','super_admin')) then
    raise exception 'Administrator required';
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
  insert into public.etl_assets(company_id,name,kind,source,records)
    values(tenant,pipeline_name,'run',lineage,edits);
end $$;
revoke all on function public.etl_update_products(text,jsonb,text,text) from public,anon;
grant execute on function public.etl_update_products(text,jsonb,text,text) to authenticated;
commit;
