begin;
-- Dedicated hosted outbox. No access for browser clients, including admins.
create table public.cns_online_mail_settings (
 org_id uuid primary key references public.organizations(id),
 enabled boolean not null default false, recipients text not null default '', cc text not null default '',
 since bigint not null, version bigint not null default 1, manual boolean not null default false,
 status text not null default 'Ready'
);
create table public.cns_online_mail_batches (
 org_id uuid not null references public.organizations(id), id uuid not null,
 created_at timestamptz not null default now(), status text not null check(status in ('Queued','Sent','Review required')),
 receipt uuid not null, payload jsonb, primary key(org_id,id)
);
create unique index cns_online_mail_one_pending on public.cns_online_mail_batches(org_id) where status='Queued';
create table public.cns_online_mail_items (
 org_id uuid not null, item jsonb not null, batch uuid not null,
 primary key(org_id,item), foreign key(org_id,batch) references public.cns_online_mail_batches(org_id,id)
);
alter table public.cns_online_mail_settings enable row level security;
alter table public.cns_online_mail_batches enable row level security;
alter table public.cns_online_mail_items enable row level security;
revoke all on public.cns_online_mail_settings,public.cns_online_mail_batches,public.cns_online_mail_items from public,anon,authenticated;

-- A current matched job is eligible only after its first blank-to-issued change
-- following setup; once reserved its exact trip/customer/CNS is never replayed.
create function public.cns_online_mail_eligible(organization uuid, baseline bigint)
returns setof jsonb language sql stable security definer set search_path='' as $$
 select r.payload from public.cns_requirements r
 where r.org_id=organization and r.version>baseline and r.cns is not null
 and r.payload->>'active'='true' and r.payload->>'erp'='Matched'
 and coalesce(r.payload->>'created','')<>''
 and (r.payload->>'origin'='TVPB' or r.payload->>'code' in ('1068','1070','1069'))
 and exists (select 1 from public.cns_changes c where c.org_id=r.org_id and c.entity='job' and c.item=r.item
   and c.version>baseline and coalesce(c.before_value->>'cns','')='' and coalesce(c.after_value->>'cns','')<>'')
 and not exists(select 1 from public.cns_online_mail_items i where i.org_id=r.org_id
   and i.item=jsonb_build_array(r.payload->>'trip',r.payload->>'code',r.payload->>'cns'))
 order by r.trip,r.customer;
$$;
revoke all on function public.cns_online_mail_eligible(uuid,bigint) from public,anon,authenticated;

