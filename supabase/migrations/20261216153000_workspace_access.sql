-- Existing rows have no verified owner. Leave them invisible until an operator
-- has assigned each row to its organization. Never infer ownership from a VIN.
begin;
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  role text not null check (role in ('Admin','Operations','Billing','Management','Accounting','Driver Training')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;

alter table public.dispatch_records add column org_id uuid references public.organizations(id);
alter table public.sob_snapshots add column org_id uuid references public.organizations(id);
alter table public.audit_log add column org_id uuid references public.organizations(id);
alter table public.dispatch_records drop constraint dispatch_records_cluster_vin_key;
alter table public.sob_snapshots drop constraint sob_snapshots_snapshot_day_cluster_grp_key;
create unique index dispatch_org_vin on public.dispatch_records(org_id,cluster,upper(trim(vin))) where org_id is not null;
create unique index sob_org_group on public.sob_snapshots(org_id,snapshot_day,cluster,grp) where org_id is not null;
create index audit_org_time on public.audit_log(org_id,created_at desc);

drop policy "Authenticated users can read dispatch records" on public.dispatch_records;
drop policy "Authenticated users can insert dispatch records" on public.dispatch_records;
drop policy "Authenticated users can update dispatch records" on public.dispatch_records;
drop policy "Authenticated users can read SOB snapshots" on public.sob_snapshots;
drop policy "Authenticated users can write SOB snapshots" on public.sob_snapshots;
drop policy "Authenticated users can read audit log" on public.audit_log;
drop policy "Authenticated users can insert audit log" on public.audit_log;

create table public.department_entries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id),
  department text not null check (department in ('accounting','training')),
  day date not null,
  reference text not null check (length(trim(reference)) between 1 and 80),
  detail text not null check (length(trim(detail)) between 1 and 160),
  kind text not null,
  paise bigint,
  renewal date,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  check (
    (department='accounting' and kind in ('Receipt','Payment') and paise is not null
      and paise between 1 and 999999999999 and renewal is null)
    or (department='training' and kind='Training' and paise is null and (renewal is null or renewal > day))
  )
);
create unique index accounting_reference on public.department_entries(org_id,lower(trim(reference))) where department='accounting';
create index entry_day on public.department_entries(org_id,department,day desc);
alter table public.department_entries enable row level security;

revoke all on public.organizations,public.memberships,public.dispatch_records,public.sob_snapshots,
  public.audit_log,public.department_entries from public,anon,authenticated;
grant select on public.organizations,public.memberships,public.sob_snapshots,public.audit_log,public.department_entries to authenticated;
-- The legacy dispatch JSON can contain private master data. Expose only reviewed fields.
grant select (id,org_id,cluster,vin,confirmed) on public.dispatch_records to authenticated;
create policy own_membership on public.memberships for select to authenticated
  using (user_id=(select auth.uid()) and active);

create function public.workspace_role(organization uuid)
returns text language sql stable security invoker set search_path='' as $$
  select m.role from public.memberships m where m.org_id=organization and m.user_id=auth.uid() and m.active
$$;
revoke execute on function public.workspace_role(uuid) from public,anon;
grant execute on function public.workspace_role(uuid) to authenticated;

create policy own_organization on public.organizations for select to authenticated
  using (public.workspace_role(id) is not null);
create policy dispatch_members on public.dispatch_records for select to authenticated
  using (public.workspace_role(org_id) in ('Admin','Operations','Billing','Management'));
create policy sob_members on public.sob_snapshots for select to authenticated
  using (public.workspace_role(org_id) in ('Admin','Operations','Billing','Management'));
create policy audit_members on public.audit_log for select to authenticated
  using (public.workspace_role(org_id) in ('Admin','Operations','Billing','Management'));
create policy department_members on public.department_entries for select to authenticated using (
  public.workspace_role(org_id) in ('Admin','Management')
  or (department='accounting' and public.workspace_role(org_id)='Accounting')
  or (department='training' and public.workspace_role(org_id)='Driver Training')
);

create function public.workspace_dispatch(organization uuid, after_id bigint default 0)
returns table(id bigint, cluster text, vin text, confirmed boolean, fields jsonb)
language sql stable security definer set search_path='' as $$
  select d.id,d.cluster,d.vin,d.confirmed,jsonb_build_object(
    'Invoice_Date',d.data->>'Invoice_Date','Dispatch_Date',d.data->>'Dispatch_Date',
    'Carrier_No',d.data->>'Carrier_No','Dealer_Name',d.data->>'Dealer_Name',
    'Trip No',d.data->>'Trip No','Load No',d.data->>'Load No',
    'Destination_City',d.data->>'Destination_City','Exclusive Group',d.data->>'Exclusive Group',
    'CNS_Number',d.data->>'CNS_Number','CNS_Date',d.data->>'CNS_Date','Remarks',d.data->>'Remarks')
  from public.dispatch_records d where d.org_id=organization and d.id>after_id
    and public.workspace_role(organization) in ('Admin','Operations','Billing','Management')
  order by d.id limit 500
$$;
revoke execute on function public.workspace_dispatch(uuid,bigint) from public,anon;
grant execute on function public.workspace_dispatch(uuid,bigint) to authenticated;

create function public.record_department_entry(organization uuid, section text, entry jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare member_role text := public.workspace_role(organization); saved_id uuid;
begin
  if member_role is null or section is null or not (
    (section='accounting' and member_role in ('Admin','Accounting')) or
    (section='training' and member_role in ('Admin','Driver Training'))
  ) then raise insufficient_privilege; end if;
  if (entry->>'day')::date > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Future dates are not allowed';
  end if;
  insert into public.department_entries(org_id,department,day,reference,detail,kind,paise,renewal,created_by)
    values(organization,section,(entry->>'day')::date,trim(entry->>'reference'),trim(entry->>'detail'),
      entry->>'kind',(entry->>'paise')::bigint,(entry->>'renewal')::date,auth.uid())
    returning id into saved_id;
  insert into public.audit_log(org_id,actor,action,detail)
    values(organization,auth.uid()::text,'Added ' || section || ' entry',saved_id::text);
  return saved_id;
end;
$$;
revoke execute on function public.record_department_entry(uuid,text,jsonb) from public,anon;
grant execute on function public.record_department_entry(uuid,text,jsonb) to authenticated;
commit;
