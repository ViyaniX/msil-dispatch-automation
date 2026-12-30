begin;
-- Read-only audit activity. The timestamp is the saved batch time, never the
-- document's CNS date/time. Existing audit history supplies prior imports too.
create or replace function public.cns_recorded_activity(organization uuid, from_day date, to_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare rights jsonb; result jsonb;
begin
  rights:=public.cns_rights(organization);
  if auth.uid() is null or coalesce(rights->>'role','') not in ('Admin','Operations') then
    raise insufficient_privilege;
  end if;
  if from_day is null or to_day is null or to_day<from_day or to_day-from_day>1 then
    raise invalid_parameter_value;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'trip',r.payload->>'trip','code',r.payload->>'code','origin',r.payload->>'origin',
    'cns',r.payload->>'cns','created',r.payload->>'created','time',coalesce(r.payload->>'time',''),
    'active',true,'recordedAt',ev.recorded_at
  )), '[]'::jsonb) into result
  from (
    select distinct on (c.item) c.item,b.at as recorded_at
    from public.cns_batches b join public.cns_changes c
      on c.org_id=b.org_id and c.version=b.version
    where b.org_id=organization and c.entity='job'
      and b.at >= (from_day::timestamp at time zone 'Asia/Kolkata')
      and b.at < ((to_day+1)::timestamp at time zone 'Asia/Kolkata')
      and b.log->>'source' in ('IMP-06','Individual','Admin correction','dispatchCns')
      and (coalesce(c.before_value->>'cns','')='' or coalesce(c.before_value->>'created','')='')
      and coalesce(c.after_value->>'cns','')<>'' and coalesce(c.after_value->>'created','')<>''
      and c.after_value->>'active'='true'
    order by c.item,b.at,b.version
  ) ev join public.cns_requirements r on r.org_id=organization and r.item=ev.item
  where r.payload->>'active'='true'
    and coalesce(r.payload->>'cns','')<>'' and coalesce(r.payload->>'created','')<>'';
  return jsonb_build_object('actor',auth.uid(),'rows',result);
end $$;
revoke all on function public.cns_recorded_activity(uuid,date,date) from public,anon;
grant execute on function public.cns_recorded_activity(uuid,date,date) to authenticated;
commit;
