begin;
-- Larger bounded read pages, reducing network round trips without changing records.
-- Keep the original RPC for local compatibility and fallback.
create or replace function public.cns_read_page_fast(organization uuid, section text default 'meta',
  page_offset integer default 0, expected_version bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare rights jsonb; revision bigint; data jsonb;
begin
  rights:=public.cns_rights(organization);
  if auth.uid() is null or coalesce(rights->>'role','') not in ('Admin','Operations') then raise insufficient_privilege; end if;
  if section is null or section not in ('meta','rows','jobs','work') or page_offset is null or page_offset<0 or page_offset>10000000 then
    raise invalid_parameter_value;
  end if;
  select coalesce(max(version),0) into revision from public.cns_batches where org_id=organization;
  if section='meta' then
    return jsonb_build_object('version',revision,'rights',rights,
      'logs',coalesce((select jsonb_agg(b.log order by version desc) from
        (select version,log from public.cns_batches where org_id=organization order by version desc limit 200)b),'[]'),
      'settings',(select after_value from public.cns_changes where org_id=organization and entity='settings' order by version desc limit 1),
      'counts',jsonb_build_object(
       'rows',(select count(*) from public.cns_evidence where org_id=organization),
       'jobs',(select count(*) from public.cns_requirements where org_id=organization),
       'work',(select count(*) from public.dispatch_work where org_id=organization)));
  end if;
  if expected_version is distinct from revision then
    raise exception using errcode='40001',message='Workspace revision changed. Retry the read.';
  end if;
  if section='rows' then
    select jsonb_object_agg(item,payload) into data from
      (select item,payload from public.cns_evidence where org_id=organization order by item limit 2500 offset page_offset) p;
  elsif section='jobs' then
    select jsonb_object_agg(item,payload) into data from
      (select item,payload from public.cns_requirements where org_id=organization order by item limit 2500 offset page_offset) p;
  else
    select jsonb_object_agg(id::text,payload) into data from
      (select id,payload from public.dispatch_work where org_id=organization order by id limit 2500 offset page_offset) p;
  end if;
  return jsonb_build_object('version',revision,'data',coalesce(data,'{}'));
end $$;
revoke all on function public.cns_read_page_fast(uuid,text,integer,bigint) from public,anon;
grant execute on function public.cns_read_page_fast(uuid,text,integer,bigint) to authenticated;
commit;
