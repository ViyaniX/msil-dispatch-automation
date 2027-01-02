import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {accessFingerprint} from "../lib/feature-access";
import { type Role, type Session } from "../lib/permissions";
import {createSessionLock} from "../lib/session-lock";
import {authIssue,loginIssue,membershipIssue,sessionIsExpired,sessionMessages,verifyWithRetry,createSessionCoordinator,type SessionIssue} from "../lib/hosted-session";
import { hostedLoginEmail, validHostedPassword } from "../lib/hosted-login";
import {currentMonthIST,dateValid,type Job} from "../lib/cns-model";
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
const sessionGuard=createSessionLock(()=>window.sessionStorage);
function localLock(locked:boolean){sessionGuard.set(locked);if(locked)clearSnapshot();}
function sessionLocked(){return sessionGuard.isLocked();}
function clearSnapshot(){snapshot=undefined;snapshotOwner="";previewFlight=undefined;workspaceFlight=undefined;requirementsCache=undefined;requirementsFlight=undefined;activityFlights.clear();}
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

const signedOut:Session={user:null,setup:false,localLogin:true};
async function checkSession(input:Record<string,unknown>,current:()=>boolean):Promise<Session>{
  if(!current())return signedOut;
  const started=performance.now(),db=connect();
  const password=input.action==="password";
  const close=async(issue?:SessionIssue):Promise<Session>=>{
    if(!current())return signedOut;
    localLock(true);
    // A rejected or unavailable logout must not reopen local access or
    // replace the original reason for ending this browser session.
    try{await db.auth.signOut({scope:"local"});}catch{/* local lock is authoritative in this tab */}
    return {...signedOut,notice:issue?sessionMessages[issue]:undefined};
  };
  if(input.action==="logout"){
    localLock(true);
    const {error}=await db.auth.signOut({scope:"local"});
    if(error)throw new Error("Sign out failed.");
    return signedOut;
  }
  if(password){
    const email=hostedLoginEmail(input.username);
    if(!email||typeof input.password!=="string"||!input.password||input.password.length>256)
      throw new Error("Enter your work username and password.");
    try{
      const {error}=await db.auth.signInWithPassword({email,password:input.password});
      if(error)throw new Error(sessionMessages[loginIssue(error)]);
    }catch(e){
      if(e instanceof Error&&Object.values(sessionMessages).some(msg=>msg===e.message))throw e;
      throw new Error(sessionMessages.unavailable);
    }
  }else if(input.action)throw new Error("Contact your organization administrator for access.");
  else if(sessionLocked())return signedOut;
  if(!current())return signedOut;
  const read=async()=>{
    try{
      const result=await db.auth.getSession();
      return {value:result.data.session,issue:result.error?authIssue(result.error):undefined};
    }catch(e){return {value:null,issue:authIssue(e)};}
  };
  const initial=await verifyWithRetry(read);
  if(!current())return signedOut;
  if(initial.issue)return close(initial.issue);
  const active=initial.value;
  if(!active){localLock(true);return password?{...signedOut,notice:sessionMessages.expired}:signedOut;}
  if(sessionIsExpired(active.expires_at))return close("expired");
  // Keep the first dashboard read parallel; it is never displayed before
  // both server-side authorization checks have succeeded.
  if(input.dashboardPrefetch===true||password){
    const month=currentMonthIST(Date.now()).from;
    previewFlight={owner:active.user.id,expiry:active.expires_at!,month,started,
      result:queryDashboard(active.user.id,month,started).catch(()=>undefined)};
  }
  const checked=await verifyWithRetry(async()=>{
    if(!current()||sessionIsExpired(active.expires_at))return {value:null,issue:"expired" as const};
    try{
      const [identity,rights]=await Promise.all([db.auth.getUser(),db.rpc("cns_rights",{organization})]);
      const issue=membershipIssue(active.user.id,identity.data.user,identity.error,rights.data,rights.error,rights.status);
      return {value:{user:identity.data.user,membership:rights.data},issue};
    }catch(e){return {value:null,issue:authIssue(e)};}
  });
  if(!current())return signedOut;
  if(sessionIsExpired(active.expires_at))return close("expired");
  if(checked.issue||!checked.value)return close(checked.issue??"unavailable");
  const {user,membership}=checked.value;
  if(!user?.email||!membership)return close("unavailable");
  if(password)localLock(false);
  else if(sessionLocked())return signedOut;
  const role:Role=membership.role;
  return {user:{email:user.email,username:user.email.endsWith("@transystem.co.in")?user.email.split("@")[0]:user.email,role,accessKey:accessFingerprint(membership),expires:active.expires_at!*1000},setup:false,localLogin:true};
}
const session=createSessionCoordinator(checkSession,()=>localLock(true));
function endBrowserSession(notice=sessionMessages.expired as string){
  localLock(true);
  window.dispatchEvent(new CustomEvent("tli-expired",{detail:notice}));
}
async function requireActiveSession(){
  const result=await connect().auth.getSession().catch(e=>{
    const issue=authIssue(e);if(issue==="expired")endBrowserSession();
    throw new Error(sessionMessages[issue]);
  });
  if(result.error){
    const issue=authIssue(result.error);
    if(issue==="expired")endBrowserSession();
    throw new Error(sessionMessages[issue]);
  }
  const active=result.data.session;
  if(!active||sessionLocked()||sessionIsExpired(active.expires_at)){
    endBrowserSession();
    throw new Error(sessionMessages.expired);
  }
  return active;
}

