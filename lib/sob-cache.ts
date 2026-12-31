import type {Snapshot} from "./monthly.ts";

// Every snapshot is immutable once approved. Use the highest complete
// revision, not the number/date of reports, to fetch subsequent imports.
export function sobRevision(rows:Snapshot[]):number|undefined{
  if(rows.some(v=>!Number.isSafeInteger(v.version)||v.version<0))return undefined;
  return rows.reduce((max,v)=>Math.max(max,v.version),0);
}
export function mergeSobRead(previous:Snapshot[]|undefined,incoming:Snapshot[],delta:boolean):Snapshot[]{
  if(delta&&!previous)throw new Error("Missing SOB cache. Refresh.");
  const cursor=previous?sobRevision(previous):undefined;
  if(delta&&cursor===undefined)throw new Error("Invalid SOB cache. Refresh.");
  const ids=new Set<string>();
  for(const row of incoming){
    if(!row||row.kind!=="sob"||!row.approved||typeof row.id!=="string"||!Number.isSafeInteger(row.version)||row.version<0||ids.has(row.id)||delta&&row.version<=cursor!)
      throw new Error("Invalid SOB snapshot response.");
    ids.add(row.id);
  }
  if(!delta)return incoming;
  if(!incoming.length)return previous!;
  if(previous!.some(v=>ids.has(v.id)))throw new Error("SOB revision conflict. Refresh.");
  return [...previous!,...incoming];
}
