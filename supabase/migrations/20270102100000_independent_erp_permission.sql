begin;
-- ERP Query import and reconciliation are controlled by reconcile_erp alone.
-- Retain all locks, stale-rights checks, audit logging and other permission gates.
create or replace function public.cns_save(organization uuid,rights jsonb,expected bigint,entry jsonb,changes jsonb)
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
      if not coalesce(f.reconcile_erp,false) then raise insufficient_privilege; end if;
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
notify pgrst,'reload schema';
commit;
