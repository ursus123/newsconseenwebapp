-- Supabase scheduler for reviewed, immutable ETL versions. Requires 020 and 021.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;
create table etl_private.scheduler (
  singleton boolean primary key default true check (singleton),
  origin text not null check(origin ~ '^https://[a-z0-9.-]+$'),
  heartbeat timestamptz
);
create table etl_private.schedules (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null, company_id text not null,
  pipeline_id uuid not null references public.etl_assets(id),
  name text not null check(length(trim(name)) between 1 and 100),
  cadence text not null check(cadence in ('hourly','daily','weekly')),
  zone text not null, at_time time not null, weekday int not null check(weekday between 0 and 6),
  next_at timestamptz not null, enabled boolean not null default true, archived boolean not null default false,
  bindings jsonb not null, created_at timestamptz not null default now()
);
create index etl_due on etl_private.schedules(next_at) where enabled;
create table etl_private.jobs (
  id uuid primary key default gen_random_uuid(), schedule_id uuid not null references etl_private.schedules,
  trigger_type text not null check(trigger_type in ('timer','manual','retry')),
  status text not null default 'queued' check(status in ('queued','running','succeeded','failed','cancelled')),
  queued_at timestamptz not null default now(), available_at timestamptz default now(),
  started_at timestamptz, ended_at timestamptz, attempt int not null default 0,
  ticket uuid unique, lease uuid unique, expires_at timestamptz,
  error text, outputs jsonb not null default '[]'
);
create unique index etl_one_active on etl_private.jobs(schedule_id) where status in ('queued','running');
create index etl_recent on etl_private.jobs(schedule_id,queued_at desc);
alter table etl_private.scheduler enable row level security;
alter table etl_private.schedules enable row level security;
alter table etl_private.jobs enable row level security;
revoke all on etl_private.scheduler,etl_private.schedules,etl_private.jobs from public,anon,authenticated;

create function etl_private.next_due(freq text, zone_name text, wall_time time, dow int, base_time timestamptz)
returns timestamptz language plpgsql stable set search_path='' as $$
declare local_now timestamp:=base_time at time zone zone_name;
  candidate timestamp; result timestamptz;
begin
  if freq='hourly' then
    candidate:=date_trunc('hour',local_now)+extract(minute from wall_time)*interval '1 minute';
    if candidate<=local_now then candidate:=candidate+interval '1 hour'; end if;
  else
    candidate:=local_now::date+wall_time;
    if freq='weekly' then
      candidate:=candidate+((dow-extract(dow from local_now)::int+7)%7)*interval '1 day';
    end if;
    if candidate<=local_now then
      candidate:=candidate+case when freq='weekly' then interval '7 days' else interval '1 day' end;
    end if;
  end if;
  result:=candidate at time zone zone_name;
  return result;
end $$;

create function etl_private.allowed(actor uuid, tenant text)
returns boolean language sql stable set search_path='' as $$
  select exists(select from public.user_profiles p where p.id=actor and p.company_id::text=tenant
    and p.role in ('admin','super_admin'))
$$;

