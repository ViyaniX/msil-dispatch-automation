import {initial,type State} from "../lib/cns-model";
import type {Rights} from "../lib/cns-command";

const sections=["jobs","rows","work"] as const;
const PAGE=1000;
type Section=typeof sections[number];
type Meta={version:number;rights:Rights;logs:State["logs"];settings:State["settings"]|null;counts:Record<Section,number>};
type Page={version:number;data:Record<string,unknown>};
type Rpc=(params:{section:"meta"|Section;page_offset?:number;expected_version?:number})=>Promise<unknown>;

export async function readHostedWorkspace(organization:string,rpc:Rpc){
  const meta=await rpc({section:"meta"}) as Meta;
  if(!meta||!Number.isSafeInteger(meta.version)||meta.version<0||!meta.counts||
     !meta.rights||!["Admin","Operations"].includes(meta.rights.role)||!Array.isArray(meta.logs))
    throw new Error("Invalid workspace metadata.");
  const state:State={...initial(),organization,version:meta.version,logs:meta.logs,settings:meta.settings??initial().settings,work:{}};
  const queue:{section:Section;offset:number;count:number}[]=[];
  for(const section of sections){
    const count=meta.counts[section];
    if(!Number.isSafeInteger(count)||count<0||count>10000000)throw new Error("Invalid workspace count.");
    for(let offset=0;offset<count;offset+=PAGE)queue.push({section,offset,count:Math.min(PAGE,count-offset)});
  }
  // Bound query concurrency on the free database. Reject incomplete or stale
  // snapshots instead of showing partial data as if it were the full workspace.
  let index=0;
  const maps:Record<Section,Record<string,unknown>>={jobs:Object.create(null),rows:Object.create(null),work:Object.create(null)};
  await Promise.all(Array.from({length:Math.min(3,queue.length)},async()=>{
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
  const latest=await rpc({section:"meta"}) as Meta;
  if(latest.version!==meta.version||sections.some(section=>latest.counts?.[section]!==meta.counts[section]))
    throw new Error("Workspace changed during loading. Retry.");
  return {state:{...state,jobs:maps.jobs as State["jobs"],rows:maps.rows as State["rows"],work:maps.work as State["work"]},rights:meta.rights};
}
