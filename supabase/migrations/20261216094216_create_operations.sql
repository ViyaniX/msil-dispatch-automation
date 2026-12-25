create extension if not exists pgcrypto;

create table if not exists public.dispatch_records (
  id bigint generated always as identity primary key,
  cluster text not null check (cluster in ('BID', 'TVPB')),
  vin text not null,
  data jsonb not null default '{}'::jsonb,
  source text not null default 'manual',
  confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cluster, vin)
);

create table if not exists public.sob_snapshots (
  id bigint generated always as identity primary key,
  snapshot_day date not null,
  cluster text not null check (cluster in ('BID', 'TVPB')),
  grp text not null,
  share numeric(8,3) not null check (share between 0 and 100),
  target numeric(12,3) not null check (target >= 0),
  actual numeric(12,3) not null check (actual >= 0),
  created_at timestamptz not null default now(),
  unique (snapshot_day, cluster, grp)
);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  actor text,
  action text not null,
  detail text not null,
  created_at timestamptz not null default now()
);

alter table public.dispatch_records enable row level security;
alter table public.sob_snapshots enable row level security;
alter table public.audit_log enable row level security;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists dispatch_records_updated_at on public.dispatch_records;
create trigger dispatch_records_updated_at
before update on public.dispatch_records
for each row execute function public.set_updated_at();

create policy "Authenticated users can read dispatch records"
on public.dispatch_records for select
to authenticated using (true);

create policy "Authenticated users can insert dispatch records"
on public.dispatch_records for insert
to authenticated with check (true);

create policy "Authenticated users can update dispatch records"
on public.dispatch_records for update
to authenticated using (true) with check (true);

create policy "Authenticated users can read SOB snapshots"
on public.sob_snapshots for select
to authenticated using (true);

create policy "Authenticated users can write SOB snapshots"
on public.sob_snapshots for all
to authenticated using (true) with check (true);

create policy "Authenticated users can read audit log"
on public.audit_log for select
to authenticated using (true);

create policy "Authenticated users can insert audit log"
on public.audit_log for insert
to authenticated with check (true);
