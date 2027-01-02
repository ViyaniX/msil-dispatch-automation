import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const org = "10000000-0000-4000-8000-000000000001";
const other = "20000000-0000-4000-8000-000000000002";
const accountant = "30000000-0000-4000-8000-000000000003";
const reader = "40000000-0000-4000-8000-000000000004";
const migration = (file:string) => readFileSync("supabase/migrations/" + file, "utf8");

it("enforces CNS-only database access, scoped links, grants and atomic revisions", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create schema auth;
      create role anon;
      create role service_role;
      create role authenticated;
      create table auth.users(id uuid primary key,email text,phone text);
      create function auth.jwt() returns jsonb language sql stable as $$
        select jsonb_build_object('amr',jsonb_build_array(jsonb_build_object('method',current_setting('request.method',true))))
      $$;
      set request.method='otp';
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      grant usage on schema auth to anon,authenticated;
      insert into auth.users values ('${accountant}','a@example.test','15555550100'),('${reader}','r@example.test','15555550101');
    `);
    // pgcrypto isn't packaged in PGlite. Core PostgreSQL supplies gen_random_uuid().
    await db.exec(migration("20261216094216_create_operations.sql").replace("create extension if not exists pgcrypto;",""));
    await db.exec(migration("20261216153000_workspace_access.sql"));
    await db.exec(migration("20261216170000_monthly_scorecard.sql"));
    await db.exec(migration("20261216190000_sms_roles.sql"));
    await db.exec(migration("20261217090000_productivity.sql"));
    await db.exec(migration("20261217120000_msil_import.sql"));
    await db.exec(migration("20261218090000_import_categories.sql"));
    await db.exec(migration("20261218100000_carrier_list.sql"));
    await db.exec(migration("20261218110000_monthly_groups.sql"));
    await db.exec(`
      insert into organizations(id,name) values ('${org}','A'),('${other}','B');
      insert into memberships(org_id,user_id,role) values ('${org}','${accountant}','Accounting'),('${org}','${reader}','Management');
      insert into dispatch_records(org_id,cluster,vin,data) values
        ('${org}','BID','SAMPLE','{"private":"internal","Trip No":"001"}'),
        ('${other}','BID','SAMPLE','{}'),(null,'BID','UNOWNED','{}');
      set role anon;
    `);
    const denied = async (sql:string) => expect(db.query(sql)).rejects.toMatchObject({code:"42501"});
    await db.exec("reset role");
    await db.exec(migration("20261218120000_retire_group_achievements.sql"));
    await db.exec(migration("20261218130000_trip_dispatch.sql"));
    await db.exec(migration("20261218140000_cns_management.sql"));
    await db.exec(migration("20261218150000_cns_only.sql"));
    await db.exec("alter table auth.users add column phone_confirmed_at timestamptz default now()");
    await db.exec(migration("20261220160000_cns_hosted_security.sql"));
    await db.exec(migration("20261222060000_cns_erp_shared_numbers.sql"));
    await db.exec(migration("20261224060000_dispatch_work.sql"));
    await db.exec(migration("20261224090000_dispatch_cns_decisions.sql"));
    await db.exec("set role anon");
    await denied("select * from dispatch_work");
    const lookup="select cns_support('"+org+"','{\"op\":\"links\",\"origin\":\"BID\",\"trip\":\"001\"}') data";
    await denied(lookup);
    await denied("select cns_rights('"+org+"')");
    await db.exec("set role authenticated; set request.jwt.claim.sub = '"+reader+"'");
    await denied("insert into dispatch_work default values");
    await denied("select * from dispatch_work");
    await denied("select cns_rights('"+other+"')");
    await db.exec("set request.method='password'");
    await denied("select cns_rights('"+org+"')");
    await db.exec("reset role; set request.method='otp'; update auth.users set phone_confirmed_at=null; set role authenticated");
    await denied("select cns_rights('"+org+"')");
    await db.exec("reset role; update auth.users set phone_confirmed_at=now(); set role authenticated");
    await denied("select set_team_role('"+org+"','r@example.test','Admin')");
    await denied(lookup.replace(org,other));
    await denied("select cns_load('"+org+"')");
    await denied("select cns_save('"+org+"','{}',0,'{}','[]')");
    await denied("select * from cns_requirements");
    await denied("select * from department_entries");
    await denied("select vin from dispatch_records");
    await denied("select * from current_productivity");
    await denied("select * from monthly_results");
    await denied("select msil_workspace('"+org+"','{}')");
    await denied("select trip_workspace('"+org+"','{}')");
    const linked=await db.query<{data:{records:Record<string,string>[]}}>(lookup);
    expect(linked.rows[0].data.records).toHaveLength(1);
    expect(linked.rows[0].data.records[0].VIN_Number).toBe("SAMPLE");
    expect(linked.rows[0].data.records[0].private).toBeUndefined();
    const grant=()=>db.query<{data:{operators:object[]}}>("select cns_support($1,$2) data",[org,JSON.stringify({op:"grant",member:accountant,rights:{create:true,update:false}})]);
    await expect(grant()).rejects.toMatchObject({code:"42501"});
    await db.exec("set request.jwt.claim.sub = '"+accountant+"'");
    await denied(lookup);
    await db.exec("reset role;update memberships set role='Operations' where user_id='"+accountant+"';update memberships set role='Admin' where user_id='"+reader+"'; set role authenticated; set request.jwt.claim.sub = '"+reader+"'");
    expect((await grant()).rows[0].data.operators).toMatchObject([{member:accountant,create:true,update:false}]);
    const rights=(await db.query<{r:unknown}>("select cns_rights('"+org+"') r")).rows[0].r;
    await db.exec("set role service_role");
    const saveCns=()=>db.query("select cns_save($1,$2,0,'{}',$3)",[org,JSON.stringify(rights),JSON.stringify([{entity:"job",key:"synthetic",after:{trip:"0001",code:"1068",amount:199,eligible:"2026-06-05T00:00:00Z",deadline:""}}])]);
    await saveCns();
    await expect(saveCns()).rejects.toMatchObject({code:"40001"});
    expect((await db.query("select cns_load('"+org+"')->'jobs'->'synthetic'->>'trip' trip")).rows).toEqual([{trip:"0001"}]);
    expect((await db.query("select cns_load('"+other+"')->'jobs' jobs")).rows).toEqual([{jobs:{}}]);
    const shared=(erpIssued:boolean)=>db.query("select cns_save($1,$2,1,'{}',$3)",[org,JSON.stringify(rights),
      JSON.stringify(["02","03"].map(trip=>({entity:"job",key:trip,after:{trip,code:"1068",cns:"CNS001",erpIssued}})))]);
    await expect(shared(false)).rejects.toMatchObject({code:"23505"});
    await shared(true);
    const addBatch=(rev:number,key:string)=>db.query("select cns_save($1,$2,$3,'{}',$4)",[org,JSON.stringify(rights),rev,JSON.stringify([{entity:"dispatch",key,after:{kind:"batch",hash:"same"}}])]);
    await addBatch(2,org);
    await expect(addBatch(3,other)).rejects.toMatchObject({code:"23505"});
    expect((await db.query("select cns_load('"+other+"')->'work' data")).rows).toEqual([{data:{}}]);
    expect((await db.query("select cns_load('"+org+"')->'work'->'"+org+"'->>'hash' h")).rows).toEqual([{h:"same"}]);
    expect((await db.query("select cns_load('"+org+"')->'jobs'->'03'->>'cns' cns")).rows).toEqual([{cns:"CNS001"}]);
    await db.exec("reset role");
    await db.exec(migration("20261227010000_cns_online_mail.sql"));
    await db.exec(migration("20261231100000_roadmap_mail_observability.sql"));
    const mailRead=JSON.stringify({op:"read",actor:reader});
    const mail=(await db.query<{value:Record<string,unknown>}>("select cns_online_mail($1,$2) value",[org,mailRead])).rows[0].value;
    expect(mail).toMatchObject({pending:false,queuedItems:0,lastSentAt:null,scheduleWindows:["09:00–09:30 IST","17:30–18:00 IST"]});
    await db.exec("set role authenticated");
    await denied("select cns_online_mail('"+org+"','"+mailRead+"')");
    await db.exec("reset role");
    await db.exec(migration("20270101180000_user_feature_access.sql"));
    await db.exec(migration("20270102100000_independent_erp_permission.sql"));
    await db.exec("set role authenticated; set request.jwt.claim.sub = '"+reader+"'");
    const flags={create:false,update:false,editCns:false,reconcileErp:true,exportReports:false};
    const featureGrant=async(reconcileErp:boolean)=>db.query("select team_feature_access($1,$2)",[org,JSON.stringify({op:"featureGrant",member:accountant,rights:{...flags,reconcileErp}})]);
    await featureGrant(true);
    await db.exec("set request.jwt.claim.sub = '"+accountant+"'");
    const erpRights=(await db.query<{r:unknown}>("select cns_rights($1) r",[org])).rows[0].r;
    expect(erpRights).toMatchObject({create:false,update:false,features:{reconcileErp:true}});
    await db.exec("set role service_role");
    const erpSave=(rev:number,source:string,r:unknown=erpRights)=>db.query("select cns_save($1,$2,$3,$4,'[]')",[org,JSON.stringify(r),rev,JSON.stringify({source})]);
    await erpSave(3,"IMP-06");
    await erpSave(4,"verify");
    await expect(erpSave(5,"IMP-01")).rejects.toMatchObject({code:"42501"});
    await expect(erpSave(5,"Individual")).rejects.toMatchObject({code:"42501"});
    await db.exec("set role authenticated; set request.jwt.claim.sub = '"+reader+"'");
    await featureGrant(false);
    await db.exec("set request.jwt.claim.sub = '"+accountant+"'");
    const offRights=(await db.query<{r:unknown}>("select cns_rights($1) r",[org])).rows[0].r;
    await db.exec("set role service_role");
    await expect(erpSave(5,"IMP-06",offRights)).rejects.toMatchObject({code:"42501"});
    await expect(erpSave(5,"verify")).rejects.toMatchObject({code:"42501"});
    await db.exec("reset role;update memberships set active=false;set role authenticated");
    await denied(lookup);
  } finally {await db.close();}
},120000);

