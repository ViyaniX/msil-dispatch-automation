import {join} from "node:path";
import {existsSync,statSync,readFileSync,writeFileSync,renameSync,unlinkSync} from "node:fs";
import {createHash} from "node:crypto";
import {cloudReady,cloudReceipt,draftName,dueDay,publishDraft,publishManual} from "./cns-cloud-mail.ts";
import {DatabaseSync} from "node:sqlite";
import {z} from "zod";
import {businessKey,expectedConsignor,istDay,displayDate,type Job} from "./cns-model.ts";
import {sharedCnsSheets,matchedForBilling} from "./cns-reports.ts";

export const outlookSchema=`
create table if not exists outlook_config(id integer primary key, payload text not null, status text not null);
create table if not exists outlook_items(item text primary key, batch text not null, status text not null, at integer not null);
create table if not exists outlook_stage(id integer primary key, batch text not null, manual integer not null, version integer not null, fingerprint text not null);
`;
const defaults={enabled:false,to:"",cc:"",subject:"TLI – MSIL | CNS Creation Report",version:0,since:0,sender:""};
function read(db:DatabaseSync){
  const row=db.prepare("select * from outlook_config where id=1").get();
  return {config:row?JSON.parse(String(row.payload)) as typeof defaults:defaults,status:String(row?.status||"No submissions yet")};
}
function credentials(){
  const folder=process.env.TLI_MAIL_QUEUE_DIR,senderAddress=process.env.TLI_OUTLOOK_SENDER;
  if(folder){if(senderAddress&&z.string().email().safeParse(senderAddress).success&&["Pending","Sent","Failed"].every(n=>{try{return statSync(join(folder,n)).isDirectory();}catch{return false;}}))return {folder,sender:senderAddress,tenant:"",client:"",secret:""};return;}
  const {TLI_GRAPH_TENANT_ID:tenant,TLI_GRAPH_CLIENT_ID:client,TLI_GRAPH_CLIENT_SECRET:secret,TLI_OUTLOOK_SENDER:sender}=process.env;
  const guid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  if(tenant&&client&&secret&&sender&&guid.test(tenant)&&guid.test(client)&&z.string().email().safeParse(sender).success)
    return {tenant,client,secret,sender,folder:undefined};
}
const addresses=(s:string)=>[...new Set(s.split(/[,;]+/).map(x=>x.trim().toLowerCase()).filter(Boolean))];
export function outlookSettings(db:DatabaseSync,input:Record<string,unknown>,actor:string,now:number){
  const {config,status}=read(db),auth=credentials();
  const view=(c:typeof defaults)=>({status:200,body:{...c,subject:defaults.subject,status,ready:!!auth,cloudQueue:cloudReady(auth?.folder),autoReady:!!auth&&(!auth.folder||cloudReady(auth.folder)),sender:auth?.sender||""}});
  if(input.op==="outlookRead")return view(config);
  if(input.op==="outlookSend"){
    if(input.version!==config.version||!auth||auth.sender!==config.sender||!addresses(config.to).length)return {status:400,body:{error:"Save valid Outlook settings before sending."}};
    return {status:200,body:{manualMail:true,version:config.version}};
  }
  if(input.version!==config.version)return {status:409,body:{error:"Settings changed. Reload before saving."}};
  const parsed=z.object({enabled:z.boolean(),to:z.string().max(1000),cc:z.string().max(1000),subject:z.string().trim().min(1).max(150).regex(/^[^\r\n]+$/)}).safeParse(input);
  if(!parsed.success)return {status:400,body:{error:"Check the subject and recipient fields."}};
  const {enabled}=parsed.data,to=addresses(parsed.data.to),cc=addresses(parsed.data.cc).filter(x=>!to.includes(x));
  if(enabled&&auth?.folder&&!cloudReady(auth.folder))return {status:400,body:{error:"Complete the scheduled cloud flow setup before enabling Auto Mail."}};
  if((enabled&&(!auth||!to.length||input.sender!==auth.sender))||!z.array(z.string().email()).max(30).safeParse([...to,...cc]).success)
    return {status:400,body:{error:"Check Outlook setup and enter valid billing addresses (up to 30)."}};
  const next={enabled,subject:defaults.subject,to:to.join(", "),cc:cc.join(", "),sender:auth?.sender||"",version:config.version+1,
    since:config.version?config.since:Number(db.prepare("select max(version) as v from cns_batches").get()?.v||0)};
  db.prepare("insert or replace into outlook_config values(1,?,?)").run(JSON.stringify(next),status);
  db.prepare("insert into events values(?,?,?,?)").run(now,actor,"Outlook configuration",enabled?"Enabled from revision "+next.since:"Disabled");
  return view(next);
}

