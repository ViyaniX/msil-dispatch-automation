begin;

-- Supabase Phone OTP must be the only enabled sign-in provider in this project.
-- Existing password sessions cannot satisfy the membership policy.
alter policy own_membership on public.memberships using (
  user_id=(select auth.uid()) and active and
  coalesce((select auth.jwt())->'amr','[]'::jsonb) @> '[{"method":"otp"}]'::jsonb
);
-- This helper also runs inside the existing privileged report and entry functions.
create or replace function public.workspace_role(organization uuid)
returns text language sql stable security invoker set search_path='' as $$
  select m.role from public.memberships m where m.org_id=organization and m.user_id=auth.uid() and m.active
    and coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"otp"}]'::jsonb
$$;
revoke select on public.sob_snapshots from authenticated;

create function public.team_directory(organization uuid)
returns table(email text, phone text, role text, state text)
language plpgsql security definer set search_path='' as $$
begin
  if not coalesce(auth.jwt()->'amr' @> '[{"method":"otp"}]'::jsonb,false)
    or not exists (select 1 from public.memberships m where m.org_id=organization
      and m.user_id=auth.uid() and m.active and m.role='Admin') then
    raise insufficient_privilege;
  end if;
  return query select coalesce(nullif(u.email::text,''),'+'||ltrim(u.phone,'+')),
    '+'||ltrim(u.phone,'+'), m.role,
    case when not m.active then 'Disabled' when nullif(u.phone,'') is null then 'Needs mobile' else 'Active' end
  from public.memberships m join auth.users u on u.id=m.user_id
  where m.org_id=organization order by 1;
end $$;

create function public.set_team_role(organization uuid, member text, new_role text)
returns void language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if not coalesce(auth.jwt()->'amr' @> '[{"method":"otp"}]'::jsonb,false)
    or not exists (select 1 from public.memberships m where m.org_id=organization
      and m.user_id=auth.uid() and m.active and m.role='Admin' for update) then
    raise insufficient_privilege;
  end if;
  select m.user_id into strict target from public.memberships m join auth.users u on m.user_id=u.id
    where m.org_id=organization and coalesce(nullif(u.email::text,''),'+'||ltrim(u.phone,'+'))=member;
  if target=auth.uid() then raise insufficient_privilege; end if;
  update public.memberships set role=coalesce(new_role,role),active=(new_role is not null)
    where org_id=organization and user_id=target;
  insert into public.audit_log(org_id,actor,action,detail)
    values(organization,auth.uid()::text,coalesce('Assigned '||new_role,'Disabled'),target::text);
end $$;
revoke all on function public.team_directory(uuid),public.set_team_role(uuid,text,text) from public,anon;
grant execute on function public.team_directory(uuid),public.set_team_role(uuid,text,text) to authenticated;
commit;
