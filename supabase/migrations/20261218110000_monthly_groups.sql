begin;
-- Preserve existing SOB scope keys, pending submissions and grants.
create or replace function public.msil_workspace(organization uuid,request jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  op text:=request->>'op';
  who uuid:=auth.uid();
  access_role text;
  admin boolean;
  allow_new boolean:=false;
  allow_update boolean:=false;
  target uuid;
  result jsonb;
  data jsonb:=request->'report';
  category text:=data->>'category';
  vals jsonb;
  company text:=data->>'company';
  g jsonb;
  col text;
  seen text[]:='{}';
  key_text text;
  current_report public.msil_reports%rowtype;
  chosen public.msil_reports%rowtype;
  version_id bigint;
  batch_id bigint;
begin
  if op is null or op not in ('team','grant','read','submit','approve','reject','rollback') then raise insufficient_privilege; end if;
  if op not in ('read','team') then
    perform pg_advisory_xact_lock(hashtext(organization::text));
  end if;
  access_role:=public.workspace_role(organization);
  if coalesce(access_role,'') not in ('Admin','Operations','Management','Billing') then raise insufficient_privilege; end if;
  admin:=access_role='Admin';
  if not admin and op not in ('read','submit') then raise insufficient_privilege; end if;
  if op in ('team','grant') then
    if op='grant' then
      target:=(request->>'member')::uuid;
      if not exists (select 1 from public.memberships where org_id=organization and user_id=target
        and role='Operations' and active for update) then raise insufficient_privilege; end if;
      if jsonb_typeof(request#>'{rights,create}') is distinct from 'boolean'
        or jsonb_typeof(request#>'{rights,update}') is distinct from 'boolean' then raise exception 'Invalid grant'; end if;
      allow_new:=(request#>>'{rights,create}')::boolean;
      allow_update:=(request#>>'{rights,update}')::boolean;
      if exists(select 1 from public.msil_grants where org_id=organization and member=target
        and ((can_create and not allow_new) or (can_update and not allow_update))) then
        update public.msil_reports set status='Rejected',reviewer=who,reviewed=now()
          where org_id=organization and actor=target and status='Pending';
      end if;
      insert into public.msil_grants values(organization,target,allow_new,allow_update)
        on conflict(org_id,member) do update set can_create=excluded.can_create,can_update=excluded.can_update;
      insert into public.audit_log(org_id,actor,action,detail) values(organization,who::text,'MSIL permission change',
        target::text||' import '||allow_new::text||' update '||allow_update::text);
    end if;
    select jsonb_agg(jsonb_build_object('member',m.user_id,'name',coalesce(nullif(u.email,''),u.phone,m.user_id::text),
      'create',coalesce(p.can_create,false),'update',coalesce(p.can_update,false))) into result
      from public.memberships m join auth.users u on u.id=m.user_id
      left join public.msil_grants p on p.org_id=m.org_id and p.member=m.user_id
      where m.org_id=organization and m.role='Operations' and m.active;
    return jsonb_build_object('operators',coalesce(result,'[]'));
  end if;
  if admin then allow_new:=true;allow_update:=true;
  elsif access_role='Operations' then
    select can_create,can_update into allow_new,allow_update from public.msil_grants where org_id=organization and member=who;
    allow_new:=coalesce(allow_new,false); allow_update:=coalesce(allow_update,false);
  end if;

  if op='submit' then
    if not (allow_new or allow_update) then raise insufficient_privilege; end if;
    if not coalesce(jsonb_typeof(data)='object' and data->>'transport'='T335'
      and company in ('BANGALORE-E','BNGR','All') and data->>'kind' in ('Daily','Cumulative','Monthly')
      and jsonb_typeof(data->'source')='string' and length(trim(data->>'source')) between 1 and 160
      and jsonb_typeof(data->'rows')='array' and jsonb_array_length(data->'rows') between 1 and 999
      and data-array['category','transport','company','kind','start','end','asOf','source','rows']='{}'::jsonb,false)
      then raise exception 'Invalid report'; end if;
    foreach col in array array['start','end','asOf'] loop
      if not coalesce(data->>col ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and (data->>col)::date is not null,false)
        then raise exception 'Invalid date'; end if;
    end loop;
    if (data->>'asOf')::date not between (data->>'start')::date and (data->>'end')::date
      or (data->>'asOf')::date>(now() at time zone 'Asia/Kolkata')::date
      or (data->>'kind'='Daily' and data->>'start'<>data->>'end') then raise exception 'Invalid period'; end if;
    if data ? 'category' then
      if category is null or category not in ('fleet','group','pod','trips')
        or (category='fleet')<>(company='All')
        or (category='fleet' and data->>'kind'<>'Daily')
        or (category='trips' and data->>'kind'<>'Monthly')
        or (data->>'kind'='Monthly' and category not in ('group','trips'))
        or (data->>'kind'='Monthly' and ((data->>'start')::date<>date_trunc('month',(data->>'asOf')::date)::date
          or (data->>'end')::date<>((data->>'start')::date+interval '1 month - 1 day')::date))
        then raise exception 'Invalid report category or period'; end if;
      for g in select value from jsonb_array_elements(data->'rows') loop
        vals:=g->'values';
        if not coalesce(jsonb_typeof(g)='object' and g-array['line','key','values']='{}'::jsonb
          and jsonb_typeof(g->'line')='number' and g->>'line' ~ '^[1-9][0-9]{0,2}$|^1000$'
          and jsonb_typeof(g->'key')='string' and g->>'key' ~ '^[A-Z0-9][A-Z0-9 ./_-]{0,79}$'
          and g->>'key' !~ '^(GRAND |SUB ?)?TOTALS?$' and trim(g->>'key')=g->>'key'
          and jsonb_typeof(vals)='array' and case when category='fleet' then jsonb_array_length(vals) in (2,5)
            when category='group' and data->>'kind'='Monthly' then jsonb_array_length(vals)=10
            when category='group' then jsonb_array_length(vals)=1 else jsonb_array_length(vals)=2 end,false)
          or g->>'key'=any(seen) then raise exception 'Invalid or repeated identifier'; end if;
        if exists(select 1 from jsonb_array_elements(vals) as v where jsonb_typeof(v)<>'string'
          or length(v#>>'{}')>120 or trim(v#>>'{}')<>v#>>'{}' or v#>>'{}' ~ '[[:cntrl:]]')
          then raise exception 'Invalid report value'; end if;
        if category='group' and data->>'kind'='Monthly' then
          if vals->>0<>'T335' or vals->>1='' or not exists(
              select 1 from jsonb_array_elements_text(vals) with ordinality v(field,n) where n>2 and field<>'')
            or exists(select 1 from jsonb_array_elements_text(vals) with ordinality v(field,n)
              where n>2 and field<>'' and field !~ '^([0-9]{1,9}([.][0-9]{1,6})?|[.][0-9]{1,6})$')
            then raise exception 'Invalid monthly group values'; end if;
        end if;
        if category='fleet' and jsonb_array_length(vals)=5 then
          if vals->>2='' or vals->>3 !~ '^[1-9][0-9]{3}$'
            or vals->>4 !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
            or left(vals->>4,4)<vals->>3 or (vals->>4)::date>(data->>'asOf')::date
            then raise exception 'Invalid carrier type, manufacture year or registration date'; end if;
        end if;
        if (category='fleet' and vals->>0 !~ '^([1-9][0-9]{0,8})?$')
          or (category='group' and ((data->>'kind'<>'Monthly' and vals->>0 !~ '^(0|[1-9][0-9]{0,8})$') or
            case when company='BANGALORE-E' then g->>'key' not in ('TVPN','KT','TVPB','GUJ','PUNE')
              else g->>'key' not in ('KERL','KRNT') end))
          or (category='pod' and vals->>0='')
          or (category='trips' and (vals->>0 !~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,79}$' or vals->>1 !~ '^(0|[1-9][0-9]{0,8})?$'))
          then raise exception 'Invalid fields for category'; end if;
        seen:=array_append(seen,g->>'key');
      end loop;
    else
      if company='All' or data->>'kind'='Monthly' or jsonb_array_length(data->'rows')>100
        then raise exception 'Invalid SOB report'; end if;
      for g in select value from jsonb_array_elements(data->'rows') loop
        if not coalesce(jsonb_typeof(g)='object' and g-array['line','route','group','share','required','invoiced','actual']='{}'::jsonb
          and jsonb_typeof(g->'route')='string' and g->>'route' ~ '^[A-Za-z0-9][A-Za-z0-9 ._&()/-]{0,79}$'
          and case when company='BANGALORE-E' then g->>'group' in ('TVPN','KT','TVPB','GUJ','PUNE')
            else g->>'group' in ('KERL','KRNT') end,false) or g->>'group'=any(seen) then raise exception 'Invalid group'; end if;
        seen:=array_append(seen,g->>'group');
        foreach col in array array['line','share','required','invoiced','actual'] loop
          if jsonb_typeof(g->col) is distinct from 'number' or (g->>col)::numeric not between 0 and 999999999
            or (g->>col)::numeric<>round((g->>col)::numeric,case when col in ('required','share') then 3 else 0 end)
            then raise exception 'Invalid value'; end if;
        end loop;
        if (g->>'share')::numeric>100 or (g->>'line')::numeric not between 1 and 1000 then raise exception 'Invalid range'; end if;
      end loop;
    end if;
    key_text:=concat_ws('|',category,company,data->>'start',data->>'end',data->>'kind');
  elsif op<>'read' then
    select * into strict chosen from public.msil_reports where org_id=organization and id=(request->>'id')::bigint for update;
    key_text:=chosen.scope_key;
  end if;
  if op<>'read' then
    select * into current_report from public.msil_reports where org_id=organization and scope_key=key_text
      and status='Approved' order by id desc limit 1;
    version_id:=coalesce(current_report.id,0);
    if op='submit' then
      if (request->>'base')::bigint is distinct from version_id or exists(
        select 1 from public.msil_reports where org_id=organization and scope_key=key_text and status='Pending')
        then raise exception 'Review latest version' using errcode='40001'; end if;
      if (version_id=0 and not allow_new) or (version_id>0 and not allow_update) then raise insufficient_privilege; end if;
      if category='fleet' and version_id>0 and exists (
        select 1 from jsonb_array_elements(current_report.report->'rows') previous
        join jsonb_array_elements(data->'rows') incoming on previous->>'key'=incoming->>'key'
        where jsonb_array_length(previous->'values')>jsonb_array_length(incoming->'values'))
        then raise exception 'Missing carrier details' using errcode='40001'; end if;
      if version_id>0 and (data->>'asOf'<current_report.report->>'asOf' or exists (
        select 1 from jsonb_array_elements(current_report.report->'rows') oldrow where not (coalesce(oldrow->>'key',oldrow->>'group')=any(seen)))
        or (data->>'asOf'=current_report.report->>'asOf' and not exists (
          select value-'line' from jsonb_array_elements(data->'rows')
          except select value-'line' from jsonb_array_elements(current_report.report->'rows'))))
        then raise exception 'Duplicate, incomplete or old report' using errcode='40001'; end if;
      insert into public.msil_reports(org_id,scope_key,base,report,actor,status,reviewer,reviewed)
        values(organization,key_text,version_id,data,who,case when admin then 'Approved' else 'Pending' end,
          case when admin then who end,case when admin then now() end) returning id into batch_id;
    else
      if op='rollback' then
        if version_id<>chosen.id or exists(select 1 from public.msil_reports where org_id=organization and scope_key=key_text and status='Pending')
          then raise exception 'Review latest version' using errcode='40001'; end if;
      elsif chosen.status<>'Pending' or chosen.base<>version_id then raise exception 'Review latest version' using errcode='40001';
      elsif op='approve' and not exists(select 1 from public.msil_grants p join public.memberships m on m.org_id=p.org_id and m.user_id=p.member
        where p.org_id=organization and p.member=chosen.actor and m.active and m.role='Operations'
        and (case when version_id=0 then p.can_create else p.can_update end)) then raise insufficient_privilege; end if;
      update public.msil_reports set status=case when op='approve' then 'Approved' when op='reject' then 'Rejected' else 'Rolled back' end,
        reviewer=who,reviewed=now() where id=chosen.id and org_id=organization;
      batch_id:=chosen.id;
    end if;
    insert into public.audit_log(org_id,actor,action,detail) values(organization,who::text,'MSIL '||op,batch_id::text);
  end if;
  select jsonb_agg(jsonb_build_object('id',id,'base',base,'report',report,'actor',actor,'submitted',submitted,
    'status',status,'reviewer',reviewer,'reviewed',reviewed) order by id desc) into result
    from public.msil_reports where org_id=organization and (admin or status='Approved' or actor=who);
  return jsonb_build_object('rights',jsonb_build_object('create',allow_new,'update',allow_update),'batches',coalesce(result,'[]'));
end $$;
revoke all on function public.msil_workspace(uuid,jsonb) from public,anon;
grant execute on function public.msil_workspace(uuid,jsonb) to authenticated;
commit;
