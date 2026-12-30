import {it,expect} from "vitest";
import {createHash} from "node:crypto";
import * as XLSX from "xlsx";
import {initial,mapping,type State} from "./cns-model";
import {dataRows,readPortalFile} from "./msil-file";
import {runCns,type Command} from "./cns-command";
import {batchesOf,fiscal,fyMonths,issuesOf,official,register,registerSheet,totals,type Snapshot} from "./monthly";
import {hashInput} from "./monthly-command";
import {workbook} from "./cns-export";
const admin={actor:"admin",role:"Admin",create:true,update:true},now=Date.UTC(2026,11,24);
const headers=["Trip No","VIN Number","Load No","Carrier No","Invoice Date","Exclusive Group","Dealer Name","TRIP FREIGHT"];
const cells=["0001"," v01 ","001","KA01","01-Apr-26","GUJ","Test","100.50"];
function upload(lines=[cells],source:"IMP-01"|"IMP-02"="IMP-01"):Command{
  return {op:"commit",period:"2026-04",source,headers,file:"test.csv",rows:dataRows([headers,...lines],0,mapping(source,headers),source)};
}
function apply(s:State,cmd:Command,role="Admin"){
  return runCns(s,{reason:"Reviewed",version:s.version,...cmd},{...admin,role},now,[],createHash("sha256").update(hashInput(cmd)).digest("hex"));
}
it("uses April to March windows, dispatch before invoice and blank secondary dates",()=>{
  expect(fiscal("2027-03")).toBe(2026);expect(fiscal("2027-04")).toBe(2027);
  expect(fyMonths(2026).slice(-3)).toEqual(["2027-01","2027-02","2027-03"]);
  const s=apply(initial(),upload()).state;
  expect(register(s)[0]).toMatchObject({vin:"V01",trip:"0001",dispatch:"2026-04-01",status:"Provisional",actual:0});
  expect(register(apply(initial(),upload([cells],"IMP-02")).state)[0]).toMatchObject({dispatch:"",month:"2026-04",actual:0});
  expect(apply(s,upload()).changes).toHaveLength(0);
  expect(()=>apply(s,{...upload(),version:0})).toThrow(/Refresh/);
  expect(()=>apply(s,upload(),"Management")).toThrow(/denied/);
  expect(()=>apply(s,upload(),"Billing")).toThrow(/denied/);
  expect(apply(s,{...upload(),period:""}).changes).toHaveLength(0);
  expect(()=>apply(s,{...upload(),rows:[{line:2,fields:{sourceOrigin:"TVPB"},cells}]})).toThrow(/origin/);
});
it("detects months by row and ignores obsolete month selections on reupload",()=>{
  const cmd=upload([cells,["0002","V02","002","KA02","31-May-26","GUJ","Next","40"]]);
  delete cmd.period;
  const s=apply(initial(),cmd).state;
  expect(Object.values(s.rows).map(e=>e.meta?.period)).toEqual(["2026-04","2026-05"]);
  expect(batchesOf(s)[0].period).toBe("2026-04 to 2026-05");
  expect(apply(s,{...cmd,period:"2026-12"}).changes).toHaveLength(0);
});
it("quarantines blank, repeated and cross-cluster VINs",()=>{
  const s=apply(initial(),upload([cells,cells,["02","","03","XX","01-Apr-26","GUJ"]])).state;
  expect(issuesOf(s).length).toBeGreaterThanOrEqual(2);
  expect(register(s)).toHaveLength(2);expect(totals(register(s)).missing).toBe(1);
  expect(Object.keys(s.jobs)).toHaveLength(0);
  const other=apply(s,upload([cells],"IMP-02")).state;
  expect(issuesOf(other).some(i=>i.reason.includes("another origin"))).toBe(true);
  expect(totals(register(other)).actual).toBe(0);
});
it("preserves manual values and records independent decisions with explicit resolution",()=>{
  const s=apply(initial(),upload([cells,["002","V02","001","KA01","01-Apr-26","GUJ"]])).state;
  const selection=register(s).map(({key,version})=>({key,version}));
  const patch={dispatch:"2026-05-02",remarks:"Keep",tripFreight:"555",delivery:"2026-05-04"};
  expect(()=>apply(s,{op:"dispatchEdit",selection,patch},"Operations")).toThrow(/one dispatch record/);
  const edited=selection.reduce((state,row)=>apply(state,{op:"dispatchEdit",selection:[row],patch},"Operations").state,s);
  expect(totals(register(edited)).actual).toBe(2);
  expect(register(edited).every(r=>r.month==="2026-05")).toBe(true);
  expect(()=>apply(edited,{op:"dispatchRollback",batch:batchesOf(s)[0].id})).toThrow(/Later/);
  let next=apply(edited,upload([[...cells.slice(0,6),"New dealer","430"]])).state;
  expect(register(next)[0]).toMatchObject({remarks:"Keep",freight:"555.00",delivery:"2026-05-04",dealer:"Test"});
  for(const review of issuesOf(next)){
    const action={op:"dispatchReview",reviewId:review.id};
    next=apply(next,{...action,decision:"under_review"}).state;
    next=apply(next,{...action,decision:review.field==="dealer"?"corrected":"rejected",value:"Checked dealer"}).state;
    expect(register(next)[0].conflict).toBe(true);
    next=apply(next,{...action,decision:"resolved"}).state;
  }
  expect(register(next)[0]).toMatchObject({dealer:"Checked dealer",freight:"555.00",conflict:false});
  const changed=apply(next,upload([[...cells.slice(0,6),"Accepted","555"]])).state;
  const accepted=apply(changed,{op:"dispatchReview",reviewId:issuesOf(changed).find(i=>i.status==="pending")!.id,decision:"approved"}).state;
  expect(register(accepted)[0].dealer).toBe("Accepted");
  expect(()=>apply(s,{op:"dispatchRollback",batch:batchesOf(s)[0].id},"Operations")).toThrow(/denied/);
  const undo=apply(s,{op:"dispatchRollback",batch:batchesOf(s)[0].id}).state;
  expect(register(undo)).toHaveLength(0);expect(Object.values(undo.jobs).some(j=>j.active)).toBe(false);
});
it("leaves an issued CNS and actuals intact on a conflicting reimport",()=>{
  const initialUpload=upload();
  initialUpload.headers=[...headers,"Destination City"];
  initialUpload.rows![0].fields.city="Sample City";
  initialUpload.rows![0].cells=[...cells,"Sample City"];
  const s=apply(initial(),initialUpload).state;
  const row=register(s)[0];
  const confirmed=apply(s,{op:"dispatchEdit",selection:[{key:row.key,version:row.version}],patch:{dispatch:"2026-04-02",remarks:"Manual gate check"}}).state;
  const saved=apply(confirmed,{op:"manual",rows:[{line:1,fields:{trip:"0001",code:"1068",cns:"0012",created:"2026-04-02"}}]},"Billing").state;
  const updated=upload();
  updated.headers=[...headers,"Dispatch Date","CNS Number","CNS Date","Remarks"];
  const first=updated.rows![0];
  first.fields={...first.fields,dispatch:"03-May-26",cns:"555",created:"03-May-26",remarks:"Change"};
  first.cells=[...first.cells!,"03-May-26","555","03-May-26","Change"];
  const next=apply(saved,updated).state;
  expect(register(next)[0]).toMatchObject({dispatch:"2026-04-02",month:"2026-04",remarks:"Manual gate check",actual:1,cns:"0012",created:"2026-04-02",conflict:true});
  expect(issuesOf(next).map(v=>v.field)).toEqual(expect.arrayContaining(["cns","created","remarks","dispatch"]));
  expect(()=>apply(next,{op:"dispatchEdit",selection:[{key:row.key,version:1}],patch:{remarks:"Bad"}})).toThrow(/Stale/);
  expect(()=>apply(next,{op:"dispatchReview",reviewId:issuesOf(next)[0].id,decision:"approved"},"Billing")).toThrow(/denied/);
});
it("assigns matched SEC_LOAD_DATE to TVPB without confirming dispatch actuals",()=>{
  const s=apply(initial(),upload([cells],"IMP-02")).state;
  const updated=apply(s,{op:"commit",source:"IMP-05",file:"freight",rows:[{line:2,fields:{trip:"0001",secondLoad:"001",secondVehicle:"KA01",secondDate:"30-Apr-26",trans:"Test",secondaryGrossFreight:"55"}}]}).state;
  expect(register(updated)[0]).toMatchObject({dispatch:"2026-04-30",confirmed:false,actual:0});
  expect(Object.values(updated.jobs)[0]).toMatchObject({dispatch:"2026-04-30",provisional:true});
  expect(Object.values(updated.jobs)[0].secondaryInfo?.sourceDate).toBe("2026-04-30");
});
it("uses only compatible latest SOB revisions and weights from totals",()=>{
  const a:Snapshot={kind:"sob",approved:true,id:"1",cluster:"BID",group:"KT",from:"2026-04-01",to:"2026-04-30",asOf:"2026-04-10",actual:5,target:9.02,version:1,at:"",actor:"",file:""};
  const result=official([a,{...a,actual:10,version:2},{...a,group:"GUJ",target:0.98},{...a,from:"2026-04-02",actual:50}],a.from,a.to,a.to);
  expect(result).toMatchObject({actual:15,target:10,attainment:150});
  expect(official([{...a,target:0}],a.from,a.to,a.to)?.attainment).toBeNull();
});
it("preserves merged cell provenance, text identifiers, escaped export and workbook totals",async()=>{
  const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet([headers,cells,["002","V02","","KA01","01-Apr-26","GUJ"]]);
  sheet["!merges"]=[XLSX.utils.decode_range("C2:C3")];XLSX.utils.book_append_sheet(book,sheet,"BID");
  for(const type of ["xls","xlsx"] as const){
    const g=await readPortalFile(new File([XLSX.write(book,{type:"array",bookType:type})],"sample."+type));
    const rows=dataRows(g,0,mapping("IMP-01",g[0]),"IMP-01");
    expect(rows[1].merged).toContain("load");expect(rows[1].fields.load).toBe("001");expect(rows[1].cells?.[2]).toBe("");
  }
  const s=apply(initial(),upload([[...cells.slice(0,6),"=TEST","100.50"]])).state;
  const output=registerSheet(register(s));
  expect(output.rows[0]).toContain("'=TEST");
  const b=await workbook([output],now);
  expect(b.getWorksheet("Dispatch register")?.rowCount).toBe(totals(register(s)).rows+1);
},60000);
