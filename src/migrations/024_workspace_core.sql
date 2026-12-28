-- Personal continuity data. Only the caller's currently authorized scope is accessible.
begin;
create schema if not exists workspace_private;
revoke all on schema workspace_private from public, anon, authenticated;
create table workspace_private.drafts(
 tenant_id text not null, owner_id uuid not null, revision integer not null,
 graph jsonb not null, saved_at timestamptz not null default now(),
 primary key(tenant_id,owner_id)
);
create table workspace_private.activity(
 id bigint generated always as identity primary key, tenant_id text not null, owner_id uuid not null,
 page text not null, kind text not null, resource_id uuid, action text not null, occurred timestamptz not null default now()
);
create index workspace_personal on workspace_private.activity(tenant_id,owner_id,id desc);
alter table workspace_private.drafts enable row level security;
alter table workspace_private.activity enable row level security;
revoke all on all tables in schema workspace_private from public,anon,authenticated;
create function public.workspace_core(tenant text,actor uuid,operation text,item jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 admin_access boolean;
 draft workspace_private.drafts%rowtype;
 rid uuid;
 answer jsonb;
begin
 if actor is null or actor is distinct from auth.uid() then raise insufficient_privilege; end if;
 select coalesce(p.role in ('admin','super_admin'),false) into admin_access
 from public.user_profiles p where p.id=actor and p.company_id::text=tenant;
 if not found then raise insufficient_privilege; end if;
 if operation='clear' then
   delete from workspace_private.activity where owner_id=actor and tenant_id=tenant;
   return '{}'::jsonb;
 elsif operation='history' then
   select coalesce(jsonb_agg(to_jsonb(a)),'[]') into answer from (
   select page,kind,resource_id as "resourceId",action,occurred as "at"
   from workspace_private.activity where owner_id=actor and tenant_id=tenant
   and (resource_id is null or (admin_access and exists(select from public.etl_assets e where e.id=resource_id and e.company_id=tenant)))
   order by id desc limit 240) a;
   return answer;
 elsif operation='event' then
   rid:=(item->>'resourceId')::uuid;
   if item->>'page' !~ '^[a-zA-Z][a-zA-Z0-9_-]{0,60}$'
     or item->>'action' not in ('opened','used','verified','failed','saved','executed','succeeded')
     or item->>'kind' not in ('page','pipeline','raw','warehouse','report','run','snapshot') then raise insufficient_privilege;end if;
   if rid is not null and (not admin_access or item->>'page'<>'ETL' or not exists(select from public.etl_assets e where e.company_id=tenant and e.id=rid)) then raise insufficient_privilege;end if;
   insert into workspace_private.activity(tenant_id,owner_id,page,kind,resource_id,action)
   values(tenant,actor,item->>'page',item->>'kind',rid,item->>'action');
   delete from workspace_private.activity where tenant_id=tenant and owner_id=actor and id <=
   (select id from workspace_private.activity where owner_id=actor and tenant_id=tenant order by id desc offset 240 limit 1);
   return '{}'::jsonb;
 end if;
 if not admin_access or operation not in ('read','save') then raise insufficient_privilege;end if;
 if operation='save' then
   if octet_length(item::text)>500000 or jsonb_typeof(item->'graph'->'nodes') is distinct from 'array'
     or jsonb_typeof(item->'graph'->'edges') is distinct from 'array' then raise exception 'Invalid draft';end if;
   if (item->>'revision')::integer=0 then
     insert into workspace_private.drafts(tenant_id,owner_id,revision,graph)
     values(tenant,actor,1,item->'graph') on conflict do nothing returning * into draft;
   else
     update workspace_private.drafts set graph=item->'graph',revision=revision+1,saved_at=now()
     where tenant_id=tenant and owner_id=actor and revision=(item->>'revision')::integer returning * into draft;
   end if;
   if draft.revision is null then raise exception 'Draft conflict' using errcode='40001';end if;
 else
   select * into draft from workspace_private.drafts where tenant_id=tenant and owner_id=actor;
 end if;
 if draft.revision is null then return null;end if;
 return jsonb_build_object('graph',draft.graph,'revision',draft.revision,'savedAt',draft.saved_at);
end $$;
revoke all on function public.workspace_core(text,uuid,text,jsonb) from public,anon;
grant execute on function public.workspace_core(text,uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