create function public.etl_automation(operation text, item jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); tenant text; s etl_private.schedules%rowtype; job_id uuid;
begin
  select p.company_id::text into tenant from public.user_profiles p where p.id=actor;
  if tenant is null or not etl_private.allowed(actor,tenant) then raise insufficient_privilege; end if;
  if operation='list' then
    return jsonb_build_object(
      'heartbeat',(select heartbeat from etl_private.scheduler),
      'schedules',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
        select c.id,c.name,c.pipeline_id,c.cadence,c.zone,c.at_time,c.weekday,c.next_at,c.enabled,c.created_at,
          a.created_at as version_at,a.name as pipeline_name
        from etl_private.schedules c join public.etl_assets a on a.id=c.pipeline_id
        where c.company_id=tenant and c.owner_id=actor and not c.archived
      ) x),'[]'::jsonb),
      'jobs',coalesce((select jsonb_agg(to_jsonb(x) order by x.queued_at desc) from (
        select j.id,j.schedule_id,c.name,j.trigger_type,j.status,j.queued_at,j.available_at,j.started_at,j.ended_at,
               j.attempt,j.error,j.outputs,c.archived
        from etl_private.jobs j join etl_private.schedules c on c.id=j.schedule_id
        where c.company_id=tenant and c.owner_id=actor order by j.queued_at desc limit 100
      ) x),'[]'::jsonb));
  end if;
  if operation='create' then
    s.pipeline_id:=(item->>'pipelineId')::uuid;
    if not exists(select from public.etl_assets a where a.id=s.pipeline_id and a.kind='pipeline'
      and a.company_id=tenant and a.definition ? 'nodes') then raise exception 'Saved version unavailable'; end if;
    if jsonb_typeof(item->'bindings') is distinct from 'object' or octet_length(item::text)>131072
      or item->>'approved' is distinct from 'true' then raise exception 'Review the pipeline and its connections'; end if;
    if (select count(*) from etl_private.schedules where owner_id=actor and not archived)>=50 then
      raise exception 'Remove an unused schedule first'; end if;
  else
    select * into s from etl_private.schedules c where c.id=(item->>'id')::uuid and c.owner_id=actor
      and c.company_id=tenant and not c.archived for update;
    if not found then raise exception 'Schedule unavailable'; end if;
  end if;
  if operation in ('create','edit') then
    s.name:=trim(item->>'name');s.zone:=item->>'zone';s.cadence:=item->>'cadence';
    if not exists(select from pg_timezone_names where name=s.zone) or
      (item->>'time') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Invalid time or time zone';end if;
    s.at_time:=(item->>'time')::time;s.weekday:=(item->>'weekday')::int;
    s.next_at:=etl_private.next_due(s.cadence,s.zone,s.at_time,s.weekday,now());
    if operation='create' then
      insert into etl_private.schedules(owner_id,company_id,pipeline_id,name,cadence,zone,at_time,weekday,next_at,bindings)
        values(actor,tenant,s.pipeline_id,s.name,s.cadence,s.zone,s.at_time,s.weekday,s.next_at,item->'bindings') returning id into s.id;
    else
      update etl_private.schedules set name=s.name,cadence=s.cadence,zone=s.zone,at_time=s.at_time,weekday=s.weekday,next_at=s.next_at where id=s.id;
    end if;
  elsif operation in ('pause','remove','cancel') then
    update etl_private.jobs set status='cancelled',ended_at=now(),lease=null,ticket=null
      where schedule_id=s.id and status in ('running','queued');
    if operation<>'cancel' then
      update etl_private.schedules set enabled=false,archived=(operation='remove'),
        bindings=case when operation='remove' then '{}'::jsonb else bindings end where id=s.id;
    end if;
  elsif operation='resume' then
    update etl_private.schedules set enabled=true,
      next_at=etl_private.next_due(s.cadence,s.zone,s.at_time,s.weekday,now()) where id=s.id;
  elsif operation in ('run','retry') then
    insert into etl_private.jobs(schedule_id,trigger_type) values(s.id,case when operation='run' then 'manual' else 'retry' end)
      on conflict do nothing returning id into job_id;
    if job_id is null then raise exception 'This schedule already has an active run'; end if;
  else raise exception 'Unknown schedule action'; end if;
  return jsonb_build_object('id',s.id,'jobId',job_id);
end $$;
revoke all on function public.etl_automation(text,jsonb) from public,anon;
grant execute on function public.etl_automation(text,jsonb) to authenticated;

-- One short-lived ticket per dispatch. Only the server can exchange it for a lease.
create function etl_private.tick() returns void language plpgsql security definer set search_path='' as $$
declare dest text; s etl_private.schedules%rowtype; j etl_private.jobs%rowtype; token uuid;
begin
  if not pg_try_advisory_xact_lock(928640173) then return; end if;
  update etl_private.scheduler set heartbeat=now() returning origin into dest;
  if dest is null then return; end if;
  update etl_private.jobs set status=case when attempt<3 then 'queued' else 'failed' end,
    error='Worker timed out or did not respond.',ticket=null,lease=null,expires_at=null,
    available_at=now()+interval '1 minute',ended_at=case when attempt>=3 then now() end
    where status in ('queued','running') and expires_at<=now();
  for s in select * from etl_private.schedules where enabled and next_at<=now()
    order by next_at limit 50 for update skip locked loop
    insert into etl_private.jobs(schedule_id,trigger_type) values(s.id,'timer') on conflict do nothing;
    update etl_private.schedules set next_at=etl_private.next_due(s.cadence,s.zone,s.at_time,s.weekday,now()) where id=s.id;
  end loop;
  for j in select * from etl_private.jobs where status='queued' and available_at<=now() and ticket is null
    order by queued_at limit 10 for update skip locked loop
    select * into strict s from etl_private.schedules where id=j.schedule_id;
    if s.archived or not etl_private.allowed(s.owner_id,s.company_id) then
      update etl_private.jobs set status='failed',error='Schedule owner no longer has access.',ended_at=now() where id=j.id;
      update etl_private.schedules set enabled=false where id=s.id;
      continue;
    end if;
    token:=gen_random_uuid();
    update etl_private.jobs set ticket=token,attempt=attempt+1,expires_at=now()+interval '3 minutes' where id=j.id;
    perform net.http_post(url:=dest||'/api/etl-worker',body:=jsonb_build_object('ticket',token),timeout_milliseconds:=120000);
  end loop;
end $$;
revoke all on function etl_private.tick() from public, anon, authenticated;

