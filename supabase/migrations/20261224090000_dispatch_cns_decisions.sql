begin;
alter table public.dispatch_work drop constraint dispatch_work_kind_check;
alter table public.dispatch_work add constraint dispatch_work_kind_check
  check(kind in ('batch','review','sob','cns'));
create unique index dispatch_cns_decision_target on public.dispatch_work(org_id,(payload->>'target')) where kind='cns';
commit;
