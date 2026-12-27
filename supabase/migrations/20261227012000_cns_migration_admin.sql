begin;
-- One-time import may use an authenticated online administrator, not a
-- database server secret on the workstation. Bound to the caller's active
-- organization membership; the underlying restore is empty-target-only.
create function public.cns_local_migrate_admin(organization uuid, command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); existing public.cns_local_migration_runs;
begin
 if who is null or public.workspace_role(organization) is distinct from 'Admin' then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(hashtextextended(organization::text,9));
 select * into existing from public.cns_local_migration_runs where org_id=organization;
 if existing.run_id is not null and existing.actor<>who then raise insufficient_privilege; end if;
 if command->>'op' not in ('begin','put','finalize','abort') then raise invalid_parameter_value; end if;
 return public.cns_local_migrate(organization,command||jsonb_build_object('actor',who));
end $$;
revoke all on function public.cns_local_migrate_admin(uuid,jsonb) from public,anon;
grant execute on function public.cns_local_migrate_admin(uuid,jsonb) to authenticated;
commit;
