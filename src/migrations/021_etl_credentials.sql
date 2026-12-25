-- Apply as the database owner. Only the ETL server and a signed-in administrator
-- together can use the RPC. Provision the gateway fingerprint separately.
begin;
create schema if not exists etl_private;
revoke all on schema etl_private from public, anon, authenticated;
create table etl_private.gateway (
  fingerprint bytea primary key check (octet_length(fingerprint) = 32)
);
create table etl_private.credentials (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  company_id text not null,
  provider text not null check (length(provider) between 1 and 253),
  label text not null check (length(label) between 1 and 80),
  method text not null check (method in ('bearer','header','query','basic')),
  field_name text,
  secret_id uuid not null unique,
  updated_at timestamptz not null default now(),
  unique (owner_id, company_id, provider, label)
);
revoke all on etl_private.credentials, etl_private.gateway from public, anon, authenticated;
alter table etl_private.credentials enable row level security;
alter table etl_private.gateway enable row level security;

create function public.etl_credentials(gateway_key text, operation text, provider_host text, item jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  tenant text;
  cred etl_private.credentials%rowtype;
  secret_value text;
  secret_ref uuid;
begin
  if actor is null or not exists (
    select from etl_private.gateway where fingerprint = sha256(convert_to(gateway_key,'UTF8'))
  ) then raise insufficient_privilege; end if;
  select p.company_id::text into tenant from public.user_profiles p
    where p.id=actor and p.role in ('admin','super_admin');
  if tenant is null then raise insufficient_privilege; end if;

  if operation='create' then
    secret_ref := vault.create_secret(item->>'value');
    insert into etl_private.credentials(owner_id,company_id,provider,label,method,field_name,secret_id)
    values(actor,tenant,provider_host,item->>'label',item->>'method',item->>'field',secret_ref)
    returning * into cred;
  elsif operation in ('use','rotate','revoke') then
    select * into cred from etl_private.credentials c
      where c.id=(item->>'id')::uuid and c.company_id=tenant and c.owner_id=actor
        and c.provider=provider_host for update;
    if not found then raise no_data_found; end if;
    if operation='use' then
      select decrypted_secret into strict secret_value from vault.decrypted_secrets
        where id=cred.secret_id;
      return jsonb_build_object('method',cred.method,'field',cred.field_name,'value',secret_value);
    elsif operation='rotate' then
      if (item->>'method') is distinct from cred.method then raise insufficient_privilege; end if;
      perform vault.update_secret(cred.secret_id,item->>'value');
      update etl_private.credentials set updated_at=now() where id=cred.id;
    else
      delete from etl_private.credentials where id=cred.id;
      delete from vault.secrets where id=cred.secret_id;
    end if;
  elsif operation is distinct from 'list' then
    raise insufficient_privilege;
  end if;
  return jsonb_build_object('id',cred.id,'items',coalesce((
    select jsonb_agg(jsonb_build_object('id',c.id,'label',c.label,'method',c.method,
      'field',c.field_name,'updatedAt',c.updated_at) order by c.label)
    from etl_private.credentials c
    where c.owner_id=actor and c.company_id=tenant and c.provider=provider_host
  ),'[]'::jsonb));
end $$;
revoke all on function public.etl_credentials(text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.etl_credentials(text,text,text,jsonb) to authenticated;
commit;
