begin;
-- A narrow caller-authorized read for the first dashboard paint. No changes to
-- saved records, membership, write permissions, or mail automation.
create or replace function public.cns_dashboard_start(organization uuid, month_start date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare rights jsonb; result jsonb; next_month date;
begin
  rights:=public.cns_rights(organization);
  if auth.uid() is null or coalesce(rights->>'role','') not in ('Admin','Operations') then
    raise insufficient_privilege;
  end if;
  if month_start is null or extract(day from month_start)<>1 then
    raise invalid_parameter_value;
  end if;
  next_month:=(month_start+interval '1 month')::date;
  select coalesce(jsonb_agg(payload),'[]'::jsonb) into result
  from public.cns_requirements
  where org_id=organization
    and payload->>'active'='true'
    and payload->>'dispatch'>=to_char(month_start,'YYYY-MM-DD')
    and payload->>'dispatch'<to_char(next_month,'YYYY-MM-DD');
  return jsonb_build_object('rights',rights,'jobs',result,'month',to_char(month_start,'YYYY-MM'));
end $$;
revoke all on function public.cns_dashboard_start(uuid,date) from public,anon;
grant execute on function public.cns_dashboard_start(uuid,date) to authenticated;
commit;
