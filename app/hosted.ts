import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { type Role, type Session } from "../lib/permissions";
import { hostedLoginEmail, validHostedPassword } from "../lib/hosted-login";
import {currentMonthIST,dateValid,type Job} from "../lib/cns-model";
import type {Snapshot} from "../lib/monthly";
import {mergeSobRead,sobRevision} from "../lib/sob-cache";
import {type ActivityRecord} from "../lib/cns-dashboard-metrics";
import {readHostedWorkspace,readHostedRequirements,readWorkspaceMeta,sameRights,applyExportAudit,type HostedWorkspace,type DashboardRequirements} from "../lib/cns-paged-read";

const organization = process.env.NEXT_PUBLIC_TLI_ORG_ID;
let client: SupabaseClient | undefined;
let snapshot:HostedWorkspace|undefined;
let snapshotOwner="";
let workspaceFlight:{owner:string;actor:string;expiry:number;marker:object;result:Promise<HostedWorkspace>}|undefined;
type DashboardPreview={jobs:Job[];month:string;rights:{actor:string;role:string};queryMs:number;readyMs:number};
type PreviewFlight={owner:string;expiry:number;month:string;started:number;result:Promise<DashboardPreview|undefined>};
let previewFlight:PreviewFlight|undefined;
let requirementsCache:{owner:string;data:DashboardRequirements}|undefined;
let requirementsFlight:{owner:string;marker:object;result:Promise<DashboardRequirements>}|undefined;
const activityFlights=new Map<string,Promise<ActivityRecord[]>>();
type SobCache={owner:string;rows:Snapshot[];checked:number;fullAt:number};
let sobCache:SobCache|undefined;
let sobFlight:{owner:string;force:boolean;marker:object;result:Promise<Snapshot[]>}|undefined;
function clearSob(){sobCache=undefined;sobFlight=undefined;}
function clearSnapshot(){snapshot=undefined;snapshotOwner="";previewFlight=undefined;workspaceFlight=undefined;requirementsCache=undefined;requirementsFlight=undefined;activityFlights.clear();clearSob();}
async function queryDashboard(owner:string,month:string,started:number):Promise<DashboardPreview>{
  const begin=performance.now();
  // Activity is a separate view; do not delay the first dashboard paint for it.
  const {data,error}=await connect().rpc("cns_dashboard_start",{organization,month_start:month});
  if(error)throw new Error("Quick dashboard unavailable.");
  if(!data||data.rights?.actor!==owner||!["Admin","Operations"].includes(data.rights.role)||
     data.month!==month.slice(0,7)||!Array.isArray(data.jobs))throw new Error("Invalid dashboard response.");
  return {...data,queryMs:performance.now()-begin,readyMs:performance.now()-started};
}
async function queryRecordedActivity(actor:string,from:string,to:string):Promise<ActivityRecord[]>{
  const key=actor+"|"+from+"|"+to;
  const existing=activityFlights.get(key);
  if(existing)return existing;
  const result=(async()=>{
    const {data,error}=await connect().rpc("cns_recorded_activity",{organization,from_day:from,to_day:to});
    if(error||data?.actor!==actor||!Array.isArray(data.rows))
      throw new Error("Recorded CNS activity unavailable. Retry.");
    return data.rows as ActivityRecord[];
  })();
  activityFlights.set(key,result);
  try{return await result;}finally{if(activityFlights.get(key)===result)activityFlights.delete(key);}
}
function connect() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !/^https:\/\/[a-z0-9.-]+$/i.test(url) || !key || key.startsWith("sb_secret_") || !organization) throw new Error("Supabase configuration is incomplete. Contact your administrator.");
  return client ??= createClient(url,key,{auth:{
    storage:window.sessionStorage, autoRefreshToken:false, detectSessionInUrl:false,
  }});
}

