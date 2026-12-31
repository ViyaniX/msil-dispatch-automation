import {readHostedWorkspace,readWorkspaceMeta,sameRights} from "./cns-paged-read.ts";
import {hashInput,monthlyRequest} from "./monthly-command.ts";
import {readWorkspaceBody,requestTooLarge} from "./cns-limits.ts";
import {initial,type State} from "./cns-model.ts";
import {allowed,Invalid,runCns,type Rights} from "./cns-command.ts";
import type {Snapshot} from "./monthly.ts";
import type {DispatchRecord} from "./types.ts";

type ServiceConfig={
  origin?:string; organization?:string; url?:string; publicKey?:string; secret?:string; paged?:boolean;
};
const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const operations=new Set(["dispatchFill","dispatchCns","dispatchEdit","dispatchReview","dispatchRollback","sob","sobRead","read","history","preview","commit","manual","correct","review","approveMismatchField","note","config","export","verify","mapPrimaryTpt","reprocessSecondary","repairSecondaryDates","reprocessFreight","directDealers"]);

export async function workspaceRequest(req:Request,config:ServiceConfig,send:typeof fetch=fetch){
  const {origin,organization,url,publicKey}=config;
  const secret=config.secret?.trim();
  const headers=new Headers({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff",
    "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'","Vary":"Origin"});
  const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
  if(!origin||!/^https:\/\/[a-z0-9.-]+$/i.test(origin)||!organization||!uuid.test(organization)||
    !url||!/^https:\/\/[a-z0-9.-]+$/i.test(url)||!publicKey||!secret||secret===publicKey)
    return reply({error:"Workspace configuration incomplete."},503);
  if(req.headers.get("origin")!==origin)return reply({error:"Use the authorized portal."},403);
  headers.set("Access-Control-Allow-Origin",origin);
  headers.set("Access-Control-Allow-Headers","authorization, apikey, content-type, x-client-info");
  headers.set("Access-Control-Allow-Methods","POST, OPTIONS");
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return reply({error:"POST required."},405);
  const auth=req.headers.get("authorization");
  if(!auth||!/^Bearer [^\s]+$/i.test(auth))return reply({error:"Sign in first."},401);
  if(req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
    return reply({error:"JSON required."},415);
  let stage="membership", upstreamStatus:number|undefined;
  try{
    // Only a caller-scoped RPC may establish the organization role. Never forward
    // caller credentials or an arbitrary function name to privileged operations.
    const rightsResponse=await send(url+"/rest/v1/rpc/cns_rights",{
      method:"POST",redirect:"error",headers:{apikey:publicKey,Authorization:auth,"Content-Type":"application/json"},
      body:JSON.stringify({organization})
    });
    if(!rightsResponse.ok)return reply({error:"Sign in with an active membership."},rightsResponse.status===401?401:403);
    const rights:Rights=await rightsResponse.json();
    if(!rights||!allowed(rights)||!uuid.test(rights.actor)||typeof rights.create!=="boolean"||typeof rights.update!=="boolean")
      return reply({error:"Access denied."},403);
    stage="request-body";
    const text=await readWorkspaceBody(req);
    if(text===null)return reply({error:requestTooLarge},413);
    const body=JSON.parse(text);
    const request=body?.request;
    if(body?.organization!==organization||!operations.has(request?.op)||request.action!=="cns")
      return reply({error:"Invalid workspace request."},400);
    if((rights.role==="Management"&&!["history","read","export"].includes(request.op))||
       (["config","correct","review","approveMismatchField","mapPrimaryTpt"].includes(request.op)&&rights.role!=="Admin"))
      return reply({error:"Access denied."},403);
    async function rpc(name:"cns_load"|"cns_save"|"cns_command_links",args:object){
      stage=name;
      upstreamStatus=undefined;
      const privileged=new Headers({apikey:secret!,"Content-Type":"application/json"});
      if(!secret!.startsWith("sb_secret_"))privileged.set("Authorization","Bearer "+secret);
      const res=await send(url+"/rest/v1/rpc/"+name,{method:"POST",redirect:"error",
        headers:privileged,body:JSON.stringify({organization,...args})});
      upstreamStatus=res.status;
      if(!res.ok){if(res.status===409)throw new Invalid("Data changed. Refresh and preview again.");throw new Error("Database request failed.");}
      return name==="cns_save"?null:res.json();
    }
    if(request.op==="sobRead"){
      if(!["Admin","Operations"].includes(rights.role))return reply({error:"Access denied."},403);
      // An authorized, read-only projection. SOB revisions are immutable rows;
      // order by revision then id so concurrent imports append, never shift pages.
      // Only select the approved SOB payload; no CNS jobs/evidence or batch data.
      const since=request.sinceVersion;
      if(since!==undefined&&(!Number.isSafeInteger(since)||since<0))return reply({error:"Invalid SOB revision."},400);
      const projectionStart=performance.now();
      stage="sob_projection";
      const privileged=new Headers({apikey:secret!,"Accept":"application/json","Prefer":"count=exact"});
      if(!secret!.startsWith("sb_secret_"))privileged.set("Authorization","Bearer "+secret);
      const snapshots:Snapshot[]=[];
      const seen=new Set<string>();
      for(let offset=0;;){
        const query=new URLSearchParams({org_id:"eq."+organization,kind:"eq.sob",
          "payload->>approved":"eq.true",select:"payload",order:"version.asc,id.asc",limit:"500",offset:String(offset)});
        // SOB snapshots are append-only; unchanged history is already held in
        // the caller's authorized, in-memory cache. An explicit refresh omits this cursor.
        if(since!==undefined)query.set("version","gt."+since);
        const response=await send(url+"/rest/v1/dispatch_work?"+query,{method:"GET",redirect:"error",headers:privileged});
        upstreamStatus=response.status;
        if(!response.ok){
          // Older database deployments may not grant the projection table to
          // the service role. Fall back to caller-authorized work pages only.
          // Never read jobs or evidence for an SOB dashboard.
          if(offset!==0||![401,403,404].includes(response.status)||!config.paged)throw new Error("SOB projection unavailable.");
          stage="sob_work_fallback";
          const readPage=async(params:Parameters<Parameters<typeof readHostedWorkspace>[1]>[0])=>{
            const result=await send(url+"/rest/v1/rpc/cns_read_page",{method:"POST",redirect:"error",
              headers:{apikey:publicKey,Authorization:auth,"Content-Type":"application/json"},
              body:JSON.stringify({organization,...params})});
            upstreamStatus=result.status;
            if(!result.ok)throw new Error("SOB work page unavailable.");
            return result.json();
          };
          const meta=await readWorkspaceMeta(readPage);
          if(!sameRights(meta.rights,rights))throw new Invalid("Access denied.");
          for(let start=0;start<meta.counts.work;start+=1000){
            const page=await readPage({section:"work",page_offset:start,expected_version:meta.version});
            if(page.version!==meta.version||!page.data||Object.keys(page.data).length!==Math.min(1000,meta.counts.work-start))
              throw new Invalid("Data changed. Refresh and try again.");
            for(const payload of Object.values(page.data) as Snapshot[])if(payload.kind==="sob"&&payload.approved)snapshots.push(payload);
          }
          headers.set("Server-Timing","sob;dur="+(performance.now()-projectionStart).toFixed(1));
          return reply({snapshots,rights});
        }
        const rows=await response.json() as {payload:Snapshot}[];
        if(!Array.isArray(rows)||rows.length>500)throw new Error("Invalid SOB projection.");
        for(const {payload} of rows){
          if(!payload||payload.kind!=="sob"||!payload.approved||typeof payload.id!=="string"||seen.has(payload.id)||since!==undefined&&(!Number.isSafeInteger(payload.version)||payload.version<=since))
            throw new Error("Invalid SOB snapshot.");
          seen.add(payload.id);snapshots.push(payload);
        }
        offset+=rows.length;
        const total=Number(response.headers.get("content-range")?.split("/")[1]);
        if(Number.isSafeInteger(total)&&total>=0){
          if(offset>=total)break;
          if(!rows.length)throw new Error("Incomplete SOB projection.");
        }else if(rows.length<500)break;
        if(offset>1000000)throw new Error("SOB projection exceeds read limit.");
      }
      headers.set("Server-Timing","sob;dur="+(performance.now()-projectionStart).toFixed(1));
      return reply({snapshots,rights,...(since!==undefined?{delta:true}:{})});
    }
    if(request.op==="history"){
      if(typeof request.key!=="string"||!request.key||request.key.length>512)throw new Invalid("Invalid history key.");
      return reply(await rpc("cns_load",{history_key:request.key}));
    }
    let state:State, links:DispatchRecord[];
    if(config.paged){
      stage="cns_read_page";
      const readPage=async(params:Parameters<Parameters<typeof readHostedWorkspace>[1]>[0])=>{
        const response=await send(url+"/rest/v1/rpc/cns_read_page",{
          method:"POST",redirect:"error",headers:{apikey:publicKey,Authorization:auth,"Content-Type":"application/json"},
          body:JSON.stringify({organization,...params})
        });
        if(!response.ok)throw new Error("Workspace page failed.");
        return response.json();
      };
      if(request.op==="sob"){
        if(rights.role!=="Admin")throw new Invalid("Access denied.");
        const meta=await readWorkspaceMeta(readPage);
        if(!sameRights(meta.rights,rights)||request.version!==meta.version)throw new Invalid("Data changed. Refresh and preview again.");
        const work:NonNullable<State["work"]>={};
        for(let offset=0;offset<meta.counts.work;offset+=1000){
          const page=await readPage({section:"work",page_offset:offset,expected_version:meta.version});
          if(page.version!==meta.version||!page.data||Object.keys(page.data).length!==Math.min(1000,meta.counts.work-offset))throw new Invalid("Data changed. Refresh and preview again.");
          for(const [k,v] of Object.entries(page.data))if((v as {kind?:string})?.kind==="sob")work[k]=v as NonNullable<State["work"]>[string];
        }
        const result=runCns({...initial(),organization,version:meta.version,work},request,rights,Date.now());
        if(result.changes.some(c=>c.entity!=="dispatch"))throw new Error("Invalid SOB change.");
        await rpc("cns_save",{rights,expected:meta.version,entry:result.log,changes:result.changes});
        return reply({refresh:true,rights,log:result.log});
      }
      if(request.op==="export"){
        // Auditing a download never reads or changes jobs, evidence or dispatch
        // work. Run the same validation and optimistic transaction on metadata.
        const meta=await readWorkspaceMeta(readPage);
        if(!sameRights(meta.rights,rights))throw new Invalid("Access denied.");
        const result=runCns({...initial(),organization,version:meta.version},request,rights,Date.now());
        await rpc("cns_save",{rights,expected:meta.version,entry:result.log,changes:result.changes});
        return reply({refresh:true,auditOnly:true,version:result.state.version,rights,log:result.log});
      }
      const loaded=await readHostedWorkspace(organization,readPage);
      state=loaded.state;
      if(!sameRights(loaded.rights,rights))throw new Invalid("Access denied.");
      links=["read","dispatchFill"].includes(request.op)?[]:await rpc("cns_command_links",{expected_version:state.version});
      if(!Array.isArray(links))throw new Error("Invalid dispatch links.");
    }else{
      const loaded:State&{links:DispatchRecord[]}=await rpc("cns_load",{});
      ({links,...state}=loaded);
    }
    stage="workspace-state";
    state.organization=organization;
    state.settings??=initial().settings;
    if(request.op==="read")return reply({state,rights});
    const hash=monthlyRequest(request)?Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(hashInput(request))))).map(n=>n.toString(16).padStart(2,"0")).join(""):"";
    stage="workspace-command";
    const result=runCns(state,request,rights,Date.now(),links,hash);
    if(request.op==="preview")return reply({log:result.log,changes:result.changes.slice(0,100),total:result.changes.length,proposals:result.proposals});
    if(monthlyRequest(request)&&!result.changes.length)return reply({error:"Already imported. No new records."},409);
    await rpc("cns_save",{rights,expected:state.version,entry:result.log,changes:result.changes});
    return reply(config.paged?{refresh:true,rights,log:result.log}:{state:result.state,rights,log:result.log});
  }catch(e){
    if(e instanceof Invalid)return reply({error:e.message},e.message==="Access denied."?403:400);
    if(e instanceof SyntaxError)return reply({error:"Invalid request."},400);
    // Log only a fixed stage and numeric HTTP status, never credentials, request bodies or error messages.
    console.warn("CNS workspace failure",{stage,upstreamStatus:upstreamStatus??null});
    return reply({error:"Workspace request failed. Refresh and check your connection or permissions."},503);
  }
}