// The paged RPC verifies the authenticated caller's active membership on
// every read. Do not repeat getUser + membership REST calls for read-only
// refreshes; writes and account management retain their existing checks.
async function loadWorkspace(owner:string,fresh=false){
  if(snapshotOwner!==owner){if(snapshotOwner)clearSnapshot();snapshotOwner=owner;}
  const active=await requireActiveSession();
  if(!active.user.email||active.user.email!==owner||sessionLocked()){
    endBrowserSession(sessionMessages.changed);throw new Error(sessionMessages.changed);
  }
  if(!fresh&&workspaceFlight?.owner===owner&&workspaceFlight.actor===active.user.id&&workspaceFlight.expiry===active.expires_at)
    return workspaceFlight.result;
  const actor=active.user.id,expiry=active.expires_at!;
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
  if(sessionLocked())throw new Error(sessionMessages.expired);
  if(url==="workspace"&&input.action==="cns"&&input.op==="dashboardStart"){
    const active=await requireActiveSession();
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
    const active=await requireActiveSession();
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
    const active=await requireActiveSession();
    const {from,to}=input;
    if(typeof from!=="string"||typeof to!=="string"||!dateValid(from)||!dateValid(to)||from>to||Date.parse(to)-Date.parse(from)>86400000)
      throw new Error("Invalid recorded activity dates.");
    return queryRecordedActivity(active.user.id,from,to);
  }
  if(url==="workspace"&&input.action==="cns"&&input.op==="creationActivity"){
    const active=await requireActiveSession();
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
  if(url==="workspace"&&input.action==="cns"&&input.op==="read"){
    const active=await requireActiveSession();
    return loadWorkspace(active.user.email||"");
  }
  // This read endpoint authenticates the caller and checks Admin membership
  // itself. Avoid two redundant auth/membership HTTP requests on Email entry.
  // The save/send paths below still run all existing account checks.
  if(url==="workspace"&&input.action==="cns"&&input.op==="outlookRead"){
    await requireActiveSession();
    const {data,error}=await connect().functions.invoke("cns-online-mail",{body:input});
    if(error){
      const detail=await error.context?.json?.().catch(()=>null);
      throw new Error(detail?.error||"Online mail bridge is not yet activated.");
    }
    return data;
  }
  const {user,notice}=await session({});
  if(!user){
    endBrowserSession(notice);
    throw new Error(notice??sessionMessages.expired);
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
    if(input.op==="featureTeam"||input.op==="featureGrant"){
      if(user.role!=="Admin")throw new Error("Administrator access required.");
      const {data,error}=await connect().rpc("team_feature_access",{organization,request:input});
      if(error)throw new Error("Feature permissions unavailable. Check your administrator access and migration.");
      return data;
    }
    if(input.op==="team"||input.op==="grant"||input.op==="links"){
      const {data,error}=await connect().rpc("cns_support",{organization,request:input});
      if(error)throw new Error("Check your CNS permissions and database migration.");
      return data;
    }
    if(process.env.NEXT_PUBLIC_CNS_BACKEND==="cloudflare" && input.op==="history"){
      const active=await requireActiveSession();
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
    const active=await requireActiveSession();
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