async function session(input: Record<string,unknown>): Promise<Session> {
  const started=performance.now();
  const db = connect();
  const signedOut = {user:null,setup:false,localLogin:true};
  if (input.action==="logout") {
    clearSnapshot();
    const {error} = await db.auth.signOut({scope:"local"});
    if (error) throw new Error("Sign out failed.");
    return signedOut;
  }
  if (input.action==="password") {
    clearSnapshot();
    const email=hostedLoginEmail(input.username);
    if(!email || typeof input.password!=="string" || !input.password || input.password.length>256)
      throw new Error("Enter your work username and password.");
    const {error} = await db.auth.signInWithPassword({email,password:input.password});
    if(error) throw new Error("Invalid username or password. Contact your administrator if needed.");
  } else if(input.action) throw new Error("Contact your organization administrator for access.");
  const {data} = await db.auth.getSession();
  if (!data.session){clearSnapshot();return signedOut;}
  // Start the authorized read in parallel with the existing account checks.
  // No preview is displayed until both account checks have succeeded.
  if((input.dashboardPrefetch===true||input.action==="password")&&data.session.expires_at&&data.session.expires_at*1000>Date.now()){
    const month=currentMonthIST(Date.now()).from;
    previewFlight={owner:data.session.user.id,expiry:data.session.expires_at,month,started,
      result:queryDashboard(data.session.user.id,month,started).catch(()=>undefined)};
  }
  const [{data:{user}},{data:membership,error}]=await Promise.all([db.auth.getUser(),db.from("memberships").select("role").eq("org_id",organization)
    .eq("user_id",data.session.user.id).eq("active",true).maybeSingle()]);
  if(user&&user.id!==data.session.user.id){clearSnapshot();throw new Error("Session changed. Sign in again.");}
  if (error || !membership || !user?.email || !user.email_confirmed_at || !["Admin","Operations"].includes(membership.role)) {
    clearSnapshot();
    await db.auth.signOut({scope:"local"});
    throw new Error("No active membership was found for this organization.");
  }
  const role: Role = membership.role;
  return {user:{email:user.email,username:user.email.endsWith("@transystem.co.in")?user.email.split("@")[0]:user.email,role,expires:(data.session.expires_at ?? 0)*1000},setup:false,localLogin:true};
}

// The paged RPC verifies the authenticated caller's active membership on
// every read. Do not repeat getUser + membership REST calls for read-only
// refreshes; writes and account management retain their existing checks.
async function loadWorkspace(owner:string,fresh=false){
  if(snapshotOwner!==owner){if(snapshotOwner)clearSnapshot();snapshotOwner=owner;}
  const {data:{session:active}}=await connect().auth.getSession();
  if(!active||!active.user.email||active.user.email!==owner||!active.expires_at||active.expires_at*1000<=Date.now()){
    clearSnapshot();window.dispatchEvent(new Event("tli-expired"));throw new Error("Session ended.");
  }
  if(!fresh&&workspaceFlight?.owner===owner&&workspaceFlight.actor===active.user.id&&workspaceFlight.expiry===active.expires_at)
    return workspaceFlight.result;
  const actor=active.user.id,expiry=active.expires_at;
  const missingFast=new Error("Fast read is not deployed.");
  const read=async(fast:boolean,params:{section:"meta"|"jobs"|"rows"|"work";page_offset?:number;expected_version?:number})=>{
    for(let attempt=0;;attempt++){
      const {data,error}=await connect().rpc(fast?"cns_read_page_fast":"cns_read_page",{organization,...params});
      if(!error)return data;
      if(fast&&params.section==="meta"&&["PGRST202","42883"].includes(error.code))throw missingFast;
      if(error.code==="40001")throw new Error("Workspace changed during loading. Retry.");
      if(attempt<2&&/^(57014|53300|57P01|08...|PGRST00[012]|)$/.test(error.code||"")){
        await new Promise(resolve=>setTimeout(resolve,250*(attempt+1)));continue;
      }
      throw new Error("Workspace page could not be loaded. Retry shortly; no saved records were changed.");
    }
  };
  const marker={};
  const result:Promise<HostedWorkspace>=(async()=>{
    let loaded:HostedWorkspace;
    const cacheKey=actor+"|"+expiry;
    // An early navigation joins the dashboard requirements read instead of fetching the same pages again.
    const pending=requirementsFlight?.owner===cacheKey?requirementsFlight.result:undefined;
    if(!fresh&&pending)await pending.catch(()=>undefined);
    const requirements=requirementsCache?.owner===cacheKey?requirementsCache.data:undefined;
    try{loaded=await readHostedWorkspace(organization!,params=>read(true,params),snapshot,3,actor,2500,requirements);}
    catch(e){if(e!==missingFast)throw e;
      loaded=await readHostedWorkspace(organization!,params=>read(false,params),snapshot,4,actor,1000,requirements);
    }
    if(snapshotOwner===owner&&workspaceFlight?.marker===marker&&(!snapshot||loaded.state.version>=snapshot.state.version))snapshot=loaded;
    return loaded;
  })();
  workspaceFlight={owner,actor,expiry,marker,result};
  try{return await result;}finally{if(workspaceFlight?.result===result)workspaceFlight=undefined;}
}

