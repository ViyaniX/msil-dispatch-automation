begin;
-- The existing trip/customer primary key still identifies each movement.
-- Only trusted ERP imports set erpIssued. The command layer also rejects
-- manually reusing any existing number, including one recorded via ERP.
create unique index cns_manual_numbers on public.cns_requirements(org_id,cns)
  where cns is not null and (payload->'erpIssued') is distinct from 'true'::jsonb;
alter table public.cns_requirements drop constraint cns_requirements_org_id_cns_key;
commit;
