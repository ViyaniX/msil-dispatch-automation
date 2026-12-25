begin;
create table public.productivity_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id),
  item text not null,
  revision integer not null check(revision>0),
  payload jsonb not null,
  created_by uuid not null references auth.users(id),
  recorded timestamptz not null default now(),
  unique(org_id,item,revision)
);
alter table public.productivity_log enable row level security;
revoke all on public.productivity_log from public,anon,authenticated;
create policy productivity_read on public.productivity_log for select to authenticated using (
  public.workspace_role(org_id) in ('Admin','Operations','Billing','Management')
);
create view public.current_productivity with (security_invoker=true) as
  select distinct on (org_id,item) org_id,item,payload from public.productivity_log
  order by org_id,item,revision desc;
revoke all on public.current_productivity from public,anon,authenticated;
grant select on public.productivity_log,public.current_productivity to authenticated;

create function public.save_productivity(organization uuid,entry jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  kind text:=entry->>'kind';
  truck text:=entry->>'truck';
  day_key text:=entry->>'day';
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  identifier text;
  version_no integer:=(entry->>'revision')::integer;
  field text;
  allowed text[]:=array['kind','truck','day','revision'];
  code_pattern text:='^[A-Z0-9][A-Z0-9. _/-]{0,39}$';
begin
  if coalesce(public.workspace_role(organization),'') not in ('Admin','Operations') then raise insufficient_privilege; end if;
  if not coalesce(jsonb_typeof(entry)='object' and jsonb_typeof(entry->'truck')='string'
    and truck=trim(truck) and truck ~ code_pattern and day_key ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'
    and day_key::date<=today and jsonb_typeof(entry->'revision')='number',false) then
    raise exception 'Invalid record';
  end if;
  if kind='fleet' then
    allowed:=allowed||array['status','capacity','note'];
    if not coalesce(entry->>'status' in ('Available','On trip','Idle','Downtime')
      and jsonb_typeof(entry->'note')='string' and length(entry->>'note')<=200,false)
      then raise exception 'Invalid fleet status'; end if;
    identifier:='fleet:'||truck;
  elsif kind='loss' then
    allowed:=allowed||array['cause','action','owner','state','hours'];
    foreach field in array array['cause','action','owner'] loop
      if not coalesce(jsonb_typeof(entry->field)='string' and length(trim(entry->>field)) between 1 and 200,false)
        then raise exception 'Invalid action'; end if;
    end loop;
    if not coalesce(entry->>'state' in ('Open','In progress','Resolved')
      and jsonb_typeof(entry->'hours')='number' and (entry->>'hours')::numeric>0 and (entry->>'hours')::numeric<=24,false)
      then raise exception 'Invalid loss'; end if;
    identifier:='loss:'||day_key||':'||truck;
  elsif kind='trip' then
    allowed:=allowed||array['cluster','reference','cars','capacity','cycle','detention','transit','emptyKm','delivery','due','closed'];
    if not coalesce(entry->>'cluster' in ('BID','TVPB') and jsonb_typeof(entry->'reference')='string'
      and entry->>'reference' ~ code_pattern and trim(entry->>'reference')=entry->>'reference'
      and jsonb_typeof(entry->'cars')='number' and entry->>'cars' ~ '^[0-9]{1,3}$',false)
      then raise exception 'Invalid trip'; end if;
    foreach field in array array['cycle','detention','transit','emptyKm'] loop
      if entry->>field is not null and (jsonb_typeof(entry->field)<>'number' or (entry->>field)::numeric not between 0 and 999999)
        then raise exception 'Invalid measure'; end if;
    end loop;
    foreach field in array array['delivery','due','closed'] loop
      if entry->>field is not null and (entry->>field !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or (entry->>field)::date<day_key::date or (field<>'due' and (entry->>field)::date>today))
        then raise exception 'Invalid date'; end if;
    end loop;
    if (entry->>'closed' is not null and (entry->>'delivery' is null or entry->>'closed'<entry->>'delivery'))
      or (entry->>'cars')::int>(entry->>'capacity')::int
      or (entry->>'cycle')::numeric<greatest((entry->>'transit')::numeric,(entry->>'detention')::numeric)
      then raise exception 'Inconsistent trip'; end if;
    identifier:='trip:'||day_key||':'||(entry->>'cluster')||':'||truck||':'||(entry->>'reference');
  else raise exception 'Unknown entry'; end if;
  if not (entry ?& allowed) or entry-allowed<>'{}'::jsonb or
    (entry->>'capacity' is not null and (jsonb_typeof(entry->'capacity')<>'number' or entry->>'capacity' !~ '^[1-9][0-9]{0,2}$'))
    then raise exception 'Invalid fields'; end if;
  if version_no is distinct from (select coalesce(max(revision),0) from public.productivity_log
    where org_id=organization and item=identifier) then
    raise exception 'Refresh entry' using errcode='40001';
  end if;
  insert into public.productivity_log(org_id,item,revision,payload,created_by)
    values(organization,identifier,version_no+1,jsonb_set(entry,'{revision}',to_jsonb(version_no+1)),auth.uid());
  insert into public.audit_log(org_id,actor,action,detail)
    values(organization,auth.uid()::text,'Saved '||kind,identifier);
end $$;
revoke execute on function public.save_productivity(uuid,jsonb) from public,anon;
grant execute on function public.save_productivity(uuid,jsonb) to authenticated;
commit;