const databasePath=()=>join(process.cwd(),"data","access","accounts.sqlite");
let preparation:Promise<unknown>=Promise.resolve();
function prepareSerial(path:string,manual=false,version?:number){
  const task=preparation.then(()=>prepareCloud(path,manual,version));
  preparation=task.catch(()=>undefined);
  return task;
}
export async function afterCnsCommit(result:{status:number;body:Record<string,unknown>},input:unknown){
  const cmd=input as {action?:string;op?:string}|undefined;
  if(cmd?.action!=="cns"||result.status!==200)return;
  const requested=cmd.op==="outlookSend"&&result.body.manualMail===true;
  if(requested){
    try{result.body.mailNotice=await deliverOutlook(databasePath(),fetch,true,Number(result.body.version));}
    catch{result.body.mailNotice="Check Outlook status before retrying.";}
    delete result.body.manualMail;return;
  }
  if(cloudReady(credentials()?.folder)&&!["preview","export","history","links","team","dispatchArchive"].includes(cmd.op||"")){
    try{
      await prepareSerial(databasePath());
      if(cmd.op==="outlookRead"||cmd.op==="outlookSave"){
        const db=new DatabaseSync(databasePath());
        try{result.body.status=read(db).status;}finally{db.close();}
      }
    }catch{
      if(cmd.op==="outlookRead"||cmd.op==="outlookSave")result.body.status="Cloud draft preparation failed. Check OneDrive and retry.";
      else result.body.mailNotice="CNS saved, but automatic mail preparation failed. Check Outlook setup.";
    }
  }
}