create function public.cns_online_mail(organization uuid, command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.cns_online_mail_settings; b public.cns_online_mail_batches;
 op text:=command->>'op'; actor uuid; rev bigint; items jsonb; all_jobs jsonb; batch uuid;
 current_ist timestamp:=statement_timestamp() at time zone 'Asia/Kolkata';
begin
 -- Serialize with authoritative workspace saves and other mail requests.
 perform pg_advisory_xact_lock(hashtextextended(organization::text,9));
 select * into c from public.cns_online_mail_settings where org_id=organization;
 select * into b from public.cns_online_mail_batches where org_id=organization and status='Queued';
 select coalesce(max(version),0) into rev from public.cns_batches where org_id=organization;
 if op in ('read','save','manual') then
   actor:=(command->>'actor')::uuid;
   if not exists(select 1 from public.memberships m where m.org_id=organization and m.user_id=actor and m.active and m.role='Admin') then raise insufficient_privilege; end if;
   if op='save' then
     if coalesce(c.version,0)<>(command->>'version')::bigint then raise serialization_failure; end if;
     if b.id is not null then raise exception 'Pending batch must be resolved before changing settings'; end if;
     if length(command->>'to')>1000 or length(command->>'cc')>1000 or (command->>'enabled'='true' and coalesce(command->>'to','')='') then raise invalid_parameter_value; end if;
     insert into public.cns_online_mail_settings(org_id,enabled,recipients,cc,since,version,manual,status)
     values(organization,(command->>'enabled')::boolean,command->>'to',command->>'cc',rev,1,false,'Settings saved')
     on conflict(org_id) do update set enabled=excluded.enabled,recipients=excluded.recipients,cc=excluded.cc,version=public.cns_online_mail_settings.version+1,manual=false,status='Settings saved'
     returning * into c;
   elsif op='manual' then
     if c.version is null or c.version<>(command->>'version')::bigint or c.recipients='' then raise invalid_parameter_value; end if;
     if b.id is null then
       update public.cns_online_mail_settings set manual=true,status='Manual request queued; waiting for cloud poll' where org_id=organization returning * into c;
     end if;
   end if;
   return jsonb_build_object('enabled',coalesce(c.enabled,false),'to',coalesce(c.recipients,''),'cc',coalesce(c.cc,''),'version',coalesce(c.version,0),'status',coalesce(c.status,'Save recipients to begin tracking new CNS.'),'pending',b.id is not null);
 elsif op='snapshot' then
   if b.id is not null then return jsonb_build_object('payload',b.payload); end if;
   if c.version is null or c.recipients='' or not(c.manual or (c.enabled and current_ist::time>=time '17:30' and current_ist::time<time '18:00')) then return '{}'::jsonb; end if;
   select coalesce(jsonb_agg(j),'[]') into items from public.cns_online_mail_eligible(organization,c.since) j;
   if jsonb_array_length(items)=0 then
     update public.cns_online_mail_settings set manual=false,status='No new eligible CNS' where org_id=organization;
     return '{}'::jsonb;
   end if;
   select coalesce(jsonb_agg(r.payload order by r.trip,r.customer),'[]') into all_jobs from public.cns_requirements r
   where r.org_id=organization and r.cns is not null and r.payload->>'active'='true' and r.payload->>'erp'='Matched'
   and coalesce(r.payload->>'created','')<>'' and (r.payload->>'origin'='TVPB' or r.payload->>'code' in ('1068','1070','1069'));
   return jsonb_build_object('version',c.version,'revision',rev,'manual',c.manual,'to',c.recipients,'cc',c.cc,'today',current_ist::date,'jobs',items,'all',all_jobs);
 elsif op='reserve' then
   if b.id is not null then return jsonb_build_object('payload',b.payload); end if;
   if c.version is null or c.version<>(command->>'version')::bigint or rev<>(command->>'revision')::bigint or c.recipients='' or not(c.manual or (c.enabled and current_ist::time>=time '17:30' and current_ist::time<time '18:00')) then raise serialization_failure; end if;
   -- Check exact server-derived item keys, not a caller-supplied eligibility list.
   select coalesce(jsonb_agg(jsonb_build_array(j->>'trip',j->>'code',j->>'cns')),'[]') into items from public.cns_online_mail_eligible(organization,c.since) j;
   if jsonb_array_length(items)=0 or items<>command->'keys' then raise serialization_failure; end if;
   batch:=(command->>'batch')::uuid;
   if command->'payload'->>'batchId'<>batch::text or octet_length((command->'payload')::text)>45000000 then raise invalid_parameter_value; end if;
   insert into public.cns_online_mail_batches(org_id,id,status,receipt,payload) values(organization,batch,'Queued',(command->>'receipt')::uuid,command->'payload');
   insert into public.cns_online_mail_items(org_id,item,batch) select organization,value,batch from jsonb_array_elements(items);
   update public.cns_online_mail_settings set manual=false,status='Queued to cloud; delivery not yet confirmed' where org_id=organization;
   return jsonb_build_object('payload',command->'payload');
 elsif op='receipt' then
   -- Only the trusted flow may record its exact receipt. Keep item keys permanently,
   -- including failed/uncertain deliveries; never silently retry a failed send.
   if command->>'status' not in ('Sent','Review required') then raise invalid_parameter_value; end if;
   if exists(select 1 from public.cns_online_mail_batches x where x.org_id=organization and x.id=(command->>'batch')::uuid and x.receipt=(command->>'receipt')::uuid and x.status=command->>'status') then
     return jsonb_build_object('acknowledged',true);
   end if;
   if b.id is null or b.id<>(command->>'batch')::uuid or b.receipt<>(command->>'receipt')::uuid then raise invalid_parameter_value; end if;
   update public.cns_online_mail_batches set status=command->>'status',payload=null where org_id=organization and id=b.id;
   update public.cns_online_mail_settings set status=(command->>'status')||' · '||b.id::text where org_id=organization;
   return jsonb_build_object('acknowledged',true);
 end if;
 raise invalid_parameter_value;
end $$;
revoke all on function public.cns_online_mail(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cns_online_mail(uuid,jsonb) to service_role;
commit;
