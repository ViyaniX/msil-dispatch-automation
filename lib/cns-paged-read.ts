import {initial,type State} from "./cns-model.ts";
import {accessFingerprint} from "./feature-access.ts";
import type {Rights} from "./cns-command.ts";

const sections=["jobs","rows","work"] as const;
const PAGE=1000;
type Section=typeof sections[number];
type Meta={version:number;rights:Rights;logs:State["logs"];settings:State["settings"]|null;counts:Record<Section,number>};
type Page={version:number;data:Record<string,unknown>};
type Rpc=(params:{section:"meta"|Section;page_offset?:number;expected_version?:number})=>Promise<unknown>;

export type HostedWorkspace={state:State;rights:Rights};
export const sameRights=(a:Rights,b:Rights)=>a.actor===b.actor&&accessFingerprint(a)===accessFingerprint(b);

export async function readWorkspaceMeta(rpc:Rpc):Promise<Meta>{
  const meta=await rpc({section:"meta"}) as Meta;
  if(!meta||!Number.isSafeInteger(meta.version)||meta.version<0||!meta.counts||
     !meta.rights||!["Admin","Operations"].includes(meta.rights.role)||!Array.isArray(meta.logs))
    throw new Error("Invalid workspace metadata.");
  for(const section of sections){
    const count=meta.counts[section];
    if(!Number.isSafeInteger(count)||count<0||count>10000000)throw new Error("Invalid workspace count.");
  }
  return meta;
}

// A dashboard has no need for raw source rows or dispatch history. This
// projection is never returned as a writable Workspace.
export type DashboardRequirements={jobs:State["jobs"];settings:State["settings"];version:number;rights:Rights};
export async function readHostedRequirements(rpc:Rpc,expectedActor:string,pageSize=PAGE,previous?:DashboardRequirements):Promise<DashboardRequirements>{
  if(!Number.isInteger(pageSize)||pageSize<PAGE||pageSize>3000)throw new Error("Invalid page size.");
  const meta=await readWorkspaceMeta(rpc);
  if(meta.rights.actor!==expectedActor)throw new Error("Workspace membership changed. Sign in again.");
  if(previous&&previous.version===meta.version&&sameRights(previous.rights,meta.rights)&&Object.keys(previous.jobs).length===meta.counts.jobs)return previous;
  const offsets=Array.from({length:Math.ceil(meta.counts.jobs/pageSize)},(_,i)=>i*pageSize);
  const jobs:State["jobs"]=Object.create(null);
  let next=0;
  await Promise.all(Array.from({length:Math.min(3,offsets.length)},async()=>{
    while(next<offsets.length){
      const offset=offsets[next++];
      const page=await rpc({section:"jobs",page_offset:offset,expected_version:meta.version}) as Page;
      if(!page||page.version!==meta.version||!page.data||Object.keys(page.data).length!==Math.min(pageSize,meta.counts.jobs-offset))
        throw new Error("Workspace changed during loading. Retry.");
      Object.assign(jobs,page.data);
    }
  }));
  const latest=await readWorkspaceMeta(rpc);
  if(Object.keys(jobs).length!==meta.counts.jobs||latest.version!==meta.version||!sameRights(meta.rights,latest.rights)||latest.counts.jobs!==meta.counts.jobs)
    throw new Error("Workspace changed during loading. Retry.");
  return {jobs,settings:meta.settings??initial().settings,version:meta.version,rights:meta.rights};
}

export async function readHostedWorkspace(organization:string,rpc:Rpc,previous?:HostedWorkspace,parallel=3,expectedActor?:string,pageSize=PAGE,requirements?:DashboardRequirements):Promise<HostedWorkspace>{
  if(!Number.isInteger(pageSize)||pageSize<PAGE||pageSize>3000)throw new Error("Invalid page size.");
  const meta=await readWorkspaceMeta(rpc);
  if(expectedActor&&meta.rights.actor!==expectedActor)throw new Error("Workspace membership changed. Sign in again.");
  // Only reuse a complete, in-memory snapshot after a new caller-authorized
  // metadata request confirms the organization, revision, rights and counts.
  if(previous?.state.organization===organization&&previous.state.version===meta.version&&
     sameRights(previous.rights,meta.rights)&&sections.every(section=>
       Object.keys(previous.state[section]??{}).length===meta.counts[section]))
    return previous;
  const state:State={...initial(),organization,version:meta.version,logs:meta.logs,settings:meta.settings??initial().settings,work:{}};
  // Reuse a complete projection only after the same authorized metadata confirms revision, rights and count.
  const reuseJobs=!!requirements&&requirements.version===meta.version&&sameRights(requirements.rights,meta.rights)&&Object.keys(requirements.jobs).length===meta.counts.jobs;
  const queue:{section:Section;offset:number;count:number}[]=[];
  for(const section of sections){
    if(section==="jobs"&&reuseJobs)continue;
    const count=meta.counts[section];
    for(let offset=0;offset<count;offset+=pageSize)queue.push({section,offset,count:Math.min(pageSize,count-offset)});
  }
  // Bound query concurrency on the free database. Reject incomplete or stale
  // snapshots instead of showing partial data as if it were the full workspace.
  let index=0;
  const maps:Record<Section,Record<string,unknown>>={jobs:Object.create(null),rows:Object.create(null),work:Object.create(null)};
  if(reuseJobs&&requirements)maps.jobs=requirements.jobs;
  await Promise.all(Array.from({length:Math.min(Math.max(1,Math.min(4,Math.floor(parallel)||3)),queue.length)},async()=>{
    while(index<queue.length){
      const task=queue[index++];
      const result=await rpc({section:task.section,page_offset:task.offset,expected_version:meta.version}) as Page;
      if(!result||result.version!==meta.version||!result.data||Object.keys(result.data).length!==task.count)
        throw new Error("Workspace changed during loading. Retry.");
      Object.assign(maps[task.section],result.data);
    }
  }));
  // Catch duplicate keys across pages as well as a concurrent revision change.
  for(const section of sections)if(Object.keys(maps[section]).length!==meta.counts[section])
    throw new Error("Workspace incomplete. Retry.");
  const latest=await readWorkspaceMeta(rpc);
  if(latest.version!==meta.version||!sameRights(latest.rights,meta.rights)||sections.some(section=>latest.counts?.[section]!==meta.counts[section]))
    throw new Error("Workspace changed during loading. Retry.");
  return {state:{...state,jobs:maps.jobs as State["jobs"],rows:maps.rows as State["rows"],work:maps.work as State["work"]},rights:meta.rights};
}


// Export changes only the audit revision. Never patch a different revision or
// different membership; fall back to an authorized full reload in that case.
export function applyExportAudit(previous:HostedWorkspace|undefined,expected:unknown,
  result:{version:number;rights:Rights;log:State["logs"][number]}):HostedWorkspace|undefined{
  if(!previous||previous.state.version!==expected||result.version!==previous.state.version+1||
    !result.rights||!sameRights(previous.rights,result.rights)||!result.log||
    result.log.source!=="export"||result.log.actor!==result.rights.actor)return undefined;
  return {rights:result.rights,state:{...previous.state,version:result.version,
    logs:[result.log,...previous.state.logs].slice(0,200)}};
}

