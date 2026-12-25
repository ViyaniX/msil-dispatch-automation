import type {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {existsSync,readFileSync} from "node:fs";
import {z} from "zod";
import {limits} from "./cns-limits.ts";
import {monthlyReport} from "./dispatch-history.ts";
import type {ArchiveRow} from "./dispatch-data.ts";
import type {Historical,Snapshot} from "./dispatch-history.ts";
import type {Settings} from "./cns-model.ts";
import {missingTrips} from "./history-dispatch-check.ts";
import {exitLookup,exitReport} from "./history-exit.ts";
import {freightReport} from "./history-freight.ts";
import type {User} from "./permissions.ts";

const cell=z.string().max(limits.cellChars).refine(s=>!s.includes("\0"));
const upload=z.object({
  source:z.enum(["BID","TVPB","IMP-03","IMP-04","IMP-05","EXIT"]),file:cell.refine(s=>!!s.trim()),
  grid:z.array(z.array(cell).max(limits.columns)).min(2).max(limits.rows+1)
    .refine(grid=>grid.reduce((n,r)=>n+r.length,0)<=limits.cells)
});
function prepare({source,file,grid}:z.infer<typeof upload>){
  const report=source==="EXIT"?exitReport(grid,String(file)):source==="BID"||source==="TVPB"?monthlyReport(grid,file,source):freightReport(grid,file,source);
  const raw=JSON.stringify(grid);
  return {source,file,raw,header:report.header!,entries:JSON.stringify(report.rows),
    digest:createHash("sha256").update(raw).digest("hex")};
}

// Only operational columns are exposed to workspace readers. The original grids
// and admin comparison tools stay behind historyAction's separate permission.
export function dispatchArchive(db:DatabaseSync,root:string,settings:Settings):ArchiveRow[]{
  const path=join(root,"dispatch-history.json");
  if(!existsSync(path))return [];
  const snapshot:Snapshot={...JSON.parse(readFileSync(path,"utf8")),batches:[],freight:[],exits:[]};
  if(db.prepare("select 1 from sqlite_master where type='table' and name='historical_imports'").get()){
    const batches=db.prepare("select source,raw from historical_imports where removed is null and source in ('IMP-03','IMP-04','IMP-05','EXIT') order by id");
    for(const {source,raw} of batches.iterate()){
      const grid=JSON.parse(String(raw));
      if(source==="EXIT")snapshot.exits!.push(exitReport(grid,"Exit"));
      else if(source==="IMP-03"||source==="IMP-04"||source==="IMP-05"){
        const {rows}=freightReport(grid,"TVPFret",source);
        snapshot.freight!.push({source,rows,file:"TVPFret"});
      }
    }
  }
  const lookup=exitLookup(snapshot,settings.tli);
  function project(r:Historical,pendingDate=""):ArchiveRow{
    const exit=r.source==="TVPB"?lookup(r):undefined;
    const dispatch=exit?.date||r.dispatch||"";
    const basis=exit?.date?"Load exit":dispatch?"Workbook date":r.source==="TVPB"?"Awaiting load exit":"Awaiting dispatch";
    const {source,line,trip,vin,invoice,vehicle,load,group,dealer,city,engine,model,consignee,consigner,remarks,delivery,freight,cns,created}=r;
    const review=!!(!line||r.errors?.length||r.merged?.vin||exit?.issue&&exit.issue!=="Exit pending");
    return {source,line,trip,vin,invoice,vehicle,load,group,dealer,city,engine,model,consignee,consigner,remarks,delivery,freight,cns,created,
      basis,dispatch,pendingDate,review};
  }
  return [...snapshot.rows.map(r=>project(r)),...missingTrips(snapshot,settings,lookup).map(a=>project(a.record,a.date))];
}

export function historyAction(db:DatabaseSync,user:User,input:Record<string,unknown>,root:string,now:number){
  if(user.role!=="Admin")return {status:403,body:{error:"Administrator access required."}};
  const path=join(root,"dispatch-history.json");
  if(!existsSync(path))return {status:404,body:{error:"No historical workbook has been staged on this server."}};
  // Keep the earlier partial comparison separate. Only explicit uploads enter the new report.
  db.exec(`
    create table if not exists historical_monthly(id integer primary key autoincrement,source text,file text,entries text,actor text,at integer,removed integer);
    create table if not exists historical_imports(
      id integer primary key autoincrement,source text not null,file text not null,digest text not null,
      header integer not null,raw text not null,entries text not null,actor text not null,at integer not null,removed integer);
    create unique index if not exists historical_import_unique on historical_imports(source,digest) where removed is null;
  `);
  const previous=input.previous===true;
  function load(){
    const snapshot=JSON.parse(readFileSync(path,"utf8"));
    const sql=previous?"select id,source,file,entries from historical_monthly":"select id,source,file,raw,header from historical_imports";
    const all=db.prepare(sql+" where removed is null order by id").all()
      .map(({id,source,file,entries,header,raw})=>{
        // Re-project older uploads too, without rewriting stored data or returning the raw grid.
        if(previous)return {id,source,file,rows:JSON.parse(String(entries))};
        const grid=JSON.parse(String(raw));
        const report=source==="EXIT"?exitReport(grid,String(file)):source==="BID"||source==="TVPB"?monthlyReport(grid,String(file),source):
          freightReport(grid,String(file),source as "IMP-03"|"IMP-04"|"IMP-05");
        return {id,source,file,header,rows:report.rows};
      });
    return {...snapshot,exits:all.filter(r=>r.source==="EXIT"),batches:all.filter(r=>r.source==="BID"||r.source==="TVPB"),freight:all.filter(r=>String(r.source).startsWith("IMP-"))};
  }
  if(input.op==="historyFile"){
    const file=typeof input.id==="number"&&db.prepare("select raw from historical_imports where id=? and removed is null").get(input.id);
    return file?{status:200,body:{grid:JSON.parse(String(file.raw))}}:{status:404,body:{error:"File unavailable. Refresh the import list."}};
  }
  let added=0;
  if(input.op==="historyAdd"){
    const parsed=z.array(upload).min(1).max(36).safeParse(input.batches??[input.batch]);
    if(previous||!parsed.success)return {status:400,body:{error:"Check the source, file count and report size. Reload to upload complete reports."}};
    // Rebuild the comparison from validated cells. Never trust a client-supplied projection.
    let reports;
    try{reports=parsed.data.map(prepare);}
    catch(e){return {status:400,body:{error:e instanceof Error?e.message:"Invalid historical report."}};}
    const insert=db.prepare(`insert into historical_imports(source,file,raw,header,entries,digest,actor,at)
      values(?,?,?,?,?,?,?,?) on conflict(source,digest) where removed is null do nothing`);
    for(const {source,file,raw,header,entries,digest} of reports){
      const result=insert.run(source,file,raw,header,entries,digest,user.email,now);
      if(!result.changes)continue;
      db.prepare("insert into events values(?,?,?,?)").run(now,user.email,"Historical import saved",source+" #"+result.lastInsertRowid);
      added++;
    }
    if(!added)return {status:409,body:{error:"These reports are already saved for this source."}};
  }else if(input.op==="historyRemove"){
    const table=previous?"historical_monthly":"historical_imports";
    if(typeof input.id!=="number"||!db.prepare("update "+table+" set removed=? where id=? and removed is null").run(now,input.id).changes)
      return {status:409,body:{error:"Report already removed. Reload the comparison."}};
    db.prepare("insert into events values(?,?,?,?)").run(now,user.email,previous?"Historical comparison removed":"Historical import removed","#"+input.id);
  }
  return {status:200,body:{...load(),added}};
}
