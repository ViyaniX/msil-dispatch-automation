begin;
-- Add restricted per-user feature flags. Preserve existing active Operations
-- users' legacy editing/export rights; new or demoted users start read-only.
create table public.user_feature_access(
  org_id uuid not null, member uuid not null,
  edit_cns boolean not null default false,
  reconcile_erp boolean not null default false,
  export_reports boolean not null default false,
  primary key(org_id,member),
  foreign key(org_id,member) references public.memberships(org_id,user_id) on delete cascade
);
alter table public.user_feature_access enable row level security;
revoke all on public.user_feature_access from public,anon,authenticated;
insert into public.user_feature_access(org_id,member,edit_cns,reconcile_erp,export_reports)
  select org_id,user_id,active,active,active from public.memberships where role='Operations';
create function public.reset_user_features() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.role='Operations' and (tg_op='INSERT' or not new.active or old.role is distinct from new.role) then
    delete from public.msil_grants where org_id=new.org_id and member=new.user_id;
    insert into public.user_feature_access(org_id,member) values(new.org_id,new.user_id)
      on conflict(org_id,member) do update set edit_cns=false,reconcile_erp=false,export_reports=false;
  end if;
  return new;
end $$;
revoke all on function public.reset_user_features() from public,anon,authenticated;
create trigger reset_member_features after insert or update of role,active on public.memberships
  for each row execute function public.reset_user_features();