// One locally prepared draft; a serial cloud flow claims each batch ID once before sending.
// The cloud archives the exact claimed payload. The ledger records only the item keys in that
// receipt, not keys added to a newer draft while OneDrive was syncing.
async function prepareCloud(path:string,manual:boolean,version?:number){
  const auth=credentials();
  if(!auth?.folder||!cloudReady(auth.folder))return "Cloud scheduler setup is incomplete.";
  const root=auth.folder,db=new DatabaseSync(path);
  const now=Date.now();
  const setStatus=(status:string)=>db.prepare("update outlook_config set status=? where id=1").run(new Date().toISOString()+" · "+status);
  try{
    db.exec("pragma busy_timeout=5000");
    const {config:c}=read(db);
    if(manual&&version!==c.version)return "Settings changed. Reload before sending.";
    if(!c.version)return "Save valid Outlook settings first.";
    // Legacy manual queue outcomes must still be honored after migrating to cloud scheduling.
    for(const row of db.prepare("select distinct batch from outlook_items where status in ('Queued','Reserved')").all()){
      const name="MSIL_CNS_"+String(row.batch)+".json";
      if(existsSync(join(root,"Sent",name)))db.prepare("update outlook_items set status='Sent' where batch=?").run(row.batch);
      else if(existsSync(join(root,"Failed",name)))db.prepare("update outlook_items set status='Review required' where batch=?").run(row.batch);
    }
    let stage=db.prepare("select * from outlook_stage where id=1").get();
    if(stage){
      const receipt=cloudReceipt(root,String(stage.batch));
      if(receipt==="Processing"){
        const queued=existsSync(join(root,"Pending","MSIL_CNS_"+String(stage.batch)+".json"));
        setStatus(queued?"Mail queued · waiting for OneDrive and Outlook":"Cloud delivery in progress. Check flow history.");
        return "Cloud delivery already queued or in progress. Check flow history before retrying.";
      }
      if(receipt){
        db.exec("begin immediate");
        try{
          const mark=db.prepare("insert or ignore into outlook_items values(?,?,?,?)");
          for(const key of receipt.itemKeys)mark.run(key,stage.batch,receipt.status,now);
          db.prepare("delete from outlook_stage where id=1").run();
          setStatus(receipt.status+" · "+receipt.itemKeys.length+" CNS");db.exec("commit");
        }catch(e){db.exec("rollback");throw e;}
        stage=undefined;
      }
    }
    const valid=auth.sender===c.sender&&!!addresses(c.to).length;
    const requested=valid&&(manual||!!(stage?.manual&&stage.version===c.version));
    const created=new Set(db.prepare(`select distinct item from cns_changes where entity='job' and version>?
      and coalesce(json_extract(before_value,'$.cns'),'')='' and json_extract(after_value,'$.cns')<>''`).all(c.since).map(r=>String(r.item)));
    const reported=new Set(db.prepare("select item from outlook_items").all().map(r=>String(r.item)));
    const all:Job[]=db.prepare("select payload from cns_requirements where cns is not null order by trip,customer").all()
      .map(r=>JSON.parse(String(r.payload)) as Job).filter(matchedForBilling);
    const key=(j:Job)=>JSON.stringify([j.trip,j.code,j.cns]);
    const eligible=new Set(db.prepare("select payload from cns_requirements where version>? and cns is not null").all(c.since).map(r=>key(JSON.parse(String(r.payload)))));
    const jobs=all.filter(j=>eligible.has(key(j))&&created.has(businessKey(j.trip,j.code))&&!reported.has(key(j)));
    const batch=String(stage?.batch||crypto.randomUUID());
    const makeFingerprint=(isManual:boolean)=>createHash("sha256").update(JSON.stringify([c.version,isManual,istDay(now),jobs,all])).digest("hex");
    const fingerprint=makeFingerprint(requested);
    const current=join(root,"Scheduled",draftName);
    if(!requested&&stage?.fingerprint===fingerprint&&existsSync(current))
      return jobs.length?"Draft prepared for the scheduled flow.":"No new eligible CNS to send.";
    // Reuse only a locally prepared snapshot with identical revision, date and
    // record fingerprint. No extra workbook generation if already prepared.
    let cached:{Name:string;ContentBytes:string}[]|undefined;
    if(requested&&stage?.fingerprint===makeFingerprint(false)&&existsSync(current)){
      try{
        const saved=JSON.parse(readFileSync(current,"utf8"));
        if(saved.batchId===batch&&JSON.stringify(saved.itemKeys)===JSON.stringify(jobs.map(key))&&
           Array.isArray(saved.attachments)&&saved.attachments.length&&saved.attachments.every((a:{Name?:unknown;ContentBytes?:unknown})=>typeof a.Name==="string"&&typeof a.ContentBytes==="string"&&a.ContentBytes.length>0))cached=saved.attachments;
      }catch{/* A missing or malformed cache is rebuilt below. */}
    }
    if(!stage)db.prepare("insert into outlook_stage values(1,?,?,?,?)").run(batch,Number(requested&&jobs.length>0),c.version,"");
    else db.prepare("update outlook_stage set manual=?,version=?,fingerprint='' where id=1").run(Number(requested&&jobs.length>0),c.version);
    // First publish a non-sendable snapshot; a failed rebuild must not leave outdated data eligible.
    const inactive={batchId:batch,enabled:false,manual:false,dueDate:dueDay(now),itemKeys:[],to:"",cc:"",subject:"",body:"",attachments:[]};
    publishDraft(root,inactive);
    if(valid&&jobs.length&&(c.enabled||requested)){
      const today=istDay(now),month=today.slice(0,7);
      const year=Number(today.slice(0,4))-(Number(today.slice(5,7))<4?1:0);
      const monthly=all.filter(j=>j.created.startsWith(month)),fiscal=all.filter(j=>j.created>=year+"-04-01"&&j.created<(year+1)+"-04-01");
      const scopes=[...new Set([month,...jobs.map(j=>j.created.slice(0,7))])];
      const reports=[...scopes.map(m=>({name:"MSIL_CNS_"+m+".xlsx",items:all.filter(j=>j.created.startsWith(m))})),
        {name:"MSIL_CNS_FY_"+year+"-"+(year+1)+".xlsx",items:fiscal}];
      let attachments=cached&&cached.length===reports.length&&cached.every((a,i)=>a.Name===reports[i].name)?cached:undefined;
      if(!attachments){
        const {workbook}=await import("./cns-export.ts");
        attachments=await Promise.all(reports.map(async report=>{
          const file=await (await workbook(sharedCnsSheets(report.items),now,true)).xlsx.writeBuffer();
          return {Name:report.name,ContentBytes:Buffer.from(file).toString("base64")};
        }));
      }
      if(read(db).config.version!==c.version)return "Settings changed. Draft will refresh on the next request.";
      if(cloudReceipt(root,batch))return "Cloud already claimed this batch. Check its delivery result.";
      const payload={batchId:batch,enabled:c.enabled,manual:requested,dueDate:dueDay(now),itemKeys:jobs.map(key),
        to:addresses(c.to).join(";"),cc:addresses(c.cc).join(";"),
        subject:"TLI – MSIL | CNS Creation Report | "+displayDate(today)+" | "+jobs.length+" New CNS",
        body:reportHtml(jobs,monthly,fiscal,today),attachments};
      if(Buffer.byteLength(JSON.stringify(payload))>45000000){setStatus("Cloud draft too large. Export manually.");return "Cloud draft too large. Export manually.";}
      if(requested){
        if(!publishManual(root,payload))return "This batch is already queued or claimed. Check its delivery result.";
      }else publishDraft(root,payload);
    }
    db.prepare("update outlook_stage set fingerprint=? where id=1").run(fingerprint);
    const status=!valid?"Cloud delivery paused. Check saved sender and recipients.":jobs.length?(requested?"Manual delivery queued directly · "+jobs.length+" CNS":c.enabled?"Auto draft prepared · "+jobs.length+" CNS":"Auto Mail OFF · "+jobs.length+" CNS awaiting manual delivery"):"No new eligible CNS";
    setStatus(status);
    return status;
  }catch(e){setStatus("Cloud draft preparation failed. Check OneDrive and Outlook status.");throw e;}
  finally{db.close();}
}

