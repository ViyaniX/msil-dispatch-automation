begin;
create table public.cns_batches(
 org_id uuid not null references public.organizations(id), version bigint not null,
 actor uuid not null references auth.users(id), at timestamptz not null default now(), log jsonb not null,
 primary key(org_id,version));
create table public.cns_changes(
 org_id uuid not null, version bigint not null, entity text not null, item text not null,
 before_value jsonb, after_value jsonb not null,
 primary key(org_id,version,entity,item),foreign key(org_id,version) references public.cns_batches);
create index cns_audit_item on public.cns_changes(org_id,entity,item,version desc);
create table public.cns_evidence(
 org_id uuid not null, item text not null, version bigint not null, source text not null, trip text not null,
 payload jsonb not null, primary key(org_id,item),foreign key(org_id,version) references public.cns_batches);
create index cns_source_trip on public.cns_evidence(org_id,trip,source);
create table public.cns_requirements(
 org_id uuid not null, trip text not null, customer text not null, version bigint not null,
 item text not null, cns text, freight numeric(16,2), eligible timestamptz, deadline timestamptz,
 payload jsonb not null, primary key(org_id,trip,customer),
 unique(org_id,cns), foreign key(org_id,version) references public.cns_batches,
 check(deadline is not distinct from eligible+interval '24 hours'));
create index cns_deadline on public.cns_requirements(org_id,deadline) where cns is null;
alter table public.cns_batches enable row level security;
alter table public.cns_changes enable row level security;
alter table public.cns_evidence enable row level security;
alter table public.cns_requirements enable row level security;
revoke all on public.cns_batches,public.cns_changes,public.cns_evidence,public.cns_requirements from public,anon,authenticated;
-- This is the only client-callable function. Role is derived from the authenticated OTP session.
create function public.cns_rights(organization uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r text:=public.workspace_role(organization); who uuid:=auth.uid(); g public.msil_grants;
begin
 if r is null or r not in ('Admin','Operations','Billing','Accounting','Management') then raise insufficient_privilege; end if;
 select * into g from public.msil_grants where org_id=organization and member=who;
 return jsonb_build_object('role',r,'actor',who,'create',coalesce(g.can_create,false),'update',coalesce(g.can_update,false));
end $$;
revoke all on function public.cns_rights(uuid) from public,anon;
grant execute on function public.cns_rights(uuid) to authenticated;

create function public.cns_load(organization uuid, history_key text default null) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if history_key is not null then
  return jsonb_build_object('events',coalesce((select jsonb_agg(jsonb_build_object('before',before_value,'after',after_value,'log',log) order by version desc)
   from public.cns_changes join public.cns_batches using(org_id,version) where org_id=organization and entity='job' and item=history_key),'[]'));
 end if;
 return jsonb_build_object(
  'version',coalesce((select max(version) from public.cns_batches where org_id=organization),0),
  'logs',coalesce((select jsonb_agg(b.log order by version desc) from (select version,log from public.cns_batches where org_id=organization order by version desc limit 200)b),'[]'),
  'settings',(select after_value from public.cns_changes where org_id=organization and entity='settings' order by version desc limit 1),
  'rows',coalesce((select jsonb_object_agg(item,payload) from public.cns_evidence where org_id=organization),'{}'),
  'jobs',coalesce((select jsonb_object_agg(item,payload) from public.cns_requirements where org_id=organization),'{}'),
  'links',coalesce((select jsonb_agg(link) from (
     select jsonb_build_object('cluster',cluster,'VIN_Number',vin,'Trip No',data->>'Trip No','Dispatch_Date',data->>'Dispatch_Date','CNS_Number',data->>'CNS_Number') link
       from public.dispatch_records where org_id=organization
     union all
     select jsonb_build_object('cluster',case when scope_key like '%BANGALORE-E%' then 'BID' else 'TVPB' end,'Trip No',trip,'CNS_Number',n)
       from public.latest_trip_work cross join lateral (values (work->>'cns'),(work->>'extra')) t(n)
       where org_id=organization and coalesce(n,'')<>''
   ) d),'[]'));
end $$;
create function public.cns_save(organization uuid,rights jsonb,expected bigint,entry jsonb,changes jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=(rights->>'actor')::uuid; rev bigint:=expected+1; g public.msil_grants; c jsonb; v jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(organization::text,9));
 perform 1 from public.memberships where org_id=organization and user_id=who and active and role=rights->>'role' for share;
 if not found then raise insufficient_privilege; end if;
 select * into g from public.msil_grants where org_id=organization and member=who for share;
 if coalesce(g.can_create,false) is distinct from (rights->>'create')::boolean or coalesce(g.can_update,false) is distinct from (rights->>'update')::boolean then raise insufficient_privilege; end if;
 if coalesce((select max(version) from public.cns_batches where org_id=organization),0)<>expected then raise serialization_failure; end if;
 insert into public.cns_batches(org_id,version,actor,log) values(organization,rev,who,entry);
 for c in select value from jsonb_array_elements(changes) loop
  v:=c->'after';
  insert into public.cns_changes values(organization,rev,c->>'entity',c->>'key',c->'before',v);
  if c->>'entity'='job' then
   insert into public.cns_requirements values(organization,v->>'trip',v->>'code',rev,c->>'key',nullif(v->>'cns',''),
    (v->>'amount')::numeric/100,nullif(v->>'eligible','')::timestamptz,nullif(v->>'deadline','')::timestamptz,v)
   on conflict(org_id,trip,customer) do update set version=rev,cns=excluded.cns,freight=excluded.freight,
     eligible=excluded.eligible,deadline=excluded.deadline,payload=excluded.payload;
  elsif c->>'entity'='source' then
   insert into public.cns_evidence values(organization,c->>'key',rev,v->>'source',v->'fields'->>'trip',v)
   on conflict(org_id,item) do update set version=rev,payload=excluded.payload;
  end if;
 end loop;
end $$;
revoke all on function public.cns_load(uuid,text),public.cns_save(uuid,jsonb,bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.cns_load(uuid,text),public.cns_save(uuid,jsonb,bigint,jsonb,jsonb) to service_role;
commit;
