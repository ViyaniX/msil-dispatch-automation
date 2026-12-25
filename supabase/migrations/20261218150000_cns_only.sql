begin;
-- Retain migration history and operational evidence. Retire client access to unrelated modules.
revoke all on public.productivity_log, public.current_productivity, public.monthly_results,
  public.department_entries, public.sob_snapshots, public.audit_log, public.dispatch_records
  from public,anon,authenticated;
revoke select (id,org_id,cluster,vin,confirmed) on public.dispatch_records from public,anon,authenticated;
revoke execute on function public.record_department_entry(uuid,text,jsonb),
  public.save_monthly_result(uuid,jsonb), public.save_productivity(uuid,jsonb),
  public.workspace_dispatch(uuid,bigint),public.trip_workspace(uuid,jsonb),public.msil_workspace(uuid,jsonb)
  from public,anon,authenticated;

create function public.cns_support(organization uuid,request jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  access_role text:=public.workspace_role(organization);
  op text:=request->>'op';
  plant text:=request->>'origin';
  ref text:=upper(trim(request->>'trip'));
  target uuid;
  previous jsonb;
  result jsonb;
  links jsonb;
begin
  if op in ('team','grant') and access_role='Admin' then
    if op='grant' then
      target:=(request->>'member')::uuid;
      perform 1 from public.memberships where org_id=organization and user_id=target and role='Operations' and active for update;
      if not found or jsonb_typeof(request#>'{rights,create}') is distinct from 'boolean'
        or jsonb_typeof(request#>'{rights,update}') is distinct from 'boolean' then raise insufficient_privilege; end if;
      select jsonb_build_object('create',can_create,'update',can_update) into previous
        from public.msil_grants where org_id=organization and member=target;
      insert into public.msil_grants values(organization,target,(request#>>'{rights,create}')::boolean,(request#>>'{rights,update}')::boolean)
        on conflict(org_id,member) do update set can_create=excluded.can_create,can_update=excluded.can_update;
      insert into public.audit_log(org_id,actor,action,detail) values(organization,auth.uid()::text,'CNS import permissions',
        jsonb_build_object('member',target,'before',previous,'create',request#>'{rights,create}','update',request#>'{rights,update}')::text);
    end if;
    select jsonb_agg(jsonb_build_object('member',m.user_id,'name',coalesce(nullif(u.email,''),u.phone,m.user_id::text),
      'create',coalesce(p.can_create,false),'update',coalesce(p.can_update,false))) into result
      from public.memberships m join auth.users u on m.user_id=u.id
      left join public.msil_grants p on p.org_id=m.org_id and p.member=m.user_id
      where m.org_id=organization and m.active and m.role='Operations';
    return jsonb_build_object('operators',coalesce(result,'[]'));
  end if;
  if op='links' and access_role in ('Admin','Operations','Management','Billing')
    and plant in ('BID','TVPB') and length(ref) between 1 and 90 then
    select jsonb_agg(jsonb_build_object('id',d.id,'cluster',d.cluster,'VIN_Number',d.vin,'Trip No',ref,
      'Load No',d.data->>'Load No','Carrier_No',d.data->>'Carrier_No','Invoice_Date',d.data->>'Invoice_Date',
      'Dispatch_Date',d.data->>'Dispatch_Date','Dealer_Name',d.data->>'Dealer_Name','Destination_City',d.data->>'Destination_City',
      'Exclusive Group',d.data->>'Exclusive Group','Engine No',d.data->>'Engine No','Sales_Model',d.data->>'Sales_Model',
      'Consigner',d.data->>'Consigner','CNS_Number',d.data->>'CNS_Number') order by d.id) into links
      from public.dispatch_records d where d.org_id=organization and d.cluster=plant and upper(trim(d.data->>'Trip No'))=ref;
    with reports as (
      select distinct on (scope_key) id,scope_key,report from public.msil_reports
      where org_id=organization and status='Approved' and report->>'category'='trips'
        and report->>'company'=case when plant='BID' then 'BANGALORE-E' else 'BNGR' end
      order by scope_key,id desc
    )
    select jsonb_agg(jsonb_build_object('id',r.id,'values',e.item->'values','work',w.work)) into result
      from reports r cross join lateral jsonb_array_elements(r.report->'rows') e(item)
      left join public.latest_trip_work w on w.org_id=organization and w.scope_key=r.scope_key and w.trip=e.item->>'key'
      where upper(trim(e.item->>'key'))=ref;
    return jsonb_build_object('records',coalesce(links,'[]'),'matches',coalesce(result,'[]'));
  end if;
  raise insufficient_privilege;
end $$;
revoke all on function public.cns_support(uuid,jsonb) from public,anon;
grant execute on function public.cns_support(uuid,jsonb) to authenticated;
commit;
