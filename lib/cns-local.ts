import {createHash} from "node:crypto";
import {hashInput,monthlyRequest} from "./monthly-command.ts";
import {historyAction,dispatchArchive} from "./dispatch-history-local.ts";
import {outlookSchema,outlookSettings} from "./cns-outlook.ts";
import {DatabaseSync} from "node:sqlite";
import {existsSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {allowed,Invalid,runCns,type Command} from "./cns-command.ts";
import {businessKey,dateValid,initial,type Job} from "./cns-model.ts";
import type {DispatchRecord,TripLinks} from "./types.ts";
import type {User} from "./permissions.ts";

// Additive pilot migration 20261218140000, run inside the existing access database.
export const cnsSchema=String.raw`
${outlookSchema}
create table if not exists msil_grants(
 email text primary key references accounts(email), can_create integer not null, can_update integer not null);
create table if not exists cns_batches(
 version integer primary key, actor text not null references accounts(email), at text not null, log text not null);
create table if not exists cns_changes(
 version integer references cns_batches(version), entity text not null, item text not null, before_value text, after_value text not null,
 primary key(version,entity,item));
create index if not exists cns_change_item on cns_changes(entity,item,version);
create table if not exists cns_evidence(
 item text primary key, source text not null, trip text not null, payload text not null, version integer references cns_batches(version));
create index if not exists cns_trip on cns_evidence(trip,source);
create unique index if not exists dispatch_active_vin on cns_evidence(source,upper(trim(json_extract(payload,'$.fields.vin'))))
 where source in ('IMP-01','IMP-02') and json_extract(payload,'$.meta.id') is not null
 and coalesce(json_extract(payload,'$.meta.hold'),0)=0 and coalesce(json_extract(payload,'$.meta.removed'),0)=0;
create index if not exists dispatch_period on cns_evidence(source,json_extract(payload,'$.meta.period'));
create table if not exists cns_requirements(
 trip text not null, customer text not null, cns text, amount_paise integer, eligible text, deadline text,
 payload text not null, version integer references cns_batches(version),primary key(trip,customer));
create unique index if not exists cns_manual_numbers on cns_requirements(cns)
 where cns is not null and coalesce(json_extract(payload,'$.erpIssued'),0)<>1;
drop index if exists cns_numbers;
create index if not exists cns_due on cns_requirements(deadline) where cns is null;
`;
function hasTable(db:DatabaseSync,name:string){
  return !!db.prepare("select 1 from sqlite_master where type='table' and name=?").get(name);
}

function lookup(db:DatabaseSync,origin:string,trip:string,rows:DispatchRecord[]):TripLinks{
  const records:DispatchRecord[]=[];
  const keys=["Trip No","Load No","VIN_Number","Carrier_No","Invoice_Date","Dispatch_Date","Dealer_Name",
    "Destination_City","Exclusive Group","Engine No","Sales_Model","Consigner","CNS_Number"];
  for(const r of rows){
    if(r.id<0||r.cluster!==origin||String(r["Trip No"]??"").trim().toUpperCase()!==trip)continue;
    const record:DispatchRecord={id:r.id,cluster:r.cluster};
    for(const key of keys)if(r[key]!==undefined)record[key]=r[key];
    records.push(record);
  }
  const matches:TripLinks["matches"]=[];
  if(hasTable(db,"msil_reports")){
    const reports=db.prepare("select id,scope,payload from msil_reports where id in (select max(id) from msil_reports where status='Approved' and json_extract(payload,'$.category')='trips' group by scope)").all();
    const work=hasTable(db,"trip_work")?db.prepare("select payload from trip_work where scope=? and trip=? order by revision desc limit 1"):null;
    for(const report of reports){
      const source=JSON.parse(String(report.payload));
      if(source.company!==(origin==="BID"?"BANGALORE-E":"BNGR"))continue;
      for(const row of source.rows){
        if(String(row.key).trim().toUpperCase()!==trip)continue;
        const prior=work?.get(String(report.scope),row.key);
        matches.push({id:Number(report.id),values:row.values,work:prior?JSON.parse(String(prior.payload)):undefined});
      }
    }
  }
  return {records,matches};
}

function history(db:DatabaseSync,root:string,python:boolean){
  const file=join(root,"..","operations.json");
  const data:DispatchRecord[]=!python&&existsSync(file)?JSON.parse(readFileSync(file,"utf8")).records:[];
  const path=join(root,"..","..","operations.db");
  if(python&&existsSync(path)){
    const legacy=new DatabaseSync(path,{readOnly:true});
    try{
      for(const row of legacy.prepare("select id,cluster,data from records").all())
        data.push({...JSON.parse(String(row.data)),id:row.id,cluster:row.cluster});
    }finally{legacy.close();}
  }
  if(!hasTable(db,"trip_work"))return data;
  for(const row of db.prepare("select scope,payload from trip_work join (select scope,trip,max(revision) revision from trip_work group by scope,trip) using(scope,trip,revision)").all()){
    const w=JSON.parse(String(row.payload));
    for(const number of [w.cns,w.extra])if(number)data.push({id:-1,cluster:String(row.scope).includes("BANGALORE-E")?"BID":"TVPB","Trip No":w.key,CNS_Number:number});
  }
  return data;
}
export function cnsAction(db:DatabaseSync,user:User,input:Record<string,unknown>,now:number,root:string,python:boolean){
  if(["historyRead","historyFile","historyAdd","historyRemove"].includes(String(input.op)))return historyAction(db,user,input,root,now);
  const grants=db.prepare("select can_create,can_update from msil_grants where email=?").get(user.email);
  if(input.op==="outlookRead"||input.op==="outlookSave"||input.op==="outlookSend"){
    if(user.role!=="Admin")return {status:403,body:{error:"Administrator access required."}};
    return outlookSettings(db,input,user.email,now);
  }
  const rights={role:user.role,actor:user.email,create:!!grants?.can_create,update:!!grants?.can_update};
  if(!allowed(rights))return {status:403,body:{error:"Access denied."}};
  if(input.op==="team"||input.op==="grant"){
    if(user.role!=="Admin")return {status:403,body:{error:"Administrator access required."}};
    if(input.op==="grant"){
      const member=input.member,flags=input.rights as Record<string,unknown>|undefined;
      if(typeof member!=="string"||typeof flags?.create!=="boolean"||typeof flags?.update!=="boolean"||
        !db.prepare("select 1 from accounts where email=? and role='Operations' and disabled=0").get(member))
        return {status:400,body:{error:"Choose an active Operations user and valid permissions."}};
      const before=db.prepare("select can_create,can_update from msil_grants where email=?").get(member);
      db.prepare("insert into msil_grants values(?,?,?) on conflict(email) do update set can_create=excluded.can_create,can_update=excluded.can_update")
        .run(member,Number(flags.create),Number(flags.update));
      db.prepare("insert into events values(?,?,?,?)").run(now,user.email,"CNS import permissions",
        JSON.stringify({member,before:before??null,create:flags.create,update:flags.update}));
    }
    const operators=db.prepare("select email as member,coalesce(username,email) as name,can_create,can_update from accounts left join local_logins using(email) left join msil_grants using(email) where role='Operations' and disabled=0 order by name").all()
      .map(r=>({member:r.member,name:r.name,create:!!r.can_create,update:!!r.can_update}));
    return {status:200,body:{operators}};
  }
  if(input.op==="links"){
    const trip=typeof input.trip==="string"?input.trip.trim().toUpperCase():"";
    if(user.role==="Accounting")return {status:403,body:{error:"Historical lookup unavailable for this role."}};
    if(!trip||trip.length>90||(input.origin!=="BID"&&input.origin!=="TVPB"))return {status:400,body:{error:"Select a trip and origin."}};
    return {status:200,body:lookup(db,input.origin,trip,history(db,root,python))};
  }
  // The same audit-based clock as the online dashboard. Read-only, limited to two IST calendar days.
  if(input.op==="recordedActivity"){
    const {from,to}=input;
    if(typeof from!=="string"||typeof to!=="string"||!dateValid(from)||!dateValid(to)||from>to||Date.parse(to)-Date.parse(from)>86400000)
      return {status:400,body:{error:"Invalid recorded activity dates."}};
    const start=new Date(from+"T00:00:00+05:30").toISOString();
    const end=new Date(Date.parse(to+"T00:00:00+05:30")+86400000).toISOString();
    const rows=db.prepare(`select r.payload,b.at as recordedAt
      from cns_batches b join cns_changes c using(version)
      join cns_requirements r on r.trip=json_extract(c.after_value,'$.trip') and r.customer=json_extract(c.after_value,'$.code')
      where b.at>=? and b.at<? and c.entity='job'
        and json_extract(b.log,'$.source') in ('IMP-06','Individual','Admin correction','dispatchCns')
        and (coalesce(json_extract(c.before_value,'$.cns'),'')='' or coalesce(json_extract(c.before_value,'$.created'),'')='')
        and coalesce(json_extract(c.after_value,'$.cns'),'')<>'' and coalesce(json_extract(c.after_value,'$.created'),'')<>''
        and json_extract(c.after_value,'$.active')=1 and json_extract(r.payload,'$.active')=1
        and coalesce(json_extract(r.payload,'$.cns'),'')<>'' and coalesce(json_extract(r.payload,'$.created'),'')<>''
      order by b.at,b.version`).all(start,end);
    const seen=new Set<string>();
    const activity=rows.flatMap(row=>{
      const j=JSON.parse(String(row.payload)) as Job,k=businessKey(j.trip,j.code);
      if(seen.has(k))return [];
      seen.add(k);
      return [{trip:j.trip,code:j.code,origin:j.origin,cns:j.cns,created:j.created,time:j.time,active:j.active,recordedAt:String(row.recordedAt)}];
    });
    return {status:200,body:activity};
  }
  if(input.op==="history"){
    const rows=db.prepare("select before_value,after_value,log from cns_changes join cns_batches using(version) where entity in ('source','job','dispatch') and item not glob 'ops:*' and item=? order by version desc").all(String(input.key));
    return {status:200,body:{events:rows.map(row=>({before:JSON.parse(String(row.before_value)),after:JSON.parse(String(row.after_value)),log:JSON.parse(String(row.log))}))}};
  }
  const s=initial();
  s.organization="Local TLI";
  // Keep retired tracker entries in the audit database, outside the CNS workspace.
  s.work=Object.fromEntries(db.prepare("select item,after_value from cns_changes where entity='dispatch' and (item,version) in (select item,max(version) from cns_changes where entity='dispatch' and item not glob 'ops:*' group by item)").all().map(row=>[String(row.item),JSON.parse(String(row.after_value))]));
  const config=db.prepare("select after_value from cns_changes where entity='settings' order by version desc limit 1").get();
  if(config)s.settings=JSON.parse(String(config.after_value));
  if(input.op==="dispatchArchive")return {status:200,body:{rows:dispatchArchive(db,root,s.settings)}};
  for(const row of db.prepare("select item,payload from cns_evidence").all())s.rows[String(row.item)]=JSON.parse(String(row.payload));
  for(const row of db.prepare("select payload from cns_requirements").all()){
    const j=JSON.parse(String(row.payload));s.jobs[businessKey(j.trip,j.code)]=j;
  }
  const logs=db.prepare("select version,log from cns_batches order by version desc limit 200").all();
  s.version=Number(logs[0]?.version??0);
  s.logs=logs.map(row=>JSON.parse(String(row.log)));
  if(input.op==="read")return {status:200,body:{state:s,rights}};
  try{
    const cmd=input as Command;
    const hash=monthlyRequest(cmd)?createHash("sha256").update(hashInput(cmd)).digest("hex"):"";
    const archive=cmd.op==="dispatchCns"||monthlyRequest(cmd)?dispatchArchive(db,root,s.settings):[];
    const result=runCns(s,cmd,rights,now,["export","dispatchFill"].includes(String(input.op))?[]:history(db,root,python),hash,archive);
    const {changes,log,state}=result;
    if(input.op==="preview")return {status:200,body:{log,changes:changes.slice(0,100),total:changes.length,proposals:result.proposals}};
    if(monthlyRequest(cmd)&&!changes.length)return {status:409,body:{error:"Already imported. No new records."}};
    db.prepare("insert into cns_batches values(?,?,?,?)").run(state.version,user.email,log.at,JSON.stringify(log));
    const audit=db.prepare("insert into cns_changes values(?,?,?,?,?)");
    const evidence=db.prepare("insert into cns_evidence values(?,?,?,?,?) on conflict(item) do update set trip=excluded.trip,source=excluded.source,payload=excluded.payload,version=excluded.version");
    const jobs=db.prepare("insert into cns_requirements values(?,?,?,?,?,?,?,?) on conflict(trip,customer) do update set cns=excluded.cns,amount_paise=excluded.amount_paise,eligible=excluded.eligible,deadline=excluded.deadline,payload=excluded.payload,version=excluded.version");
    for(const c of changes){
      const json=JSON.stringify(c.after);
      audit.run(state.version,c.entity,c.key,JSON.stringify(c.before),json);
      if(c.entity==="job"){
        const j=c.after as Job;
        jobs.run(j.trip,j.code,j.cns||null,j.amount,j.eligible||null,j.deadline||null,json,state.version);
      }
      if(c.entity==="source"){
        const e=state.rows[c.key];
        evidence.run(c.key,e.source,e.fields.trip,json,state.version);
      }
    }
    db.prepare("insert into events values(?,?,?,?)").run(now,user.email,"CNS "+log.source,"Revision "+state.version);
    return {status:200,body:{state,log,rights}};
  }catch(e){
    if(e instanceof Invalid||e instanceof TypeError)return {status:e instanceof Invalid&&e.message==="Access denied."?403:400,body:{error:e instanceof Invalid?e.message:"Check the CNS input."}};
    throw e;
  }
}

