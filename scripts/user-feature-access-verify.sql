\set ON_ERROR_STOP on
-- Disposable Postgres fixture for the new migration, not a customer database.
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.memberships(org_id uuid,user_id uuid,role text not null,active boolean not null default true,primary key(org_id,user_id));
create table public.msil_grants(org_id uuid,member uuid,can_create boolean not null,can_update boolean not null,primary key(org_id,member),foreign key(org_id,member) references public.memberships(org_id,user_id));
create table public.audit_log(org_id uuid,actor text,action text,detail text);
create function public.workspace_role(organization uuid) returns text language sql stable security definer set search_path='' as $$
 select role from public.memberships where org_id=organization and user_id=auth.uid() and active
$$;
create function public.cns_rights(organization uuid) returns jsonb language sql as $$select '{}'::jsonb$$;
create table public.mock_saves(entry jsonb);
create function public.cns_save(organization uuid,rights jsonb,expected bigint,entry jsonb,changes jsonb)
returns void language sql security definer set search_path='' as $$insert into public.mock_saves values(entry)$$;
revoke all on function public.cns_save(uuid,jsonb,bigint,jsonb,jsonb) from public;
grant execute on function public.cns_save(uuid,jsonb,bigint,jsonb,jsonb) to service_role;
insert into auth.users values
 ('10000000-0000-4000-8000-000000000001','admin@example.test'),
 ('10000000-0000-4000-8000-000000000002','existing@example.test'),
 ('10000000-0000-4000-8000-000000000003','new@example.test'),
 ('10000000-0000-4000-8000-000000000004','other@example.test');
insert into memberships values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Admin',true),
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','Operations',true),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004','Operations',true);
\ir ../supabase/migrations/20270101180000_user_feature_access.sql
insert into memberships values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','Operations',true);
do $$
declare
 org uuid:='20000000-0000-4000-8000-000000000001';
 admin uuid:='10000000-0000-4000-8000-000000000001';
 existing_user uuid:='10000000-0000-4000-8000-000000000002';
 operator uuid:='10000000-0000-4000-8000-000000000003';
 other_user uuid:='10000000-0000-4000-8000-000000000004';
 flags jsonb:='{"create":false,"update":false,"editCns":false,"reconcileErp":false,"exportReports":true}';
 req jsonb; prior jsonb; current_rights jsonb;
begin
 if not (select export_reports from user_feature_access where member=existing_user) then raise exception 'legacy rights lost'; end if;
 if (select export_reports or edit_cns or reconcile_erp from user_feature_access where member=operator) then raise exception 'new user not read only'; end if;
 if has_table_privilege('authenticated','public.user_feature_access','SELECT') or
    has_function_privilege('authenticated','public.cns_save(uuid,jsonb,bigint,jsonb,jsonb)','EXECUTE') or
    has_function_privilege('service_role','public.cns_save_before_user_features(uuid,jsonb,bigint,jsonb,jsonb)','EXECUTE')
 then raise exception 'unsafe raw access'; end if;
 req:=jsonb_build_object('op','featureGrant','member',operator,'rights',flags);
 perform set_config('request.jwt.claim.sub',operator::text,true);
 begin perform public.team_feature_access(org,req); raise exception 'self escalation allowed'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',admin::text,true);
 begin perform public.team_feature_access(org,req||jsonb_build_object('member',other_user)); raise exception 'cross org allowed'; exception when insufficient_privilege then null; end;
 begin perform public.team_feature_access(org,req||jsonb_build_object('member',admin)); raise exception 'self mutation allowed'; exception when insufficient_privilege then null; end;
 begin perform public.team_feature_access(org,req||jsonb_build_object('rights',flags||'{"exportReports":"true"}')); raise exception 'nonboolean accepted'; exception when insufficient_privilege then null; end;
 perform public.team_feature_access(org,req);
 if not exists(select 1 from audit_log where action='User feature access') then raise exception 'missing audit'; end if;
 perform set_config('request.jwt.claim.sub',operator::text,true);
 prior:=public.cns_rights(org);
 perform public.cns_save(org,prior,0,'{"source":"export"}','[]');
 begin perform public.cns_save(org,prior,0,'{"source":"Individual"}','[]'); raise exception 'manual edit allowed'; exception when insufficient_privilege then null; end;
 begin perform public.cns_save(org,prior,0,'{"source":"IMP-06"}','[]'); raise exception 'ERP allowed'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',admin::text,true);
 perform public.team_feature_access(org,req||jsonb_build_object('rights',flags||'{"exportReports":false}'));
 perform set_config('request.jwt.claim.sub',operator::text,true);
 current_rights:=public.cns_rights(org);
 begin perform public.cns_save(org,prior,0,'{"source":"export"}','[]'); raise exception 'stale rights accepted'; exception when insufficient_privilege then null; end;
 begin perform public.cns_save(org,current_rights,0,'{"source":"export"}','[]'); raise exception 'revoked export accepted'; exception when insufficient_privilege then null; end;
 if (select count(*) from mock_saves)<>1 then raise exception 'unauthorized write'; end if;
end $$;