export async function hostedRequest(url: string, body?: object): Promise<unknown> {
  const input = (body ?? {}) as Record<string,unknown>;
  if (url==="session") return session(input);
  if(url==="workspace"&&input.action==="cns"&&input.op==="dashboardStart"){
    const {data:{session:active}}=await connect().auth.getSession();
    if(!active||!active.expires_at||active.expires_at*1000<=Date.now())throw new Error("Session ended.");
    if(typeof input.monthStart!=="string"||!/^\d{4}-\d{2}-01$/.test(input.monthStart))throw new Error("Invalid dashboard month.");
    const flight=previewFlight;
    previewFlight=undefined;
    if(flight&&flight.owner===active.user.id&&flight.expiry===active.expires_at&&flight.month===input.monthStart&&performance.now()-flight.started<15000){
      const preview=await flight.result;
      if(preview)return {...preview,readyMs:performance.now()-flight.started};
    }
    return queryDashboard(active.user.id,input.monthStart,performance.now());
  }
  if(url==="workspace"&&input.action==="cns"&&input.op==="dashboardRead"){
    const {data:{session:active}}=await connect().auth.getSession();
    if(!active||!active.expires_at||active.expires_at*1000<=Date.now())throw new Error("Session ended.");
    const owner=active.user.id+"|"+active.expires_at;
    if(requirementsFlight?.owner===owner)return requirementsFlight.result;
    const previous=requirementsCache?.owner===owner?requirementsCache.data:
      snapshot&&snapshotOwner===active.user.email?{jobs:snapshot.state.jobs,settings:snapshot.state.settings,version:snapshot.state.version,rights:snapshot.rights}:undefined;
    const missing=new Error("Fast dashboard read unavailable.");
    const read=async(fast:boolean,params:{section:"meta"|"jobs"|"rows"|"work";page_offset?:number;expected_version?:number})=>{
      const {data,error}=await connect().rpc(fast?"cns_read_page_fast":"cns_read_page",{organization,...params});
      if(error){
        if(fast&&params.section==="meta"&&["PGRST202","42883"].includes(error.code))throw missing;
        throw new Error("Dashboard requirements could not be loaded. Retry.");
      }
      return data;
    };
    const marker={};
    const result=(async()=>{
      let data:DashboardRequirements;
      try{data=await readHostedRequirements(params=>read(true,params),active.user.id,2500,previous);}
      catch(e){if(e!==missing)throw e;data=await readHostedRequirements(params=>read(false,params),active.user.id,1000,previous);}
      if(requirementsFlight?.marker===marker)requirementsCache={owner,data};
      return data;
    })();
    requirementsFlight={owner,marker,result};
    try{return await result;}finally{if(requirementsFlight?.marker===marker)requirementsFlight=undefined;}
  }
  if(url==="workspace"&&input.action==="cns"&&input.op==="recordedActivity"){
    const {data:{session:active}}=await connect().auth.getSession();
    if(!active||!active.expires_at||active.expires_at*1000<=Date.now())throw new Error("Session ended.");
    const {from,to}=input;
    if(typeof from!=="string"||typeof to!=="string"||!dateValid(from)||!dateValid(to)||from>to||Date.parse(to)-Date.parse(from)>86400000)
      throw new Error("Invalid recorded activity dates.");
    return queryRecordedActivity(active.user.id,from,to);
  }
  if(url==="workspace"&&input.action==="cns"&&input.op==="creationActivity"){
    const {data:{session:active}}=await connect().auth.getSession();
    if(!active||!active.expires_at||active.expires_at*1000<=Date.now())throw new Error("Session ended.");
    const {from,to}=input;
    if(typeof from!=="string"||typeof to!=="string"||!dateValid(from)||!dateValid(to)||from>to||Date.parse(to)-Date.parse(from)>370*86400000)
      throw new Error("Invalid activity dates.");
    const {data,error}=await connect().rpc("cns_creation_activity",{organization,from_day:from,to_day:to});
    if(!error){
      if(data?.actor!==active.user.id||!Array.isArray(data.rows))throw new Error("Invalid creation activity response.");
      return data.rows;
    }
    // Compatibility during deployment: only read requirement pages, not the
    // source evidence or workspace, and never substitute a partial dataset.
    if(!["PGRST202","42883"].includes(error.code))throw new Error("Creation activity unavailable. Retry.");
    const rpc=async(params:object)=>{
      const result=await connect().rpc("cns_read_page",{organization,...params});
      if(result.error)throw new Error("Creation activity unavailable. Retry.");
      return result.data;
    };
    const meta=await readWorkspaceMeta(rpc);
    if(meta.rights.actor!==active.user.id)throw new Error("Workspace membership changed. Sign in again.");
    const rows:Pick<Job,"trip"|"code"|"origin"|"cns"|"created"|"time"|"active">[]=[];
    const seen=new Set<string>();
    let offset=0;
    await Promise.all(Array.from({length:2},async()=>{
      while(offset<meta.counts.jobs){
        const pageOffset=offset;offset+=1000;
        const page=await rpc({section:"jobs",page_offset:pageOffset,expected_version:meta.version});
        if(page?.version!==meta.version||!page.data||Object.keys(page.data).length!==Math.min(1000,meta.counts.jobs-pageOffset))
          throw new Error("Activity changed during loading. Retry.");
        for(const [key,value] of Object.entries(page.data)){
          if(seen.has(key))throw new Error("Activity changed during loading. Retry.");
          seen.add(key);
          const j=value as Job;
          if(j.active&&j.cns&&j.created>=from&&j.created<=to)
            rows.push({trip:j.trip,code:j.code,origin:j.origin,cns:j.cns,created:j.created,time:j.time,active:j.active});
        }
      }
    }));
    const latest=await readWorkspaceMeta(rpc);
    if(seen.size!==meta.counts.jobs||latest.version!==meta.version||!sameRights(latest.rights,meta.rights))
      throw new Error("Activity changed during loading. Retry.");
    return rows;
  }
  if(url==="workspace"&&input.action==="cns"&&input.op==="sobRead"){
    const {data:{session:active}}=await connect().auth.getSession();
    if(!active||!active.expires_at||active.expires_at*1000<=Date.now()){
      clearSnapshot();window.dispatchEvent(new Event("tli-expired"));throw new Error("Session ended.");
    }
    const owner=active.user.id+"|"+active.expires_at;
    if(sobCache&&sobCache.owner!==owner)clearSob();
    const force=input.force===true;
    const cached=sobCache?.owner===owner?sobCache:undefined;
    // A brief reuse window avoids duplicated calls from dashboard prefetch
    // and immediate navigation. All network reads reauthorize membership.
    if(!force&&cached&&Date.now()-cached.checked<15000)return cached.rows;
    if(sobFlight?.owner===owner&&(!force||sobFlight.force))return sobFlight.result;
    const previous=!force&&cached&&Date.now()-cached.fullAt<300000?cached:undefined;
    const since=previous?sobRevision(previous.rows):undefined;
    const marker={};
    const result:Promise<Snapshot[]>=(async()=>{
      const response=await fetch("/api/cns",{method:"POST",redirect:"error",cache:"no-store",credentials:"omit",
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+active.access_token},
        body:JSON.stringify({organization,request:{action:"cns",op:"sobRead",...(since!==undefined?{sinceVersion:since}:{})}})});
      if(response.status===401)window.dispatchEvent(new Event("tli-expired"));
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"SOB reports unavailable. Retry.");
      if(data.rights?.actor!==active.user.id||!["Admin","Operations"].includes(data.rights.role)||!Array.isArray(data.snapshots))
        throw new Error("Invalid SOB response. Sign in again.");
      const rows=mergeSobRead(previous?.rows,data.snapshots,data.delta===true);
      if(sobFlight?.marker===marker)sobCache={owner,rows,checked:Date.now(),fullAt:data.delta===true&&previous?previous.fullAt:Date.now()};
      return rows;
    })();
    sobFlight={owner,force,marker,result};
    try{return await result;}
    catch(error){if(sobFlight?.marker===marker)sobCache=undefined;throw error;}
    finally{if(sobFlight?.marker===marker)sobFlight=undefined;}
  }
  if(url==="workspace"&&input.action==="cns"&&input.op==="read"){
    const {data:{session:active}}=await connect().auth.getSession();
    return loadWorkspace(active?.user.email||"");
  }
  // This read endpoint authenticates the caller and checks Admin membership
  // itself. Avoid two redundant auth/membership HTTP requests on Email entry.
  // The save/send paths below still run all existing account checks.
  if(url==="workspace"&&input.action==="cns"&&input.op==="outlookRead"){
    const {data:{session:active}}=await connect().auth.getSession();
    if(!active||!active.expires_at||active.expires_at*1000<=Date.now()){
      clearSnapshot();window.dispatchEvent(new Event("tli-expired"));throw new Error("Session ended.");
    }
    const {data,error}=await connect().functions.invoke("cns-online-mail",{body:input});
    if(error){
      const detail=await error.context?.json?.().catch(()=>null);
      throw new Error(detail?.error||"Online mail bridge is not yet activated.");
    }
    return data;
  }
  const {user} = await session({});
  if (!user) {
    window.dispatchEvent(new Event("tli-expired"));
    throw new Error("Session ended.");
  }
  if (url==="workspace" && input.action==="cns") {
    const owner=user.email;
    const loadState=async()=>loadWorkspace(owner,true);
    if(["outlookSave","outlookSend"].includes(String(input.op))){
      if(user.role!=="Admin")throw new Error("Administrator access required.");
      const {data,error}=await connect().functions.invoke("cns-online-mail",{body:input});
      if(error){
        const detail=await error.context?.json?.().catch(()=>null);
        throw new Error(detail?.error||"Online mail bridge is not yet activated.");
      }
      return data;
    }
    if(input.op==="team"||input.op==="grant"||input.op==="links"){
      const {data,error}=await connect().rpc("cns_support",{organization,request:input});
      if(error)throw new Error("Check your CNS permissions and database migration.");
      return data;
    }
    if(input.op==="sob"||input.op==="dispatchFill"||process.env.NEXT_PUBLIC_CNS_BACKEND==="cloudflare" && input.op==="history"){
      const {data:{session:active}}=await connect().auth.getSession();
      if(!active)throw new Error("Session ended.");
      const response=await fetch("/api/cns",{
        method:"POST",redirect:"error",cache:"no-store",credentials:"omit",
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+active.access_token},
        body:JSON.stringify({organization,request:input})
      });
      if(response.status===401)window.dispatchEvent(new Event("tli-expired"));
      if(!response.headers.get("content-type")?.includes("application/json"))
        throw new Error("Cloudflare workspace unavailable. Check the Pages Function deployment.");
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Workspace request failed.");
      if(input.op==="sob")clearSob();
      if(result.refresh){try{return {...await loadState(),log:result.log};}catch{throw new Error("Changes saved. Refresh the workspace before submitting again.");}}
      return result;
    }
    const {data,error}=await connect().functions.invoke("cns-workspace",{body:{organization,request:input}});
    if(error){
      const detail=await error.context?.json?.().catch(()=>null);
      throw new Error(detail?.error||"CNS service unavailable. Check permissions and deploy the CNS migration and Edge Function.");
    }
    if(data?.refresh){
      if(input.op==="export"&&data.auditOnly===true&&snapshotOwner===owner){
        const next=applyExportAudit(snapshot,input.version,data);
        if(next){snapshot=next;return {...next,log:data.log};}
      }
      try{const loaded=await loadState();return {...loaded,log:data.log};}
      catch{throw new Error("Changes saved. Refresh the workspace to see the updated records; do not submit again.");}
    }
    return data;
  }
  if(url==="workspace" && input.action==="change-password"){
    if(typeof input.previous!=="string" || !validHostedPassword(input.next))throw new Error("Enter the current and a new password of at least 12 characters.");
    const db=connect();
    const {error:currentError}=await db.auth.signInWithPassword({email:user.email,password:input.previous});
    if(currentError)throw new Error("Current password is incorrect.");
    const {error}=await db.auth.updateUser({password:input.next as string});
    if(error)throw new Error("Password change rejected. Choose a stronger new password.");
    return {ok:true};
  }
  if(url==="workspace" && user.role==="Admin" && input.action==="add"){
    if(process.env.NEXT_PUBLIC_CNS_BACKEND!=="cloudflare")throw new Error("Account creation requires the hosted Pages function.");
    const {data:{session:active}}=await connect().auth.getSession();
    if(!active)throw new Error("Session ended.");
    const response=await fetch("/api/accounts",{method:"POST",redirect:"error",cache:"no-store",credentials:"omit",
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+active.access_token},
      body:JSON.stringify({organization,email:input.email,password:input.password,role:input.role})});
    if(!response.headers.get("content-type")?.includes("application/json"))throw new Error("Account service unavailable.");
    const result=await response.json();
    if(!response.ok)throw new Error(result.error || "Account creation failed.");
    return result;
  }
  if (url==="workspace" && user.role==="Admin" && ["accounts","assign","disable"].includes(String(input.action))) {
    const db=connect();
    if (input.action==="accounts") {
      const {data,error}=await db.rpc("team_directory",{organization});
      if (error) throw new Error("Cannot load team roles. Check the organization configuration.");
      return {accounts:data};
    }
    const {error}=await db.rpc("set_team_role",{organization,member:input.email,
      new_role:input.action==="disable" ? null : input.role});
    if (error) throw new Error("Role change rejected. Check membership and permissions.");
    return {ok:true};
  }
  throw new Error("This action is unavailable for your role.");
}




