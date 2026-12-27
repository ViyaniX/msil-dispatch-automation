begin;
-- Fixed service-only projection of legacy dispatch links, separate from large
-- evidence pages. Caller-scoped rights and revision are checked by the service.
create function public.cns_command_links(organization uuid,expected_version bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if expected_version is distinct from (select coalesce(max(version),0) from public.cns_batches where org_id=organization)
 then raise serialization_failure; end if;
 return coalesce((select jsonb_agg(link) from (
   select jsonb_build_object('cluster',cluster,'VIN_Number',vin,'Trip No',data->>'Trip No','Dispatch_Date',data->>'Dispatch_Date','CNS_Number',data->>'CNS_Number') link
   from public.dispatch_records where org_id=organization
   union all
   select jsonb_build_object('cluster',case when scope_key like '%BANGALORE-E%' then 'BID' else 'TVPB' end,'Trip No',trip,'CNS_Number',n)
   from public.latest_trip_work cross join lateral (values (work->>'cns'),(work->>'extra')) t(n)
   where org_id=organization and coalesce(n,'')<>''
 ) d),'[]');
end $$;
revoke all on function public.cns_command_links(uuid,bigint) from public,anon,authenticated;
grant execute on function public.cns_command_links(uuid,bigint) to service_role;
commit;