create function public.etl_work(gateway_key text,operation text, token uuid, item jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  j etl_private.jobs%rowtype; s etl_private.schedules%rowtype; cred etl_private.credentials%rowtype;
  def jsonb; ans jsonb; part jsonb; results jsonb:='[]'; can_retry boolean;
begin
  if not exists(select from etl_private.gateway where fingerprint=sha256(convert_to(gateway_key,'UTF8')))
    then raise insufficient_privilege; end if;
  if operation='claim' then
    update etl_private.jobs set status='running',ticket=null,lease=gen_random_uuid(),started_at=now(),error=null,
      expires_at=now()+interval '3 minutes'
      where ticket=token and status='queued' and expires_at>now() returning * into j;
  else
    select * into j from etl_private.jobs where lease=token and status='running' and expires_at>now() for update;
  end if;
  if j.id is null then raise insufficient_privilege; end if;
  select * into strict s from etl_private.schedules where id=j.schedule_id;
  if s.archived or not etl_private.allowed(s.owner_id,s.company_id) then raise insufficient_privilege; end if;
  if operation='claim' then
    select definition into strict def from public.etl_assets where id=s.pipeline_id and company_id=s.company_id and kind='pipeline';
    return jsonb_build_object('graph',def,'bindings',s.bindings,'scheduleId',s.id,'name',s.name,
      'jobId',j.id,'trigger',j.trigger_type,'lease',j.lease,'versionId',s.pipeline_id,
      'origin',(select origin from etl_private.scheduler));
  elsif operation='auth' then
    if not s.bindings ? (item->>'node') or (s.bindings->(item->>'node')->>'credentialId') is distinct from (item->>'id')
      then raise insufficient_privilege; end if;
    if item->>'id' is null then return jsonb_build_object('credential',null); end if;
    select * into strict cred from etl_private.credentials c where c.id=(item->>'id')::uuid
      and c.owner_id=s.owner_id and c.company_id=s.company_id and c.provider=item->>'host';
    select jsonb_build_object('method',cred.method,'field',cred.field_name,'value',decrypted_secret) into strict ans
      from vault.decrypted_secrets where id=cred.secret_id;
    return jsonb_build_object('credential',ans);
  elsif operation='snapshot' then
    select coalesce(jsonb_agg(to_jsonb(a)),'[]'::jsonb) into ans from public.etl_assets a
      where a.company_id=s.company_id and a.kind in ('warehouse','raw','report')
      and a.id in (select v::uuid from jsonb_array_elements_text(item->'ids') v limit 16);
    return ans;
  elsif operation='table' then
    if (item->>'name') not in ('products','persons','enterprises','transactions','addresses','tasks')
      or (item->>'offset')::int not between 0 and 50000 then raise insufficient_privilege; end if;
    execute format('select jsonb_build_object(''count'',(select count(*) from public.%1$I where company_id::text=$1),
      ''data'',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from (select * from public.%1$I where company_id::text=$1
      order by id limit 1000 offset $2) x),''[]''::jsonb))',item->>'name') into ans using s.company_id,(item->>'offset')::int;
    return ans;
  elsif operation='fail' then
    can_retry:=coalesce((item->>'retry')::boolean,false) and j.attempt<3;
    update etl_private.jobs set status=case when can_retry then 'queued' else 'failed' end,
      error=left(item->>'error',240), available_at=now()+interval '1 minute'*j.attempt,expires_at=null,
      lease=null,ended_at=case when not can_retry then now() end where id=j.id;
  elsif operation='finish' then
    if jsonb_typeof(item->'outputs') is distinct from 'array' or jsonb_array_length(item->'outputs') not between 1 and 10
      then raise exception 'Missing scheduled outputs'; end if;
    for part in select * from jsonb_array_elements(item->'outputs') loop
      if (part->0->>'kind') not in ('raw','warehouse','report') or (part->0->>'id') is null then
        raise exception 'Unsupported scheduled output'; end if;
      insert into public.etl_assets(id,company_id,author,name,kind,source,definition,records)
        select r.id,s.company_id,s.owner_id,r.name,r.kind,r.source,r.definition,r.records
        from jsonb_to_recordset(part) as r(id uuid,name text,kind text,source text,definition jsonb,records jsonb)
        where r.kind=part->0->>'kind';
      results:=results||jsonb_build_array(jsonb_build_object('id',part->0->>'id','kind',part->0->>'kind',
        'rows',coalesce((part->0->'definition'->>'totalRows')::int,jsonb_array_length(part->0->'records'))));
    end loop;
    update etl_private.jobs set status='succeeded',outputs=results,ended_at=now(),lease=null,expires_at=null,error=null where id=j.id;
  else raise exception 'Unsupported action'; end if;
  return jsonb_build_object('ok',true);
end $$;
revoke all on function public.etl_work(text,text,uuid,jsonb) from public, authenticated, anon;
grant execute on function public.etl_work(text,text,uuid,jsonb) to anon;
-- Configure etl_private.scheduler.origin separately with the trusted deployment origin.
select cron.schedule('newsconseen-etl-dispatch','* * * * *','select etl_private.tick()');
commit;
