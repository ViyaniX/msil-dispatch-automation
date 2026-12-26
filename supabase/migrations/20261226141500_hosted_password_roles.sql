begin;
-- Password-based hosting: authorization remains derived from Auth and current membership.
-- This migration targets the separate cloud deployment, not the local SQLite store.
create or replace function public.workspace_role(organization uuid)
returns text language sql stable security definer set search_path='' as $$
  select m.role from public.memberships m join auth.users u on u.id=m.user_id
  where m.org_id=organization and m.user_id=auth.uid() and m.active
    and m.role in ('Admin','Operations') and nullif(u.email,'') is not null
    and u.email_confirmed_at is not null
    and coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"password"}]'::jsonb
$$;
revoke all on function public.workspace_role(uuid) from public,anon;
grant execute on function public.workspace_role(uuid) to authenticated;

create or replace function public.team_directory(organization uuid)
returns table(email text, phone text, role text, state text)
language plpgsql security definer set search_path='' as $$
begin
  if public.workspace_role(organization) is distinct from 'Admin' then raise insufficient_privilege; end if;
  return query select u.email::text, null::text, m.role,
    case when not m.active then 'Disabled' when nullif(u.email,'') is null or u.email_confirmed_at is null then 'Needs password' else 'Active' end
    from public.memberships m join auth.users u on u.id=m.user_id
    where m.org_id=organization and m.role in ('Admin','Operations') and nullif(u.email,'') is not null order by 1;
end $$;
create or replace function public.set_team_role(organization uuid, member text, new_role text)
returns void language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if public.workspace_role(organization) is distinct from 'Admin'
    or (new_role is not null and new_role not in ('Admin','Operations')) then raise insufficient_privilege; end if;
  perform 1 from public.memberships where org_id=organization and user_id=auth.uid() and active and role='Admin' for update;
  if not found then raise insufficient_privilege; end if;
  select m.user_id into strict target from public.memberships m join auth.users u on m.user_id=u.id
    where m.org_id=organization and lower(u.email)=lower(member) and u.email_confirmed_at is not null;
  if target=auth.uid() then raise insufficient_privilege; end if;
  update public.memberships set role=coalesce(new_role,role),active=(new_role is not null)
    where org_id=organization and user_id=target;
  insert into public.audit_log(org_id,actor,action,detail)
    values(organization,auth.uid()::text,coalesce('Assigned '||new_role,'Disabled'),target::text);
end $$;

-- Only trusted server code can link an account created through the Auth admin API.
-- Recheck the actor's current Admin membership before granting any access.
create function public.add_hosted_member(organization uuid, member uuid, member_role text, actor uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if member_role is null or member_role not in ('Admin','Operations') or member=actor then raise insufficient_privilege; end if;
  perform 1 from public.memberships where org_id=organization and user_id=actor and role='Admin' and active for update;
  if not found then raise insufficient_privilege; end if;
  if not exists(select 1 from auth.users u where u.id=member and nullif(u.email,'') is not null and u.email_confirmed_at is not null)
    then raise insufficient_privilege; end if;
  insert into public.memberships(org_id,user_id,role) values(organization,member,member_role);
  insert into public.audit_log(org_id,actor,action,detail) values(organization,actor::text,'Created '||member_role,member::text);
end $$;
revoke all on function public.add_hosted_member(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.add_hosted_member(uuid,uuid,text,uuid) to service_role;
commit;