-- Only authenticated Admins of this organization may read or assign controls.
-- Existing import permissions remain in the established msil_grants table.
create function public.team_feature_access(organization uuid,request jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target uuid; flags jsonb:=request->'rights'; before_flags jsonb; result jsonb; op text:=request->>'op';
begin
  if public.workspace_role(organization) is distinct from 'Admin' or op is null or op not in ('featureTeam','featureGrant')
    then raise insufficient_privilege; end if;
  if op='featureGrant' then
    perform 1 from public.memberships where org_id=organization and user_id=auth.uid() and active and role='Admin' for share;
    if not found then raise insufficient_privilege; end if;
    target:=(request->>'member')::uuid;
    if target=auth.uid() or jsonb_typeof(flags) is distinct from 'object' then raise insufficient_privilege; end if;
    if (select count(*) from jsonb_object_keys(flags))<>5 or exists(
      select 1 from unnest(array['create','update','editCns','reconcileErp','exportReports']) as k(key)
      where jsonb_typeof(flags->k.key) is distinct from 'boolean') then raise insufficient_privilege; end if;
    perform 1 from public.memberships where org_id=organization and user_id=target and active and role='Operations' for update;
    if not found then raise insufficient_privilege; end if;
    select jsonb_build_object('create',coalesce(g.can_create,false),'update',coalesce(g.can_update,false),
      'editCns',coalesce(f.edit_cns,false),'reconcileErp',coalesce(f.reconcile_erp,false),'exportReports',coalesce(f.export_reports,false))
      into before_flags from public.memberships m
      left join public.msil_grants g on g.org_id=m.org_id and g.member=m.user_id
      left join public.user_feature_access f on f.org_id=m.org_id and f.member=m.user_id
      where m.org_id=organization and m.user_id=target;
    insert into public.msil_grants(org_id,member,can_create,can_update) values(organization,target,(flags->>'create')::boolean,(flags->>'update')::boolean)
      on conflict(org_id,member) do update set can_create=excluded.can_create,can_update=excluded.can_update;
    insert into public.user_feature_access values(organization,target,(flags->>'editCns')::boolean,(flags->>'reconcileErp')::boolean,(flags->>'exportReports')::boolean)
      on conflict(org_id,member) do update set edit_cns=excluded.edit_cns,reconcile_erp=excluded.reconcile_erp,export_reports=excluded.export_reports;
    insert into public.audit_log(org_id,actor,action,detail) values(organization,auth.uid()::text,'User feature access',
      jsonb_build_object('member',target,'before',before_flags,'after',flags)::text);
  end if;
  select jsonb_agg(jsonb_build_object('member',m.user_id,'name',u.email,
    'create',coalesce(g.can_create,false),'update',coalesce(g.can_update,false),
    'editCns',coalesce(f.edit_cns,false),'reconcileErp',coalesce(f.reconcile_erp,false),'exportReports',coalesce(f.export_reports,false)) order by u.email)
    into result from public.memberships m join auth.users u on u.id=m.user_id
    left join public.msil_grants g on g.org_id=m.org_id and g.member=m.user_id
    left join public.user_feature_access f on f.org_id=m.org_id and f.member=m.user_id
    where m.org_id=organization and m.active and m.role='Operations';
  return jsonb_build_object('operators',coalesce(result,'[]'::jsonb));
end $$;
revoke all on function public.team_feature_access(uuid,jsonb) from public,anon;
grant execute on function public.team_feature_access(uuid,jsonb) to authenticated;

create or replace function public.cns_rights(organization uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r text:=public.workspace_role(organization); who uuid:=auth.uid(); g public.msil_grants; f public.user_feature_access;
begin
  if r is null or r not in ('Admin','Operations','Billing','Accounting','Management') then raise insufficient_privilege; end if;
  select * into g from public.msil_grants where org_id=organization and member=who;
  select * into f from public.user_feature_access where org_id=organization and member=who;
  return jsonb_build_object('role',r,'actor',who,'create',coalesce(g.can_create,false),'update',coalesce(g.can_update,false),
    'features',jsonb_build_object('editCns',r<>'Operations' or coalesce(f.edit_cns,false),
      'reconcileErp',r<>'Operations' or coalesce(f.reconcile_erp,false),'exportReports',r<>'Operations' or coalesce(f.export_reports,false)));
end $$;

-- Guard the existing privileged save transaction without replacing its business
-- logic or assuming its deployed definition is identical to the repository.
-- Lock membership before checking flags; a concurrent revocation must either
-- precede this check or wait until the already-authorized transaction finishes.
alter function public.cns_save(uuid,jsonb,bigint,jsonb,jsonb) rename to cns_save_before_user_features;
revoke all on function public.cns_save_before_user_features(uuid,jsonb,bigint,jsonb,jsonb) from public,anon,authenticated,service_role;
create function public.cns_save(organization uuid,rights jsonb,expected bigint,entry jsonb,changes jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=(rights->>'actor')::uuid; role_name text; f public.user_feature_access; g public.msil_grants;
  current_flags jsonb; source_name text:=entry->>'source';
begin
  perform pg_advisory_xact_lock(hashtextextended(organization::text,9));
  select role into role_name from public.memberships where org_id=organization and user_id=who and active for share;
  if not found or role_name is distinct from rights->>'role' then raise insufficient_privilege; end if;
  if role_name='Operations' then
    select * into f from public.user_feature_access where org_id=organization and member=who for share;
    select * into g from public.msil_grants where org_id=organization and member=who for share;
    current_flags:=jsonb_build_object('editCns',coalesce(f.edit_cns,false),'reconcileErp',coalesce(f.reconcile_erp,false),'exportReports',coalesce(f.export_reports,false));
    if rights->'features' is distinct from current_flags then raise insufficient_privilege; end if;
    -- The trusted service generates the audit source, not the browser.
    if source_name in ('Individual','CNS review Pending') then
      if not coalesce(f.edit_cns,false) then raise insufficient_privilege; end if;
    elsif source_name in ('IMP-06','verify') then
      if not (coalesce(f.reconcile_erp,false) and coalesce(g.can_update,false)) then raise insufficient_privilege; end if;
    elsif source_name='export' then
      if not coalesce(f.export_reports,false) then raise insufficient_privilege; end if;
    elsif source_name in ('IMP-01','IMP-02','IMP-03','IMP-04','IMP-05') then
      if not (coalesce(g.can_create,false) or coalesce(g.can_update,false)) then raise insufficient_privilege; end if;
    elsif source_name in ('Dispatch field completion','Secondary dispatch dates','Secondary reprocessing','Freight reprocessing','Primary direct dealers') then
      if not coalesce(g.can_update,false) then raise insufficient_privilege; end if;
    else raise insufficient_privilege;
    end if;
  end if;
  perform public.cns_save_before_user_features(organization,rights,expected,entry,changes);
end $$;
revoke all on function public.cns_save(uuid,jsonb,bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.cns_save(uuid,jsonb,bigint,jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
