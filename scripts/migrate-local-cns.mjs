// Run locally on the user-owned project PC with Node 24.
// Default is read-only inventory. --apply requires a stopped local app, backup,
// authorized online Admin sign-in (password entered privately), or server-side credentials.
import {DatabaseSync,backup} from "node:sqlite";
import {resolve,dirname,join} from "node:path";
import {randomUUID} from "node:crypto";
import {existsSync,mkdirSync} from "node:fs";
import {createInterface} from "node:readline/promises";
const argv=process.argv.slice(2);
const apply=argv.includes("--apply");
const adminLogin=argv.includes("--admin");
const path=resolve(process.env.TLI_LOCAL_DB||"data/access/accounts.sqlite");
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
if(!existsSync(path))throw Error("Local CNS database not found. Run from the project folder.");
const db=new DatabaseSync(path,{readOnly:true});
const specs=[
 {entity:"batch",sql:"select version,actor,at,log from cns_batches order by version",convert:x=>({item:String(x.version),payload:{version:x.version,at:x.at,log:{...JSON.parse(x.log),migrationOriginalActor:x.actor}}})},
 {entity:"change",sql:"select version,entity,item,before_value,after_value from cns_changes order by version,entity,item",convert:x=>({item:JSON.stringify([x.version,x.entity,x.item]),payload:{version:x.version,entity:x.entity,item:x.item,before:JSON.parse(x.before_value??"null"),after:JSON.parse(x.after_value)}})},
 {entity:"evidence",sql:"select item,source,trip,version,payload from cns_evidence order by item",convert:x=>({item:x.item,payload:{...x,payload:JSON.parse(x.payload)}})},
 {entity:"requirement",sql:"select trip,customer,cns,amount_paise,eligible,deadline,payload,version from cns_requirements order by trip,customer",convert:x=>({item:JSON.stringify([x.trip.trim().toUpperCase(),x.customer.trim().toUpperCase()]),payload:{...x,item:JSON.stringify([x.trip.trim().toUpperCase(),x.customer.trim().toUpperCase()]),payload:JSON.parse(x.payload)}})}
];
const counts={};
try{
 if(apply){
   const dir=join(dirname(path),"private-migration-backups");
   mkdirSync(dir,{recursive:true});
   const file=join(dir,"accounts-before-cloud-"+new Date().toISOString().replace(/[:.]/g,"-")+"-"+randomUUID()+".sqlite");
   await backup(db,file);
   const copy=new DatabaseSync(file,{readOnly:true});
   try{if(copy.prepare("pragma integrity_check").get().integrity_check!=="ok")throw Error("Backup integrity check failed.");}
   finally{copy.close();}
   console.log("Verified local-only backup:",file);
 }
 db.exec("begin");
 if(db.prepare("pragma integrity_check").get().integrity_check!=="ok")throw Error("SQLite integrity check failed.");
 for(const s of specs)counts[s.entity]=Number(db.prepare("select count(*) n from cns_"+({batch:"batches",change:"changes",evidence:"evidence",requirement:"requirements"}[s.entity])).get().n);
 const totals=db.prepare("select count(*) total,sum(case when cns is not null then 1 else 0 end) created,sum(case when json_extract(payload,'$.erp')='Matched' and cns is not null then 1 else 0 end) matched from cns_requirements").get();
 console.log("Local snapshot counts:",counts,"CNS:",totals);
 if(!apply){console.log("Dry run only. No data uploaded. Stop the local app and back up its database before applying.");process.exitCode=0;}
 else{
  let organization=process.env.NEXT_PUBLIC_TLI_ORG_ID||process.env.TLI_ORG_ID;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL;
  let key=process.env.TLI_DB_SECRET||process.env.SUPABASE_SERVICE_ROLE_KEY;
  let actor=process.env.TLI_MIGRATION_ADMIN_ID;
  let accessToken;
  const run=process.env.TLI_MIGRATION_RUN_ID||randomUUID();
  if(!uuid.test(run)||!url||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url))
    throw Error("Set the approved cloud project URL. Never paste secrets in chat.");
  if(adminLogin){
    key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.SUPABASE_ANON_KEY;
    if(!key||key.startsWith("sb_secret_"))throw Error("Set the cloud publishable key, not a database secret.");
    const user=(process.env.TLI_MIGRATION_USERNAME||"").trim().toLowerCase();
    const pw=process.env.TLI_MIGRATION_PASSWORD;
    if(!user||!pw)throw Error("Enter your online Admin username and password privately using the documented PowerShell prompt.");
    const email=user.includes("@")?user:user+"@transystem.co.in";
    const login=await fetch(url+"/auth/v1/token?grant_type=password",{method:"POST",redirect:"error",headers:{apikey:key,"Content-Type":"application/json"},body:JSON.stringify({email,password:pw})});
    delete process.env.TLI_MIGRATION_PASSWORD;
    if(!login.ok)throw Error("Online Admin sign-in failed. No data transferred.");
    const token=await login.json();accessToken=token.access_token;actor=token.user?.id;
    if(!accessToken||!actor||!uuid.test(actor))throw Error("Online session unavailable.");
    const member=await fetch(url+"/rest/v1/memberships?select=org_id&role=eq.Admin&active=eq.true&user_id=eq."+encodeURIComponent(actor),{redirect:"error",headers:{apikey:key,Authorization:"Bearer "+accessToken}});
    if(!member.ok)throw Error("Could not verify online administrator membership.");
    const memberships=await member.json();
    const eligible=memberships.map(x=>x.org_id).filter(x=>uuid.test(x));
    if(organization&&!eligible.includes(organization)||!organization&&eligible.length!==1)throw Error("Select the verified cloud organization first.");
    organization=organization||eligible[0];
  }
  if(!organization||!uuid.test(organization)||!actor||!uuid.test(actor)||!key||(!adminLogin&&key.startsWith("sb_publishable_")))
    throw Error("Cloud organization, online Admin and approved credential are required.");
  console.log("Target:",url,"organization:",organization,"migration run:",run);
  const rl=createInterface({input:process.stdin,output:process.stdout});
  const answer=await rl.question("Confirm local app stopped, verified backup, and empty intended cloud workspace. Type MIGRATE: ");
  rl.close();
  if(answer!=="MIGRATE")throw Error("Cancelled; nothing uploaded.");
  const rpc=async command=>{
    const headers={apikey:key,"Content-Type":"application/json"};
    if(adminLogin)headers.Authorization="Bearer "+accessToken;
    else if(!key.startsWith("sb_secret_"))headers.Authorization="Bearer "+key;
    const res=await fetch(url+"/rest/v1/rpc/"+(adminLogin?"cns_local_migrate_admin":"cns_local_migrate"),{method:"POST",redirect:"error",headers,body:JSON.stringify({organization,command:{...command,run}})});
    if(!res.ok)throw Error("Migration RPC failed (HTTP "+res.status+"). Review private database logs; use the same run ID to resume. No automatic overwrite.");
    return await res.json();
  };
  const started=await rpc({op:"begin",actor,expected:counts});
  if(started.status!=="Complete"){
    for(const s of specs){
      let rows=[],bytes=0,sent=0;
      const flush=async()=>{if(!rows.length)return;await rpc({op:"put",rows});sent+=rows.length;rows=[];bytes=0;console.log(s.entity+": "+sent+"/"+counts[s.entity]);};
      for(const row of db.prepare(s.sql).iterate()){
        const entry={entity:s.entity,...s.convert(row)},size=Buffer.byteLength(JSON.stringify(entry));
        if(size>1400000)throw Error("A single local record exceeds migration size limits.");
        if(rows.length>=500||bytes+size>1400000)await flush();
        rows.push(entry);bytes+=size;
      }
      await flush();
    }
    const done=await rpc({op:"finalize"});
    if(done.status!=="Complete"||Object.keys(counts).some(k=>done.counts?.[k]!==counts[k]))throw Error("Migration result requires review.");
    console.log("Operational CNS snapshot committed atomically:",done.counts);
  }else console.log("This migration run was already completed. No data changed.");
 }
}finally{if(db.isTransaction)db.exec("rollback");db.close();}
