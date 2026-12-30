begin;
-- Read only the CNS creation date/time and identity, across all dispatch dates.
-- The dashboard keeps the existing current-month dispatch query unchanged.
create or replace function public.cns_creation_activity(organization uuid, from_day date, to_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare rights jsonb; result jsonb;
begin
  rights:=public.cns_rights(organization);
  if auth.uid() is null or coalesce(rights->>'role','') not in ('Admin','Operations') then
    raise insufficient_privilege;
  end if;
  if from_day is null or to_day is null or to_day<from_day or to_day-from_day>370 then
    raise invalid_parameter_value;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'trip',payload->>'trip','code',payload->>'code','origin',payload->>'origin',
    'cns',payload->>'cns','created',payload->>'created','time',coalesce(payload->>'time',''),'active',true
  )), '[]'::jsonb) into result
  from public.cns_requirements
  where org_id=organization and payload->>'active'='true'
    and coalesce(payload->>'cns','')<>'' and payload->>'created'>=to_char(from_day,'YYYY-MM-DD')
    and payload->>'created'<=to_char(to_day,'YYYY-MM-DD');
  return jsonb_build_object('actor',auth.uid(),'rows',result);
end $$;
revoke all on function public.cns_creation_activity(uuid,date,date) from public,anon;
grant execute on function public.cns_creation_activity(uuid,date,date) to authenticated;
commit;
