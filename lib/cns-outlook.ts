import {join} from "node:path";
import {existsSync,statSync,writeFileSync,renameSync,unlinkSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {z} from "zod";
import {businessKey,expectedConsignor,istDay,displayDate,type Job} from "./cns-model.ts";
import {sharedCnsSheets,matchedForBilling} from "./cns-reports.ts";

export const outlookSchema=`
create table if not exists outlook_config(id integer primary key, payload text not null, status text not null);
create table if not exists outlook_items(item text primary key, batch text not null, status text not null, at integer not null);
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
  const view=(c:typeof defaults)=>({status:200,body:{...c,subject:defaults.subject,status,ready:!!auth,sender:auth?.sender||""}});
  if(input.op==="outlookRead")return view(config);
  if(input.op==="outlookSend"){
    if(input.version!==config.version||!auth||auth.sender!==config.sender||!addresses(config.to).length)return {status:400,body:{error:"Save valid Outlook settings before sending."}};
    return {status:200,body:{manualMail:true,version:config.version}};
  }
  if(input.version!==config.version)return {status:409,body:{error:"Settings changed. Reload before saving."}};
  const parsed=z.object({enabled:z.boolean(),to:z.string().max(1000),cc:z.string().max(1000),subject:z.string().trim().min(1).max(150).regex(/^[^\r\n]+$/)}).safeParse(input);
  if(!parsed.success)return {status:400,body:{error:"Check the subject and recipient fields."}};
  const {enabled}=parsed.data,to=addresses(parsed.data.to),cc=addresses(parsed.data.cc).filter(x=>!to.includes(x));
  if((enabled&&(!auth||!to.length||input.sender!==auth.sender))||!z.array(z.string().email()).max(30).safeParse([...to,...cc]).success)
    return {status:400,body:{error:"Check Outlook setup and enter valid billing addresses (up to 30)."}};
  const next={enabled,subject:defaults.subject,to:to.join(", "),cc:cc.join(", "),sender:auth?.sender||"",version:config.version+1,
    since:config.version?config.since:Number(db.prepare("select max(version) as v from cns_batches").get()?.v||0)};
  db.prepare("insert or replace into outlook_config values(1,?,?)").run(JSON.stringify(next),status);
  db.prepare("insert into events values(?,?,?,?)").run(now,actor,"Outlook configuration",enabled?"Enabled from revision "+next.since:"Disabled");
  return view(next);
}

export async function afterCnsCommit(result:{status:number;body:Record<string,unknown>},input:unknown){
  const cmd=input as {action?:string;op?:string}|undefined;
  if(cmd?.action==="cns"&&cmd.op==="outlookSend"&&result.status===200&&result.body.manualMail===true){
    try{result.body.mailNotice=await deliverOutlook(join(process.cwd(),"data","access","accounts.sqlite"),fetch,true,Number(result.body.version));}catch{result.body.mailNotice="Check Outlook status before retrying.";}
    delete result.body.manualMail;return;
  }
  // Automatic delivery is invoked by the external scheduled task, never by a data edit.
}

export async function deliverOutlook(path:string,send:typeof fetch=fetch,manual=false,version?:number){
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

function reportHtml(jobs:Job[],monthly:Job[],fiscal:Job[],today:string){
  const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]??c));
  const primary=jobs.filter(j=>j.origin==="BID"),secondary=jobs.filter(j=>j.origin==="TVPB");
  const cell=(v:unknown,bg="",fg="#243746",bold=false)=>'<td style="border:1px solid #dce5e8;padding:9px;color:'+fg+';'+(bg?'background-color:'+bg+';':'')+(bold?'font-weight:bold;':'')+'">'+esc(v)+'</td>';
  const grid=(rows:string)=>'<table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:12px">'+rows+'</table>';
  const table=(items:Job[],sec:boolean)=>{
    if(!items.length)return "";
    const headers=["Trip No.","ERP Code",...(sec?["Consignor Name"]:[]),"CNS Number","CNS Date"];
    return '<h3 style="font-size:15px;color:'+(sec?"#648c18":"#0086ae")+'">'+(sec?"Secondary Movement — TVPB":"Primary Movement — BID")+'</h3>'+grid("<tr>"+headers.map(h=>cell(h,sec?"#a6ce39":"#008fb8",sec?"#304517":"#ffffff",true)).join("")+"</tr>"+items.map((j,i)=>"<tr>"+[j.trip,j.code,...(sec?[expectedConsignor(j)]:[]),j.cns,displayDate(j.created)].map(v=>cell(v,i%2?"#f5f8fa":"#ffffff")).join("")+"</tr>").join(""));
  };
  const summary=(label:string,items:Job[])=>"<tr>"+cell(label)+cell(items.filter(j=>j.origin==="BID").length)+cell(items.filter(j=>j.origin==="TVPB").length)+cell(items.length,"","#0086ae",true)+"</tr>";
  const year=Number(today.slice(0,4))-(Number(today.slice(5,7))<4?1:0);
  const month=new Date(today+"T12:00:00Z").toLocaleDateString("en-GB",{month:"short",year:"numeric",timeZone:"UTC"});
  const metrics=[["New CNS",jobs.length,"#008fb8"],["Primary",primary.length,"#243746"],["Secondary",secondary.length,"#648c18"]].map(([label,count,color])=>'<td width="33%" align="center" style="border:1px solid #dce5e8;padding:14px;color:#64748b;font-size:12px">'+label+'<br><b style="font-size:24px;color:'+color+'">'+String(count).padStart(2,"0")+'</b></td>').join("");
  return '<div style="font-family:Segoe UI,Arial,sans-serif;color:#243746;font-size:14px;max-width:850px"><table width="100%" cellspacing="0" cellpadding="0" style="background-color:#008fb8;border-bottom:4px solid #a6ce39"><tr><td style="padding:18px;color:white;font-size:22px;font-weight:bold">CNS Creation Report</td><td align="right" style="padding:18px;color:white;font-size:12px">'+esc(displayDate(today))+'</td></tr></table><p>Dear Team,</p><p>Please find the newly created and ERP-matched CNS details for billing processing.</p>'+grid("<tr>"+metrics+"</tr>")+table(primary,false)+table(secondary,true)+'<h3 style="font-size:15px">Cumulative CNS Summary</h3>'+grid("<tr>"+["Period","Primary","Secondary","Total"].map(h=>cell(h,"#edf2f5","#243746",true)).join("")+"</tr>"+summary(month,monthly)+summary("FY "+year+"–"+String(year+1).slice(-2),fiscal))+'<p>Please refer to the attached monthly and FY consolidated reports for complete CNS details.</p><p style="text-align:center;font-size:11px;color:#64748b;border-top:1px solid #dce5e8;border-bottom:3px solid #a6ce39;padding:12px">TLI MSIL Digital | System-generated report</p></div>';
}
