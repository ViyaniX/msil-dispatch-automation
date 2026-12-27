begin;
-- Transfer only operational CNS tables into an empty hosted organization.
-- No accounts, login data, sessions, Outlook config, or local permission grants.
create table public.cns_local_migration_runs (
 org_id uuid primary key references public.organizations(id), run_id uuid not null,
 actor uuid not null references auth.users(id), expected jsonb not null,
 status text not null default 'Staging' check(status in ('Staging','Complete')),
 created_at timestamptz not null default now(), completed_at timestamptz
);
create table public.cns_local_migration_stage (
 org_id uuid not null references public.cns_local_migration_runs(org_id),
 entity text not null check(entity in ('batch','change','evidence','requirement')),
 item text not null, payload jsonb not null, primary key(org_id,entity,item)
);
alter table public.cns_local_migration_runs enable row level security;
alter table public.cns_local_migration_stage enable row level security;
revoke all on public.cns_local_migration_runs,public.cns_local_migration_stage from public,anon,authenticated;

create function public.cns_local_migrate(organization uuid, command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.cns_local_migration_runs; actor uuid; op text:=command->>'op';
 run uuid:=(command->>'run')::uuid; v jsonb; e text; k text; counts jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(organization::text,9));
 select * into r from public.cns_local_migration_runs where org_id=organization;
 if op='begin' then
   actor:=(command->>'actor')::uuid;
   if not exists(select 1 from public.memberships where org_id=organization and user_id=actor and active and role='Admin') then raise insufficient_privilege; end if;
   if r.run_id is not null then
     if r.run_id=run and r.expected=command->'expected' then return jsonb_build_object('status',r.status); end if;
     raise exception 'An earlier migration exists; review it before restarting';
   end if;
   if exists(select 1 from public.cns_batches where org_id=organization)
      or exists(select 1 from public.cns_requirements where org_id=organization)
      or exists(select 1 from public.cns_evidence where org_id=organization)
      or exists(select 1 from public.cns_online_mail_settings where org_id=organization) then
     raise exception 'Hosted CNS workspace or mail baseline is not empty; no overwrite allowed';
   end if;
   if (command->'expected'->>'batch')::bigint<1 or (command->'expected'->>'requirement')::bigint<1 then raise invalid_parameter_value; end if;
   insert into public.cns_local_migration_runs(org_id,run_id,actor,expected) values(organization,run,actor,command->'expected');
   return jsonb_build_object('status','Staging');
 end if;
 if r.run_id is null or r.run_id<>run then raise invalid_parameter_value; end if;
 if op='abort' then
   if r.status<>'Staging' then raise invalid_parameter_value; end if;
   delete from public.cns_local_migration_stage where org_id=organization;
   delete from public.cns_local_migration_runs where org_id=organization;
   return jsonb_build_object('status','Aborted');
 end if;
 if r.status='Complete' then return jsonb_build_object('status','Complete','counts',r.expected); end if;
 if op='put' then
   if jsonb_typeof(command->'rows')<>'array' or jsonb_array_length(command->'rows')>500 or octet_length(command::text)>2000000 then raise invalid_parameter_value; end if;
   for v in select value from jsonb_array_elements(command->'rows') loop
     e:=v->>'entity'; k:=v->>'item';
     if e not in ('batch','change','evidence','requirement') or length(k)>1024 or jsonb_typeof(v->'payload')<>'object' then raise invalid_parameter_value; end if;
     if exists(select 1 from public.cns_local_migration_stage where org_id=organization and entity=e and item=k and payload<>v->'payload') then raise exception 'Conflicting staged row'; end if;
     insert into public.cns_local_migration_stage(org_id,entity,item,payload) values(organization,e,k,v->'payload') on conflict do nothing;
   end loop;
   return jsonb_build_object('status','Staging');
 elsif op='finalize' then
   select jsonb_build_object('batch',count(*) filter(where entity='batch'),'change',count(*) filter(where entity='change'),
     'evidence',count(*) filter(where entity='evidence'),'requirement',count(*) filter(where entity='requirement'))
     into counts from public.cns_local_migration_stage where org_id=organization;
   if r.expected<>counts then raise exception 'Staged counts disagree'; end if;
   if exists(select 1 from public.cns_batches where org_id=organization)
      or exists(select 1 from public.cns_requirements where org_id=organization)
      or exists(select 1 from public.cns_evidence where org_id=organization)
      or exists(select 1 from public.cns_online_mail_settings where org_id=organization) then
     raise exception 'Hosted CNS workspace or mail baseline changed; no overwrite allowed';
   end if;
   if not exists(select 1 from public.memberships where org_id=organization and user_id=r.actor and active and role='Admin') then raise insufficient_privilege; end if;
   insert into public.cns_batches(org_id,version,actor,at,log)
     select organization,(payload->>'version')::bigint,r.actor,(payload->>'at')::timestamptz,payload->'log'
     from public.cns_local_migration_stage where org_id=organization and entity='batch';
   insert into public.cns_changes(org_id,version,entity,item,before_value,after_value)
     select organization,(payload->>'version')::bigint,payload->>'entity',payload->>'item',payload->'before',payload->'after'
     from public.cns_local_migration_stage where org_id=organization and entity='change';
   insert into public.cns_evidence(org_id,item,version,source,trip,payload)
     select organization,payload->>'item',(payload->>'version')::bigint,payload->>'source',payload->>'trip',payload->'payload'
     from public.cns_local_migration_stage where org_id=organization and entity='evidence';
   insert into public.cns_requirements(org_id,trip,customer,version,item,cns,freight,eligible,deadline,payload)
     select organization,payload->>'trip',payload->>'customer',(payload->>'version')::bigint,payload->>'item',
       nullif(payload->>'cns',''),(payload->>'amount_paise')::numeric/100,nullif(payload->>'eligible','')::timestamptz,
       nullif(payload->>'deadline','')::timestamptz,payload->'payload'
     from public.cns_local_migration_stage where org_id=organization and entity='requirement';
   -- Foreign keys and existing unique indexes validate all inserted data.
   delete from public.cns_local_migration_stage where org_id=organization;
   update public.cns_local_migration_runs set status='Complete',completed_at=now() where org_id=organization;
   return jsonb_build_object('status','Complete','counts',counts);
 end if;
 raise invalid_parameter_value;
end $$;
revoke all on function public.cns_local_migrate(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cns_local_migrate(uuid,jsonb) to service_role;
commit;