export async function deliverOutlook(path:string,send:typeof fetch=fetch,manual=false,version?:number){
  if(cloudReady(credentials()?.folder))return prepareSerial(path,manual,version);
  if(process.env.TLI_MAIL_CLOUD_SCHEDULER==="1"&&process.env.TLI_MAIL_QUEUE_DIR)return "Cloud scheduler setup incomplete. Check required OneDrive folders.";
  const db=new DatabaseSync(path);
  try{
    db.exec("pragma busy_timeout=5000; begin immediate");
    const {config:c}=read(db);
    if(!manual){
      if(!c.enabled)return;
      const now=Date.now(),day=istDay(now),ist=new Date(now+19800000),minutes=ist.getUTCHours()*60+ist.getUTCMinutes();
      if(minutes<1050||minutes>=1080)return;
      const start=Date.parse(day+"T00:00:00+05:30");
      if(db.prepare("select 1 from outlook_items where at>=? and status not in ('Review required') limit 1").get(start))return;
    }
    if(manual&&version!==c.version)return "Settings changed. Reload before sending.";
    const auth=credentials();
    if(!auth||auth.sender!==c.sender||!addresses(c.to).length)return "Outlook paused. Check server credentials and confirm the sender.";
    if(auth.folder){
      for(const row of db.prepare("select distinct batch from outlook_items where status in (\'Queued\',\'Reserved\')").all()){
        const id=String(row.batch),name="MSIL_CNS_"+id+".json";
        if(existsSync(join(auth.folder,"Sent",name)))db.prepare("update outlook_items set status=\'Sent\' where batch=?").run(id);
        else if(existsSync(join(auth.folder,"Failed",name)))db.prepare("update outlook_items set status=\'Review required\' where batch=?").run(id);
      }
    }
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
    if(!jobs.length){db.exec("commit");return manual?"No new eligible CNS to send.":undefined;}
    const all:Job[]=db.prepare("select payload from cns_requirements where cns is not null").all().map(r=>JSON.parse(String(r.payload)) as Job).filter(matchedForBilling);
    const today=istDay(Date.now()),month=today.slice(0,7);
    const year=Number(today.slice(0,4))-(Number(today.slice(5,7))<4?1:0);
    const monthly=all.filter(j=>j.created.startsWith(month));
    const fiscal=all.filter(j=>j.created>=year+"-04-01"&&j.created<(year+1)+"-04-01");
    db.exec("commit");
    let uncertain=false,stage="Excel attachment generation";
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
      const scopes=[...new Set([month,...jobs.map(j=>j.created.slice(0,7))])];
      const reports=[...scopes.map(m=>({name:"MSIL_CNS_"+m+".xlsx",items:all.filter(j=>j.created.startsWith(m))})),{name:"MSIL_CNS_FY_"+year+"-"+(year+1)+".xlsx",items:fiscal}];
      const attachments=await Promise.all(reports.map(async report=>{
        const file=await (await workbook(sharedCnsSheets(report.items,report.name.includes("_FY_")?Array.from({length:12},(_,i)=>new Date(Date.UTC(year,3+i,1)).toISOString().slice(0,7)):[report.name.slice(9,16)]),Date.now(),true)).xlsx.writeBuffer();
        return {"@odata.type":"#microsoft.graph.fileAttachment",name:report.name,contentType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",contentBytes:Buffer.from(file).toString("base64")};
      }));
      if(auth.folder){
        stage="OneDrive queue preparation";
        const subject="TLI – MSIL | CNS Creation Report | "+displayDate(today)+" | "+jobs.length+" New CNS",html=reportHtml(jobs,monthly,fiscal,today);
        const payload=JSON.stringify({batchId:batch,to:addresses(c.to).join(";"),cc:addresses(c.cc).join(";"),subject,body:html,bodyHtml:html,htmlBody:html,attachments:attachments.map(a=>({Name:a.name,ContentBytes:a.contentBytes}))});
        if(Buffer.byteLength(payload)>45000000)return finish("Queue file too large. Export manually.",true);
        if(read(db).config.version!==c.version)return finish("Settings changed. Submission cancelled.",true);
        const name="MSIL_CNS_"+batch+".json",temp=join(auth.folder,name+".tmp");
        try{writeFileSync(temp,payload,{flag:"wx"});renameSync(temp,join(auth.folder,"Pending",name));uncertain=true;}catch(e){try{unlinkSync(temp);}catch{}throw e;}
        finish("Queued",false);
        return "Queued "+jobs.length+" CNS records for Power Automate. Check flow history for delivery.";
      }
      if(attachments.reduce((n,a)=>n+a.contentBytes.length,0)>3700000)return finish("Reports too large for Outlook. Review and export manually.",true);
      stage="Microsoft Graph authentication";
      const token=await send("https://login.microsoftonline.com/"+auth.tenant+"/oauth2/v2.0/token",{
        method:"POST",redirect:"error",signal:AbortSignal.timeout(12000),
        body:new URLSearchParams({client_id:auth.client,client_secret:auth.secret,grant_type:"client_credentials",scope:"https://graph.microsoft.com/.default"})});
      const tokenData=await token.json().catch(()=>({}));
      const value=token.ok&&tokenData.access_token;
      if(!value){const code=String(tokenData.error_codes?.[0]??tokenData.error??"unknown").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,80);return finish("Microsoft Graph authentication failed (HTTP "+token.status+", "+code+"). Check tenant, client ID and secret VALUE.",true);}
      stage="Email body preparation";
      const recipients=(s:string)=>addresses(s).map(address=>({emailAddress:{address}}));
      const body=JSON.stringify({message:{subject:"TLI – MSIL | CNS Creation Report | "+displayDate(today)+" | "+jobs.length+" New CNS",toRecipients:recipients(c.to),ccRecipients:recipients(c.cc),
        body:{contentType:"HTML",content:reportHtml(jobs,monthly,fiscal,today)},attachments}});
      if(read(db).config.version!==c.version)return finish("Outlook settings changed. Submission cancelled.",true);
      uncertain=true;
      const response=await send("https://graph.microsoft.com/v1.0/users/"+encodeURIComponent(c.sender)+"/sendMail",{
        method:"POST",redirect:"error",signal:AbortSignal.timeout(20000),headers:{Authorization:"Bearer "+value,"Content-Type":"application/json"},body});
      if(response.status===202)return finish("Outlook accepted "+jobs.length+" CNS records for sending.");
      if(response.status>=400&&response.status<500&&response.status!==408){const detail=await response.json().catch(()=>({}));const code=String(detail.error?.code??"unknown").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,80);return finish("Outlook rejected submission (HTTP "+response.status+", "+code+"). Check Mail.Send application permission, admin consent and sender mailbox.",true);}
      throw new Error();
    }catch{
      return uncertain?finish("Outlook submission uncertain. Check Sent Items before manual delivery."):finish(stage+" failed. "+(stage==="Excel attachment generation"?"Check server ExcelJS installation and report generation.":stage==="Microsoft Graph authentication"?"Check network connectivity and Microsoft Graph credentials.":"Check report data.")+" Retry using Send Mail Now.",true);
    }
  }finally{db.close();}
}

