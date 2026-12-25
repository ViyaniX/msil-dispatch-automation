begin;
-- The current workflow records eligibility without automatically setting a deadline.
alter table public.cns_requirements drop constraint cns_requirements_check;
alter table public.cns_requirements add constraint cns_optional_deadline
  check (deadline is null or (eligible is not null and deadline = eligible + interval '24 hours'));

-- Resolve the actor from Auth, including for calls made through SECURITY DEFINER RPCs.
create or replace function public.workspace_role(organization uuid)
returns text language sql stable security definer set search_path='' as $$
  select m.role from public.memberships m join auth.users u on u.id=m.user_id
  where m.org_id=organization and m.user_id=auth.uid() and m.active
    and nullif(u.phone,'') is not null and u.phone_confirmed_at is not null
    and coalesce(auth.jwt()->'amr','[]'::jsonb) @> '[{"method":"otp"}]'::jsonb
$$;
revoke all on function public.workspace_role(uuid) from public,anon;
grant execute on function public.workspace_role(uuid) to authenticated;
alter policy own_membership on public.memberships using (
  user_id=(select auth.uid()) and active and public.workspace_role(org_id) is not null
);
-- Verify the same signed-in administrator on both directory operations.
create or replace function public.team_directory(organization uuid)
returns table(email text, phone text, role text, state text)
language plpgsql security definer set search_path='' as $$
begin
  if public.workspace_role(organization) is distinct from 'Admin' then raise insufficient_privilege; end if;
  return query select coalesce(nullif(u.email::text,''),'+'||ltrim(u.phone,'+')),
    '+'||ltrim(u.phone,'+'), m.role,
    case when not m.active then 'Disabled' when nullif(u.phone,'') is null or u.phone_confirmed_at is null then 'Needs mobile' else 'Active' end
    from public.memberships m join auth.users u on u.id=m.user_id where m.org_id=organization order by 1;
end $$;
create or replace function public.set_team_role(organization uuid, member text, new_role text)
returns void language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if public.workspace_role(organization) is distinct from 'Admin'
    or new_role not in ('Admin','Operations','Billing','Accounting','Management') then raise insufficient_privilege; end if;
  perform 1 from public.memberships where org_id=organization and user_id=auth.uid() and active and role='Admin' for update;
  if not found then raise insufficient_privilege; end if;
  select m.user_id into strict target from public.memberships m join auth.users u on m.user_id=u.id
    where m.org_id=organization and coalesce(nullif(u.email::text,''),'+'||ltrim(u.phone,'+'))=member;
  if target=auth.uid() then raise insufficient_privilege; end if;
  update public.memberships set role=coalesce(new_role,role),active=(new_role is not null)
    where org_id=organization and user_id=target;
  insert into public.audit_log(org_id,actor,action,detail)
    values(organization,auth.uid()::text,coalesce('Assigned '||new_role,'Disabled'),target::text);
end $$;
commit;
