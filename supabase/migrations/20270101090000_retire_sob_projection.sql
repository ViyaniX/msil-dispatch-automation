-- Retire active SOB data without destroying the only recovery copy.
-- Monthly evidence, CNS requirements, batch journals and review logs are shared.
begin;
lock table public.dispatch_work in share row exclusive mode;
create schema if not exists private_retired_modules;
revoke all on schema private_retired_modules from public, anon, authenticated, service_role;
create table if not exists private_retired_modules.sob_dispatch_work_20270101 as
 select * from public.dispatch_work where kind='sob';
alter table private_retired_modules.sob_dispatch_work_20270101 enable row level security;
revoke all on table private_retired_modules.sob_dispatch_work_20270101 from public, anon, authenticated, service_role;
do $$
begin
 if exists (select 1 from public.dispatch_work where kind='sob') then
  if exists (select * from public.dispatch_work where kind='sob' except select * from private_retired_modules.sob_dispatch_work_20270101)
    or exists (select * from private_retired_modules.sob_dispatch_work_20270101 except select * from public.dispatch_work where kind='sob') then
   raise exception 'Recovery copy does not match active SOB records';
  end if;
  delete from public.dispatch_work where kind='sob';
 end if;
 if not exists (select 1 from pg_constraint where conrelid='public.dispatch_work'::regclass and conname='dispatch_work_retired_sob_check') then
  alter table public.dispatch_work add constraint dispatch_work_retired_sob_check check (kind <> 'sob');
 end if;
end $$;
commit;
-- Authorized restoration only: remove the retirement constraint, restore the
-- complete archive into dispatch_work, and redeploy the compatible module.
-- Never delete the immutable CNS change journal or shared monthly evidence.
