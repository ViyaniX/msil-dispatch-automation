begin;
-- Use the existing organization lock, membership check, revision and immutable
-- before/after journal. A failure in this projection aborts the entire CNS save.
create table public.dispatch_work (
 id uuid primary key, org_id uuid not null references public.organizations(id),
 kind text not null check(kind in ('batch','review','sob')),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), version bigint not null,
 payload jsonb not null, foreign key(org_id,version) references public.cns_batches(org_id,version)
);
alter table public.dispatch_work enable row level security;
revoke all on public.dispatch_work from public,anon,authenticated;
create unique index dispatch_import_hash on public.dispatch_work(org_id,(payload->>'hash'))
 where kind='batch' and payload->>'rolledBack' is null;
create index dispatch_open_review on public.dispatch_work(org_id,kind,(payload->>'status'));
create index dispatch_period on public.dispatch_work(org_id,(payload->>'period'));
create unique index dispatch_current_vin on public.cns_evidence(org_id,source,upper(trim(payload#>>'{fields,vin}')))
 where source in ('IMP-01','IMP-02') and payload ? 'meta' and coalesce(payload#>>'{meta,hold}','false')='false'
 and coalesce(payload#>>'{meta,removed}','false')='false' and nullif(payload#>>'{fields,vin}','') is not null;
create index dispatch_month_source on public.cns_evidence(org_id,source,(payload#>>'{meta,period}'),(payload#>>'{fields,dispatch}'),(payload#>>'{fields,invoice}'));
create index dispatch_confirmed on public.cns_evidence(org_id,(payload#>>'{meta,confirmed}'));
create function public.dispatch_project() returns trigger language plpgsql set search_path='' as $$
declare actor_id uuid;
begin
 if new.entity='dispatch' then
   select actor into strict actor_id from public.cns_batches where org_id=new.org_id and version=new.version;
   insert into public.dispatch_work(id,org_id,kind,created_by,version,payload)
   values(new.item::uuid,new.org_id,new.after_value->>'kind',actor_id,new.version,new.after_value)
   on conflict(id) do update set payload=excluded.payload,version=excluded.version,updated_at=now()
     where dispatch_work.org_id=excluded.org_id and dispatch_work.kind=excluded.kind;
   if not found then raise insufficient_privilege; end if;
 end if;
 return new;
end $$;
revoke all on function public.dispatch_project() from public,anon,authenticated;
create trigger dispatch_projection after insert on public.cns_changes for each row execute function public.dispatch_project();
alter function public.cns_load(uuid,text) rename to cns_base_load;
revoke all on function public.cns_base_load(uuid,text) from public,anon,authenticated,service_role;
create function public.cns_load(organization uuid,history_key text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if history_key is not null then
   return jsonb_build_object('events',coalesce((select jsonb_agg(jsonb_build_object('before',before_value,'after',after_value,'log',log) order by version desc)
    from public.cns_changes join public.cns_batches using(org_id,version)
    where org_id=organization and item=history_key and entity in ('job','source','dispatch')),'[]'));
 end if;
 return public.cns_base_load(organization,null) || jsonb_build_object('work',coalesce(
  (select jsonb_object_agg(id::text,payload) from public.dispatch_work where org_id=organization),'{}'));
end $$;
revoke all on function public.cns_load(uuid,text) from public,anon,authenticated;
grant execute on function public.cns_load(uuid,text) to service_role;
commit;
