begin;
-- A logged URL can never be replayed to obtain a CNS report. The only
-- persistent transport credential is a hash of the next, unused token.
create table public.cns_online_mail_pull_keys (
 org_id uuid primary key references public.organizations(id),
 token_hash text not null check(token_hash ~ '^[0-9a-f]{64}$'),
 updated_at timestamptz not null default now()
);
alter table public.cns_online_mail_pull_keys enable row level security;
revoke all on public.cns_online_mail_pull_keys from public,anon,authenticated;
create function public.cns_online_mail_pull_key(organization uuid, command jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare current_hash text;
 candidate text:=command->>'hash'; replacement text:=command->>'next';
 bootstrap boolean:=coalesce((command->>'bootstrap')::boolean,false);
 op text:=command->>'op';
begin
 if candidate is null or candidate !~ '^[0-9a-f]{64}$' then return false; end if;
 if op not in ('check','rotate') then return false; end if;
 -- This lock covers initial setup as well as concurrent requests.
 perform pg_advisory_xact_lock(hashtextextended(organization::text,17));
 select token_hash into current_hash from public.cns_online_mail_pull_keys where org_id=organization;
 if not found then
   if not bootstrap then return false; end if;
 elsif current_hash<>candidate then return false;
 end if;
 if op='check' then return true; end if;
 if replacement is null or replacement !~ '^[0-9a-f]{64}$' or candidate=replacement then return false; end if;
 insert into public.cns_online_mail_pull_keys(org_id,token_hash) values(organization,replacement)
 on conflict(org_id) do update set token_hash=excluded.token_hash,updated_at=now();
 return true;
end $$;
revoke all on function public.cns_online_mail_pull_key(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cns_online_mail_pull_key(uuid,jsonb) to service_role;
commit;
