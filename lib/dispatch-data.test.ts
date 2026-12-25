import {expect,it} from "vitest";
import {initial,type Job} from "./cns-model";
import {dispatchData,archived,type ArchiveRow} from "./dispatch-data";
import {runCns,type Command} from "./cns-command";
import {approvalStatus,archiveKey,cnsIndex,jobKey} from "./dispatch-cns";
import {registerSheet} from "./monthly";

const today="2026-12-24";
const now=Date.parse(today);
const admin={role:"Admin",actor:"admin",update:true,create:true};
const before={cns:"",created:""},proposal={cns:"00123",created:"2026-04-02"};
function submit(target:string):Command{
  return {op:"dispatchCns",version:0,reason:"Checked against source",dispatchCns:{target,action:"Submit",before,proposal,revision:0}};
}
it("keeps historical updates pending, controls admin decisions and preserves sources",()=>{
  const a=row(),cmd=submit(archiveKey(a));
  const operator={...admin,role:"Operations",actor:"ops"};
  const pending=runCns(initial(),cmd,operator,now,[],undefined,[a]).state;
  const first=dispatchData(pending,[a],today)[0];
  expect(first.cns).toBe("");
  expect(approvalStatus(first,cnsIndex(pending))).toBe("Pending");
  const accept:Command={...cmd,version:1,dispatchCns:{...cmd.dispatchCns!,revision:1,action:"Approve"}};
  for(const role of ["Operations","Billing","Management"]){
    expect(()=>runCns(pending,accept,{...operator,role},now,[],undefined,[a])).toThrow(/denied/);
  }
  const apply=(c:Command)=>runCns(pending,c,admin,now,[],undefined,[a]).state;
  expect(()=>apply({...accept,dispatchCns:{...accept.dispatchCns!,proposal:{...proposal,cns:"OTHER"}}})).toThrow(/pending update/);
  expect(()=>apply({...accept,version:0})).toThrow(/changed/);
  const approved=apply(accept),shown=dispatchData(approved,[a],today)[0];
  expect(shown).toMatchObject(proposal);
  expect(approvalStatus(shown,cnsIndex(approved))).toBe("Approved");
  expect(a.cns).toBe("");
  const legacy={...a};
  Reflect.deleteProperty(legacy,"cns");Reflect.deleteProperty(legacy,"created");
  expect(dispatchData(approved,[legacy],today)[0]).toMatchObject(proposal);
  expect(approved.jobs).toEqual({});
  const rejected=apply({...accept,dispatchCns:{...accept.dispatchCns!,action:"Reject"}});
  expect(dispatchData(rejected,[a],today)[0].cns).toBe("");
  expect(cnsIndex(rejected).get(archiveKey(a))?.status).toBe("Rejected");
  expect(()=>runCns(initial(),cmd,admin,now)).toThrow(/unavailable/);
});
it("makes a live correction only on approval and reopens ERP verification",()=>{
  const s=initial();
  const j=s.jobs[JSON.stringify(["0001","1068"])]={active:true,trip:"0001",origin:"BID",code:"1068",cns:"009",created:"2026-04-01",erp:"Matched",issues:[]} as unknown as Job;
  const cmd=submit(jobKey(j));
  cmd.dispatchCns!.before={cns:j.cns,created:j.created};
  const pending=runCns(s,cmd,{...admin,role:"Billing"},now).state;
  expect(Object.values(pending.jobs)[0].cns).toBe("009");
  const updated=runCns(pending,{...cmd,version:1,dispatchCns:{...cmd.dispatchCns!,revision:1,action:"Approve"}},admin,now).state;
  expect(Object.values(updated.jobs)[0]).toMatchObject({...proposal,erp:"Verification Pending"});
});
function row(values:Partial<ArchiveRow>={}):ArchiveRow{
  return {source:"BID",line:2,trip:"0001",vin:"V01",invoice:"2026-03-30",dispatch:"2026-04-01",
    load:"01",vehicle:"AA",group:"GUJ",dealer:"Test",city:"City",model:"",engine:"",consigner:"",consignee:"",
    remarks:"",cns:"",created:"",basis:"Workbook date",pendingDate:"",review:false,...values};
}
it("uses matched dispatch dates and keeps held imports visible just once",()=>{
  const archive=[row({vin:""}),row({trip:"0002",vin:"V02",source:"TVPB",dispatch:"2026-05-01",group:"KERL"})];
  let s=initial();
  for(const a of archive){
    const fields={vin:a.vin,trip:a.trip,vehicle:a.vehicle,load:a.load,invoice:a.invoice,group:a.group};
    const cmd:Command={source:a.source==="BID"?"IMP-01":"IMP-02",op:"commit",version:s.version,
      headers:Object.keys(fields),rows:[{line:2,fields,cells:Object.values(fields)}]};
    s=runCns(s,cmd,admin,now,[],a.source,archive).state;
  }
  const rows=dispatchData(s,archive,today);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({status:"On hold",month:"2026-04",confirmed:false});
  expect(rows[1]).toMatchObject({month:"2026-05",confirmed:false});
  expect(Object.values(s.jobs)[0].dispatch).toBe("2026-05-01");
});
it("reads dispatch month across the FY boundary and keeps undated TVPFret separate",()=>{
  const s=initial();
  const rows=dispatchData(s,[row(),row({source:"TVPB",line:0,trip:"0002",vin:"",basis:"Awaiting load exit",dispatch:"",pendingDate:"2026-11-30",review:true}),
    row({vin:"V03",dispatch:"2026-12-25"})],today);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({month:"2026-04",dispatch:"2026-04-01",actual:0});
  expect(rows[1]).toMatchObject({month:"2026-11",dispatch:"",actual:0,review:"Review"});
  expect(registerSheet(rows).rows[0][6]).toBe("0001");
  expect(s.rows).toEqual({});
});
it("merges a matching VIN and trip once without overwriting the historical date with the live invoice",()=>{
  const s=initial();
  s.rows.live={source:"IMP-01",line:2,at:"",file:"sample",fields:{vin:" v01 ",trip:"0001",invoice:"2026-03-30",group:"GUJ"}};
  const rows=dispatchData(s,[row()],today);
  expect(rows).toHaveLength(1);
  expect(archived(rows[0])).toBe(false);
  expect(rows[0]).toMatchObject({month:"2026-04",dispatch:"2026-04-01"});
  expect(s.rows.live.fields.dispatch).toBeUndefined();
  s.rows.live.fields.dispatch="2026-04-02";
  expect(dispatchData(s,[row()],today)[0]).toMatchObject({dispatch:"2026-04-02",review:"Review"});
});
it("keeps duplicated VIN evidence, separate trips and blank VINs for review",()=>{
  const rows=dispatchData(initial(),[row(),row({trip:"0002"}),row({vin:"",line:4}),row({vin:"",line:5}),row({source:"TVPB"})],today);
  expect(rows).toHaveLength(5);
  expect(rows.every(r=>r.conflict&&!r.confirmed)).toBe(true);
});
it("locates TVPB by secondary load month while withholding its dispatch date",()=>{
  const s=initial();
  s.rows.live={source:"IMP-02",line:2,at:"",file:"sample",fields:{vin:"V01",trip:"0001",invoice:"2026-10-20",group:"KERL"}};
  s.jobs.first={active:true,origin:"TVPB",trip:"0001",dispatch:"2026-12-03"} as Job;
  const rows=dispatchData(s,[row({source:"TVPB",vin:"",line:0,dispatch:"",pendingDate:"2026-11-30"})],today);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({month:"2026-12",dispatch:"",status:"Awaiting load exit",actual:0});
  expect(dispatchData(s,[],"2026-12-02")).toHaveLength(0);
});
