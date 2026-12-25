import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {z} from "zod";
import {initial,businessKey,type Job} from "./cns-model.ts";
import {billingSheets,matchedForBilling} from "./cns-reports.ts";

export const outlookSchema=`
create table if not exists outlook_config(id integer primary key, payload text not null, status text not null);
create table if not exists outlook_items(item text primary key, batch text not null, status text not null, at integer not null);
`;
const defaults={enabled:false,to:"",cc:"",subject:"TLI MSIL | ERP matched CNS",version:0,since:0,sender:""};
function read(db:DatabaseSync){
  const row=db.prepare("select * from outlook_config where id=1").get();
  return {config:row?JSON.parse(String(row.payload)) as typeof defaults:defaults,status:String(row?.status||"No submissions yet")};
}
function credentials(){
  const {TLI_GRAPH_TENANT_ID:tenant,TLI_GRAPH_CLIENT_ID:client,TLI_GRAPH_CLIENT_SECRET:secret,TLI_OUTLOOK_SENDER:sender}=process.env;
  const guid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if(tenant&&client&&secret&&sender&&guid.test(tenant)&&guid.test(client)&&z.string().email().safeParse(sender).success)
    return {tenant,client,secret,sender};
}
const addresses=(s:string)=>[...new Set(s.split(/[,;]+/).map(x=>x.trim().toLowerCase()).filter(Boolean))];
export function outlookSettings(db:DatabaseSync,input:Record<string,unknown>,actor:string,now:number){
  const {config,status}=read(db),auth=credentials();
  const view=(c:typeof defaults)=>({status:200,body:{...c,status,ready:!!auth,sender:auth?.sender||""}});
  if(input.op==="outlookRead")return view(config);
  if(input.version!==config.version)return {status:409,body:{error:"Settings changed. Reload before saving."}};
  const parsed=z.object({enabled:z.boolean(),to:z.string().max(1000),cc:z.string().max(1000),subject:z.string().trim().min(1).max(150).regex(/^[^\r\n]+$/)}).safeParse(input);
  if(!parsed.success)return {status:400,body:{error:"Check the subject and recipient fields."}};
  const {enabled,subject}=parsed.data,to=addresses(parsed.data.to),cc=addresses(parsed.data.cc).filter(x=>!to.includes(x));
  if((enabled&&(!auth||!to.length||input.sender!==auth.sender))||!z.array(z.string().email()).max(30).safeParse([...to,...cc]).success)
    return {status:400,body:{error:"Check Outlook setup and enter valid billing addresses (up to 30)."}};
  const next={enabled,subject,to:to.join(", "),cc:cc.join(", "),sender:auth?.sender||"",version:config.version+1,
    since:Number(db.prepare("select max(version) as v from cns_batches").get()?.v||0)};
  db.prepare("insert or replace into outlook_config values(1,?,?)").run(JSON.stringify(next),status);
  db.prepare("insert into events values(?,?,?,?)").run(now,actor,"Outlook configuration",enabled?"Enabled from revision "+next.since:"Disabled");
  return view(next);
}

export async function afterCnsCommit(result:{status:number;body:Record<string,unknown>},input:unknown){
  const cmd=input as {action?:string;op?:string}|undefined;
  if(cmd?.action!=="cns"||cmd.op==="export"||cmd.op==="dispatchCns"||result.status!==200||!result.body.state||!result.body.log)return;
  try{result.body.mailNotice=await deliverOutlook(join(process.cwd(),"data","access","accounts.sqlite"));}
  catch{result.body.mailNotice="Check Outlook status before sending manually.";}
}

export async function deliverOutlook(path:string,send:typeof fetch=fetch){
  const db=new DatabaseSync(path);
  try{
    db.exec("pragma busy_timeout=5000; begin immediate");
    const {config:c}=read(db);
    if(!c.enabled)return;
    const auth=credentials();
    if(!auth||auth.sender!==c.sender)return "Outlook paused. Check server credentials and confirm the sender.";
    // Only a transition from blank to issued after approval qualifies. Corrections alone never enroll old records.
    const created=new Set(db.prepare(`select distinct item from cns_changes where entity='job' and version>?
      and coalesce(json_extract(before_value,'$.cns'),'')='' and json_extract(after_value,'$.cns')<>''`).all(c.since).map(r=>String(r.item)));
    const batch=crypto.randomUUID(),jobs:Job[]=[];
    const claim=db.prepare("insert or ignore into outlook_items values(?,?,'Reserved',?)");
    for(const r of db.prepare("select payload from cns_requirements where version>? and cns is not null").all(c.since)){
      const j:Job=JSON.parse(String(r.payload));
      if(matchedForBilling(j)&&created.has(businessKey(j.trip,j.code))&&
        claim.run(JSON.stringify([j.trip,j.code,j.cns]),batch,Date.now()).changes)jobs.push(j);
    }
    if(!jobs.length)return;
    const settings=db.prepare("select after_value from cns_changes where entity='settings' order by version desc limit 1").get();
    const branch=settings?JSON.parse(String(settings.after_value)).branch:initial().settings.branch;
    db.exec("commit");
    let uncertain=false;
    function finish(status:string,retry=false){
      db.exec("begin immediate");
      if(retry)db.prepare("delete from outlook_items where batch=?").run(batch);
      else db.prepare("update outlook_items set status=? where batch=?").run(status,batch);
      db.prepare("update outlook_config set status=? where id=1").run(new Date().toISOString()+" · "+status);
      db.exec("commit");
      return status;
    }
    try{
      const {workbook}=await import("./cns-export.ts");
      const file=await (await workbook(billingSheets(jobs,branch),Date.now())).xlsx.writeBuffer();
      if(file.byteLength>2800000)return finish("Workbook too large for Outlook. Review and export manually.",true);
      const token=await send("https://login.microsoftonline.com/"+auth.tenant+"/oauth2/v2.0/token",{
        method:"POST",redirect:"error",signal:AbortSignal.timeout(12000),
        body:new URLSearchParams({client_id:auth.client,client_secret:auth.secret,grant_type:"client_credentials",scope:"https://graph.microsoft.com/.default"})});
      const value=token.ok&&(await token.json()).access_token;
      if(!value)throw new Error();
      const recipients=(s:string)=>addresses(s).map(address=>({emailAddress:{address}}));
      const body=JSON.stringify({message:{subject:c.subject,toRecipients:recipients(c.to),ccRecipients:recipients(c.cc),
        body:{contentType:"Text",content:"Attached are "+jobs.length+" newly created ERP-matched CNS records for billing."},
        attachments:[{"@odata.type":"#microsoft.graph.fileAttachment",name:"CNS-"+batch+".xlsx",
          contentType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",contentBytes:Buffer.from(file).toString("base64")}]}});
      if(read(db).config.version!==c.version)return finish("Outlook settings changed. Submission cancelled.",true);
      uncertain=true;
      const response=await send("https://graph.microsoft.com/v1.0/users/"+encodeURIComponent(c.sender)+"/sendMail",{
        method:"POST",redirect:"error",signal:AbortSignal.timeout(20000),headers:{Authorization:"Bearer "+value,"Content-Type":"application/json"},body});
      if(response.status===202)return finish("Outlook accepted "+jobs.length+" CNS records for sending.");
      if(response.status>=400&&response.status<500&&response.status!==408)return finish("Outlook rejected the request ("+response.status+"). Check setup and reconcile again.",true);
      throw new Error();
    }catch{
      return uncertain?finish("Outlook submission uncertain. Check Sent Items before manual delivery."):finish("Outlook preparation failed. Check configuration and reconcile again.",true);
    }
  }finally{db.close();}
}
