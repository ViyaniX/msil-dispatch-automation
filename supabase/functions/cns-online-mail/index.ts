import {Buffer} from "node:buffer";
import {type Job} from "../../../lib/cns-model.ts";
import {matchedForBilling,sharedCnsSheets} from "../../../lib/cns-reports.ts";
import {workbook} from "../../../lib/cns-export.ts";
import {mailSubject,reportHtml,reportScopes,reportSubject} from "../../../lib/cns-mail-format.ts";

declare const Deno:{env:{get:(name:string)=>string|undefined};serve:(handler:(request:Request)=>Promise<Response>)=>void};
const env=(n:string)=>Deno.env.get(n)?.trim()||"";
const origin=env("TLI_ORIGIN"),organization=env("TLI_ORG_ID");
const url=env("SUPABASE_URL"),anon=env("SUPABASE_ANON_KEY"),service=env("SUPABASE_SERVICE_ROLE_KEY");
const sender=env("TLI_ONLINE_MAIL_SENDER"),pull=env("TLI_ONLINE_MAIL_PULL_SECRET");
const ready=()=>env("TLI_ONLINE_MAIL_LIVE")==="1"&&/^[a-f0-9]{64}$/i.test(pull)&&!!sender;
const email=/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/;
const addresses=(s:unknown)=>typeof s==="string"&&s.length<=1000?[...new Set(s.split(/[,;]+/).map(x=>x.trim().toLowerCase()).filter(Boolean))]:null;
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
async function equalSecret(a:string,b:string){
  const encoder=new TextEncoder();
  const [x,y]=await Promise.all([a,b].map(s=>crypto.subtle.digest("SHA-256",encoder.encode(s))));
  let difference=0;const aa=new Uint8Array(x),bb=new Uint8Array(y);
  for(let i=0;i<aa.length;i++)difference|=aa[i]^bb[i];
  return difference===0;
}
async function rpc(command:Record<string,unknown>,functionName="cns_online_mail"){
  const response=await fetch(url+"/rest/v1/rpc/"+functionName,{method:"POST",redirect:"error",
    headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},body:JSON.stringify({organization,command})});
  if(!response.ok)throw Error("Mail database request failed");
  return response.json();
}
const headers=()=>new Headers({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'","Vary":"Origin"});
const idle={batchId:"",enabled:false,manual:false,dueDate:"",itemKeys:[],to:"",cc:"",subject:"",body:"",attachments:[]};

Deno.serve(async req=>{
  const h=headers(),reply=(body:unknown,status=200)=>Response.json(body,{status,headers:h});
  if(!origin||!uuid.test(organization)||!url||!anon||!service||service===anon)return reply({error:"Mail bridge not configured."},503);
  try{
    if(req.method==="GET"){
      // The RSS connector cannot send custom authorization headers. Use a
      // 256-bit, single-use capability; only its digest is stored in Postgres.
      // The next key is returned to the trusted flow in a secured RSS response.
      const query=new URL(req.url).searchParams;
      if(!ready())return reply({error:"Not found."},404);
      const action=query.get("action");
      const rss=(value:unknown)=>{
        const encoded=Buffer.from(JSON.stringify(value),"utf8").toString("base64");
        const xml='<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>TLI private mail queue</title><link>https://msil.viyanix.com</link><description>Private mail queue</description><item><title>Queue result</title><guid isPermaLink="false">'+crypto.randomUUID()+'</guid><description>'+encoded+'</description></item></channel></rss>';
        if(new TextEncoder().encode(xml).byteLength>4500000)throw Error("RSS mail package exceeds safe connector limit");
        h.set("Content-Type","application/rss+xml; charset=utf-8");
        return new Response(xml,{status:200,headers:h});
      };
      if(action==="receipt"){
        // Receipt is bound to one batch and can only finalize that exact
        // batch once. A replay of the same result is harmless and returns no data.
        const batch=query.get("batch")||"",receipt=query.get("receipt")||"",status=query.get("status");
        if(!uuid.test(batch)||!uuid.test(receipt)||!["Sent","Review required"].includes(status||""))return reply({error:"Not found."},404);
        return rss(await rpc({op:"receipt",batch,receipt,status}));
      }
      const key=query.get("key")||"";
      if(action!=="rss"||! /^[a-f0-9]{64}$/.test(key))return reply({error:"Not found."},404);
      const sha=async (v:string)=>Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))).toString("hex");
      const hash=await sha(key),bootstrap=await equalSecret(key,pull);
      if(!await rpc({op:"check",hash,bootstrap},"cns_online_mail_pull_key"))return reply({error:"Not found."},404);
      const s=await rpc({op:"snapshot"});
      let payload=s.payload||idle;
      if(!s.payload&&Array.isArray(s.jobs)&&s.jobs.length){
        const jobs:Job[]=s.jobs,all:Job[]=s.all;
        if(!jobs.every(matchedForBilling)||!all.every(matchedForBilling)||typeof s.today!=="string")throw Error("Invalid report snapshot");
        const batch=crypto.randomUUID(),receipt=crypto.randomUUID(),keys=jobs.map(j=>[j.trip,j.code,j.cns]);
        const attachments:{Name:string;ContentBytes:string}[]=[];
        for(const {name,items} of reportScopes(all,jobs,s.today)){
          const file=await (await workbook(sharedCnsSheets(items),Date.now(),true)).xlsx.writeBuffer();
          attachments.push({Name:name,ContentBytes:Buffer.from(file).toString("base64")});
        }
        const draft={batchId:batch,receipt,enabled:!s.manual,manual:!!s.manual,dueDate:s.today,itemKeys:keys.map(k=>JSON.stringify(k)),
          to:s.to,cc:s.cc,subject:reportSubject(jobs,s.today),body:reportHtml(jobs,s.today),attachments};
        // Fail before reservation if the same complete package cannot fit a
        // standard RSS connector. Never truncate billing rows or attachments.
        rss({nextKey:"0".repeat(64),payload:draft});
        const result=await rpc({op:"reserve",version:s.version,revision:s.revision,batch,receipt,keys,payload:draft});
        payload=result.payload;
      }
      const nextKey=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
      const response=rss({nextKey,payload});
      // Consume only after the complete response has been prepared. A race
      // between overlapping requests can produce at most one successful fetch.
      // Failed delivery of a rotated key is fail-closed and requires a reset.
      if(!await rpc({op:"rotate",hash,bootstrap,next:await sha(nextKey)},"cns_online_mail_pull_key"))return reply({error:"Not found."},404);
      return response;
    }
    if(req.headers.get("origin")!==origin)return reply({error:"Use the authorized portal."},403);
    h.set("Access-Control-Allow-Origin",origin);h.set("Access-Control-Allow-Headers","authorization, apikey, content-type, x-client-info");
    h.set("Access-Control-Allow-Methods","POST, OPTIONS");
    if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
    if(req.method!=="POST")return reply({error:"POST required."},405);
    const auth=req.headers.get("authorization");
    if(!auth||!/^Bearer [^\s]+$/.test(auth))return reply({error:"Sign in first."},401);
    const membership=await fetch(url+"/rest/v1/rpc/cns_rights",{method:"POST",redirect:"error",
      headers:{apikey:anon,Authorization:auth,"Content-Type":"application/json"},body:JSON.stringify({organization})});
    if(!membership.ok)return reply({error:"Access denied."},403);
    const rights=await membership.json();
    if(rights?.role!=="Admin"||!uuid.test(rights.actor))return reply({error:"Access denied."},403);
    const body=await req.text();
    if(body.length>8192)return reply({error:"Request too large."},413);
    const input=JSON.parse(body),op=input?.op;
    if(!["outlookRead","outlookSave","outlookSend"].includes(op))return reply({error:"Invalid mail request."},400);
    const view=(r:object)=>({...r,subject:mailSubject,sender,ready:ready(),cloudQueue:true,autoReady:ready()});
    if(!ready()){
      if(op!=="outlookRead")return reply({error:"Online mail has not passed activation checks."},503);
      return reply(view({enabled:false,to:"",cc:"",version:0,status:"Cloud mail bridge not activated."}));
    }
    if(op==="outlookRead")return reply(view(await rpc({op:"read",actor:rights.actor})));
    if(!Number.isSafeInteger(input.version)||input.version<0)return reply({error:"Refresh settings."},400);
    if(op==="outlookSend"){
      const result=await rpc({op:"manual",actor:rights.actor,version:input.version});
      return reply({...view(result),mailNotice:"Manual request queued. Check the Outlook flow for delivery."});
    }
    const to=addresses(input.to),cc=addresses(input.cc);
    if(!to||!cc||typeof input.enabled!=="boolean"||to.length+cc.length>30||![...to,...cc].every(x=>email.test(x))||(input.enabled&&!to.length))
      return reply({error:"Enter valid billing recipients (up to 30)."},400);
    return reply(view(await rpc({op:"save",actor:rights.actor,version:input.version,enabled:input.enabled,to:to.join(";"),cc:cc.filter(x=>!to.includes(x)).join(";")})));
  }catch{
    // Ordinary logs contain no data or URL capabilities.
    console.warn("Online CNS mail bridge request failed.");
    return reply({error:"Mail bridge request failed. Check flow and settings before retrying."},503);
  }
});
