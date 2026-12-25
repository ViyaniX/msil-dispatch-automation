begin;
create table public.monthly_results (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id),
  location text not null check (location in ('Haryana','Gujarat','Bangalore','TVP Bangalore','TVP Nagpur','TVP Siliguri','TVP Kharkhoda','All India')),
  month text not null check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  revision integer not null check (revision > 0),
  target numeric check (target between 0 and 999999999 and target=round(target,3) and (location!='All India' or target=trunc(target))),
  actual integer check (actual between 0 and 999999999),
  source text not null check (length(trim(source)) between 1 and 160),
  created_by uuid not null references auth.users(id),
  recorded timestamptz not null default now(),
  check (target is not null or actual is not null or revision>1),
  unique (org_id,location,month,revision)
);
alter table public.monthly_results enable row level security;
revoke all on public.monthly_results from public,anon,authenticated;
grant select on public.monthly_results to authenticated;
create policy monthly_results_read on public.monthly_results for select to authenticated using (
  public.workspace_role(org_id) in ('Admin','Management')
  or (location='All India' and public.workspace_role(org_id)='Driver Training')
  or (location!='All India' and public.workspace_role(org_id) in ('Operations','Billing'))
);

create function public.save_monthly_result(organization uuid, entry jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  member_role text := public.workspace_role(organization);
  site text := entry->>'location';
  period_key text := entry->>'month';
  version_no integer := (entry->>'revision')::integer;
begin
  if member_role is null or site is null or not (
    member_role='Admin' or (member_role='Operations' and site!='All India')
    or (member_role='Driver Training' and site='All India')
  ) then raise insufficient_privilege; end if;
  if version_no is distinct from (select coalesce(max(r.revision),0) from public.monthly_results r
    where r.org_id=organization and r.location=site and r.month=period_key) then
    raise exception 'Review the latest scorecard revision' using errcode='40001';
  end if;
  insert into public.monthly_results(org_id,location,month,revision,target,actual,source,created_by)
    values(organization,site,period_key,version_no+1,(entry->>'target')::numeric,(entry->>'actual')::integer,trim(entry->>'source'),auth.uid());
  insert into public.audit_log(org_id,actor,action,detail)
    values(organization,auth.uid()::text,'Scorecard revision '||(version_no+1),site||' '||period_key);
end;
$$;
revoke execute on function public.save_monthly_result(uuid,jsonb) from public,anon;
grant execute on function public.save_monthly_result(uuid,jsonb) to authenticated;
commit;
