import {businessKey,dateOnly,dateValid,id,norm} from "./cns-model.ts";
import type {Historical,HistoryFile,Snapshot} from "./dispatch-history.ts";
import {readPortalFile} from "./msil-file.ts";

type ExitRow={line:number;trip:string;load:string;vehicle:string;vin:string;exit:string;transporter:string};
export type ExitBatch=HistoryFile&{source:"EXIT";rows:ExitRow[]};

export function exitColumn(headers:string[]){
  const indexes=headers.flatMap((h,i)=>["SECLOADEXITDATE","LOADEXITDATE"].includes(norm(h))?[i]:[]);
  if(indexes.length>1)throw new Error("Choose one secondary load exit date column.");
  return indexes[0]??-1;
}
export function exitReport(grid:string[][],file:string):ExitBatch{
  const header=grid.slice(0,25).findIndex(h=>exitColumn(h)>=0);
  if(header<0)throw new Error("Select a TVP exit report with LOAD_EXIT_DATE or SEC_LOAD_EXIT_DATE.");
  const headers=grid[header].map(norm);
  function column(...names:string[]){
    const positions=headers.flatMap((h,i)=>names.includes(h)?[i]:[]);
    if(positions.length!==1)throw new Error("Expected one "+names[0]+" column in the TVP exit report.");
    return positions[0];
  }
  const trip=column("TRIPNUMBER","TRIPNO","TRIP"),load=column("SECLOADNO"),vehicle=column("SECCARRIERNO","SECREGNO");
  const vin=column("VIN","VINNUMBER"),exit=exitColumn(headers),tpt=headers.indexOf("SECTPT");
  const rows=grid.flatMap((r,i)=>i<=header||!r.some(Boolean)?[]:[{
    line:i+1,trip:id(r[trip]),load:id(r[load]),vehicle:norm(r[vehicle]),vin:id(r[vin]),
    exit:dateOnly(r[exit]||""),transporter:id(r[tpt])
  }]);
  if(!rows.length)throw new Error("No TVP exit rows found.");
  return {source:"EXIT",grid,file,header,rows};
}
export async function readExits(file:File){
  return exitReport(await readPortalFile(file),file.name);
}

// A load can cover several trips. Require the trip and secondary vehicle as well.
export function exitLookup(snapshot:Snapshot,transporters:string[]){
  const index=new Map<string,(ExitRow&{file:string;dedicated:boolean})[]>();
  const allowed=new Set(transporters.map(norm));
  function add(row:ExitRow,file:string,dedicated:boolean){
    if(!row.trip||row.transporter&&!allowed.has(norm(row.transporter)))return;
    const key=businessKey(row.trip,row.load);
    if(!index.has(key))index.set(key,[]);
    index.get(key)!.push({...row,file,dedicated});
  }
  for(const b of snapshot.exits||[])for(const r of b.rows)add(r,b.file,true);
  for(const b of snapshot.freight||[])if(b.source==="IMP-05")for(const r of b.rows){
    if(r.exit)add({...r,exit:r.exit,transporter:""},b.file,false);
  }
  return (r:Historical)=>{
    const candidates=index.get(businessKey(id(r.trip),id(r.load)))||[];
    const matches=candidates.filter(e=>r.load&&r.vehicle&&norm(e.vehicle)===norm(r.vehicle)&&
      (!e.dedicated||e.vin)&&(!r.vin||!e.vin||id(e.vin)===id(r.vin)));
    const dates=new Set(matches.map(e=>e.exit));
    const date=matches[0]?.exit||"";
    const issue=!candidates.length?"Exit pending":!matches.length?"Check exit VIN or carrier":
      dates.size>1?"Conflicting exits":!dateValid(date)?"Invalid exit date":"";
    return {date:issue?"":date,issue,files:(matches.length?matches:candidates).map(e=>e.file+" #"+e.line).join(", ")};
  };
}