function reportHtml(jobs:Job[],_monthly:Job[],_fiscal:Job[],today:string){
  const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]??c));
  const primary=jobs.filter(j=>j.origin==="BID"),secondary=jobs.filter(j=>j.origin==="TVPB");
  const cell=(v:unknown,bg="",fg="#253746",bold=false)=>'<td style="border:1px solid #dce5e8;padding:9px;overflow-wrap:break-word;color:'+fg+';'+(bg?'background-color:'+bg+';':'')+(bold?'font-weight:bold;':'')+'">'+esc(v)+'</td>';
  const grid=(rows:string)=>'<table width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;font-size:12px">'+rows+'</table>';
  const table=(items:Job[],sec:boolean)=>{
    if(!items.length)return "";
    const headers=["Trip No.","ERP Code",...(sec?["Consignor Name"]:[]),"CNS Number","CNS Date"];
    return '<h3 style="font-size:15px;padding-left:9px;border-left:4px solid '+(sec?"#B2DC23":"#02B1F6")+';color:'+("#253746")+'">'+(sec?"Secondary Movement — TVPB":"Primary Movement — BID")+'</h3>'+grid("<tr>"+headers.map(h=>cell(h,"#183E56","#FFFFFF",true)).join("")+"</tr>"+items.map((j,i)=>"<tr>"+[j.trip,j.code,...(sec?[expectedConsignor(j)]:[]),j.cns,displayDate(j.created)].map((v,k)=>cell(v,i%2?"#F1F5F9":"#ffffff",k===(sec?3:2)?"#007DAF":"#253746",k===(sec?3:2))).join("")+"</tr>").join(""));
  };
  const metrics=[["New CNS",jobs.length,"#102D40","#FFFFFF","#02B1F6"],["Primary",primary.length,"#EAF6FC","#007DAF","#02B1F6"],["Secondary",secondary.length,"#F2F7E5","#4D6714","#B2DC23"]].map(([label,count,bg,fg,accent])=>'<td width="33%" bgcolor="'+bg+'" style="background-color:'+bg+';padding:14px;color:'+fg+';font-size:13px;border:4px solid #FFFFFF">'+label+'<br><b style="font-size:30px;color:'+fg+'">'+String(count).padStart(2,"0")+'</b><table width="30" cellspacing="0" cellpadding="0"><tr><td height="3" bgcolor="'+accent+'" style="font-size:0;line-height:3px">&nbsp;</td></tr></table></td>').join("");
  return '<div style="font-family:Segoe UI,Arial,sans-serif;color:#202020;font-size:14px;width:100%"><table width="100%" cellspacing="0" cellpadding="0" style="background-color:#102D40"><tr><td style="padding:18px;color:#FFFFFF;font-size:22px;font-weight:bold">CNS Creation Report</td><td align="right" style="padding:18px;color:#D5E4EE;font-size:12px">'+esc(displayDate(today))+'</td></tr></table><table width="100%" cellspacing="0" cellpadding="0"><tr><td width="75%" height="4" bgcolor="#02B1F6" style="font-size:0;line-height:4px">&nbsp;</td><td width="25%" height="4" bgcolor="#B2DC23" style="font-size:0;line-height:4px">&nbsp;</td></tr></table><p>Dear Team,</p><p>Please find the newly created and ERP-matched CNS details for billing processing.</p>'+grid("<tr>"+metrics+"</tr>")+table(primary,false)+table(secondary,true)+'<p>Please refer to the attached monthly and FY consolidated reports for complete CNS details.</p><table width="100%" cellspacing="0" cellpadding="0"><tr><td width="65%" height="4" bgcolor="#102D40" style="font-size:0;line-height:4px">&nbsp;</td><td width="25%" height="4" bgcolor="#02B1F6" style="font-size:0;line-height:4px">&nbsp;</td><td width="10%" height="4" bgcolor="#B2DC23" style="font-size:0;line-height:4px">&nbsp;</td></tr></table></div>';
}

