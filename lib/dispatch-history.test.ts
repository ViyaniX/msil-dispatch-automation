import {tripIndex,matchFreight,eligibleFreight,readFreight} from "./history-freight";
import {it,expect} from "vitest";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {compareHistory,readMonthly,type Historical,type Batch} from "./dispatch-history";
import {historyAction} from "./dispatch-history-local";
import {monthlyHeaders} from "./dispatch-history";
import {monthlyWorkbook,prepareMonths} from "./history-monthly-report";
import * as XLSX from "xlsx";
import {dispatchAudit,dispatchSheets} from "./history-dispatch-check";
import {exitReport} from "./history-exit";
import {initial} from "./cns-model";
const row:Historical={line:2,source:"BID",vin:"0a",trip:"0001",load:"02",vehicle:"KA 01",engine:"E",invoice:"2026-03-29",
  dispatch:"2026-04-01",month:"April",year:"2026",created:"",cns:"001",merged:{trip:1},errors:[],formula:[],
  consigner:"",consignee:"",remarks:"",city:"",dealer:"",group:"",model:""};
const batch:Batch={file:"x.csv",source:"BID",rows:[{...row,vin:" 0A ",vehicle:"KA01"}]};
it("keeps movement, trip identifiers and VIN uniqueness independent of month and load",()=>{
  const a=compareHistory([row],[batch,batch]);
  expect(a.results[0].status).toBe("Matched");
  expect(a.results[0].matches).toHaveLength(1);
  expect(compareHistory([row],[{...batch,source:"TVPB"}]).results[0].status).toBe("Review");
  expect(compareHistory([row,row],[batch]).results.every(r=>r.status==="Review")).toBe(true);
  expect(compareHistory([row],[{...batch,rows:[row,row]}]).results[0].status).toBe("Review");
  expect(compareHistory([{...row,vin:""}],[batch]).results[0].reason).toContain("Missing VIN");
  expect(compareHistory([row],[{...batch,rows:[{...row,trip:"1"}]}]).results[0].reason).toContain("Trip");
  expect(compareHistory([row],[]).results[0].status).toBe("Waiting");
});
it("reads only the intended monthly layout and preserves leading zeros",async()=>{
  const file=(s:string)=>new File([s],"x.csv");
  const text="Trip No,VIN Number,Load No,Regn No,Invoice Date\n0001,0a,02,KA01,29-Mar-2026";
  expect((await readMonthly(file(text),"BID")).rows[0]).toMatchObject({trip:"0001",invoice:row.invoice,load:"02"});
  const outside=await readMonthly(file(text.replace("Mar","Dec")),"BID");
  expect(outside.rows).toHaveLength(1);
  expect(compareHistory([row],[outside]).results[0].status).toBe("Waiting");
  await expect(readMonthly(file(text.replace("Trip No","CNS_NO")),"BID")).rejects.toThrow(/Monthly/);
});
it("isolates historical reports, denies non-admin users and supports removal",()=>{
  const root=mkdtempSync(join(tmpdir(),"historical-")),db=new DatabaseSync(":memory:");
  const user={role:"Admin" as const,expires:1,email:"admin@example.test"};
  try{
    db.exec("create table events(at,actor,action,subject)");
    writeFileSync(join(root,"dispatch-history.json"),JSON.stringify({file:"book.xlsx",rows:[row]}));
    expect(historyAction(db,{...user,role:"Billing"},{op:"historyRead"},root,1).status).toBe(403);
    const upload={source:"BID",file:"x.csv",grid:[["Trip No","VIN Number","Load No","Regn No","Invoice Date"],["0001","0a","02","KA01","29-Mar-2026"]]};
    const call=(op:string)=>historyAction(db,user,{op,batch:upload,id:1},root,1);
    expect(call("historyAdd").status).toBe(200);
    expect(call("historyAdd").status).toBe(409);
    expect(call("historyRead").body).toMatchObject({batches:[{source:"BID",id:1}]});
    expect(call("historyRemove").body).toMatchObject({batches:[],rows:[row]});
    expect(db.prepare("select count(*) n from events").get()?.n).toBe(2);
  }finally{db.close();rmSync(root,{recursive:true,force:true});}
});

it("joins TVPFret by movement and Trip No across invoices, never reusing another load or summing per VIN",async()=>{
  const records=[{...row,group:"TVPB"},{...row,group:"TVPB",vin:"0B"}];
  const index=tripIndex({file:"book",rows:records,batches:[]});
  const file=new File(["TRIP NO,LOAD_NO,REGN_NO,INV_DATE,PRIM_FRET_AMT,SEC_FRET_AMT,QTY\n0001,02,KA01,29-Mar-26,400,90,2\n1,02,KA01,29-Mar-26,650,30,2"],"yard.csv");
  const b=await readFreight(file,"IMP-03");
  expect(b.rows).toHaveLength(2);
  expect(eligibleFreight(index,b)).toHaveLength(1);
  expect(eligibleFreight(index,{...b,source:"IMP-04"})).toHaveLength(0);
  expect(matchFreight(index,[b,b])).toMatchObject([{status:"Matched",amount:"400.00",second:"90.00"}]);
  expect(matchFreight(index,[b,{...b,rows:[{...b.rows[0],amount:"700.00"}]}])[0]).toMatchObject({status:"Review",amount:""});
  expect(matchFreight(index,[{...b,rows:[{...b.rows[0],vehicle:"Other"}]}])[0].status).toBe("Review");
  await expect(readFreight(file,"IMP-05")).rejects.toThrow(/layout/);
});

it("retains complete reports in isolation and joins later monthly trips without re-upload",()=>{
  const root=mkdtempSync(join(tmpdir(),"history-")),db=new DatabaseSync(":memory:");
  const user={role:"Admin" as const,expires:1,email:"admin@example.test"};
  const call=(input:Record<string,unknown>)=>historyAction(db,user,input,root,1);
  try{
    db.exec("create table events(at,actor,action,subject)");
    writeFileSync(join(root,"dispatch-history.json"),JSON.stringify({file:"book.xlsx",rows:[]}));
    const freight={source:"IMP-03",file:"first.csv",grid:[
      ["Report"],["TRIP NO","LOAD_NO","REGN_NO","INV_DATE","PRIM_FRET_AMT","Unmapped"],
      ["0001","02","KA01","29-Mar-2026","400","00089"],
      ["0001","02","KA01","29-Dec-2026","500","outside"],
      ["","02","KA01","invalid","800","missing"]]};
    const monthly={source:"BID",file:"second.csv",grid:[
      ["Trip No","VIN Number","Load No","Regn No","Invoice Date","Exclusive Group","Extra"],
      ["0001","0a","02","KA01","29-Mar-2026","TVPB","one"],["0002","0b","03","KA02","29-Dec-2026","TVPB","two"]]};
    expect(call({op:"historyAdd",batches:[freight,{...monthly,grid:[["wrong"],["1"]]}]}).status).toBe(400);
    expect(call({op:"historyRead"}).body.freight).toHaveLength(0);
    expect(call({op:"historyAdd",batch:freight}).status).toBe(200);
    expect(call({op:"historyAdd",batch:{...freight,file:"renamed.csv"}}).status).toBe(409);
    expect(call({op:"historyFile",id:1}).body.grid).toEqual(freight.grid);
    expect(historyAction(db,{...user,role:"Management"},{op:"historyFile",id:1},root,1).status).toBe(403);
    expect(call({op:"historyRead",previous:true}).body.freight).toHaveLength(0);
    call({op:"historyAdd",batch:monthly});
    const exit={source:"EXIT",file:"exit.csv",grid:[["TRIP_NUMBER","VIN","SEC_LOAD_NO","SEC_CARRIER_NO","LOAD_EXIT_DATE"],["0001","a","02","KA01","1-Jun-26"]]};
    expect(call({op:"historyAdd",batch:exit}).status).toBe(200);
    expect(call({op:"historyAdd",batch:exit}).status).toBe(409);
    const stored=call({op:"historyRead"}).body;
    expect(stored.exits[0].rows[0]).toMatchObject({trip:"0001",exit:"2026-06-01"});
    expect(stored.batches).toHaveLength(1);
    expect(stored.freight[0].rows).toHaveLength(3);
    expect(stored.freight[0].grid).toBeUndefined();
    expect(call({op:"historyFile",id:stored.batches[0].id}).body.grid).toEqual(monthly.grid);
    expect(matchFreight(tripIndex(stored),stored.freight)).toMatchObject([{status:"Matched",amount:"400.00"}]);
    expect(call({op:"historyRemove",id:1}).body.freight).toHaveLength(0);
    expect(call({op:"historyFile",id:1}).status).toBe(404);
    expect(call({op:"historyAdd",batch:freight}).status).toBe(200);
  }finally{db.close();rmSync(root,{recursive:true,force:true});}
});
it("uses secondary TRIP, SEC_LOAD_NO, SEC_REG_NO and gross SEC_FRET_AMT",async()=>{
  const index=tripIndex({file:"book",rows:[{...row,source:"TVPB"}],batches:[]});
  const file=new File(["TRIP,LOAD_NO,REGN_NO,INV_DATE,PRIM_FRET_AMT,SEC_LOAD_NO,SEC_REG_NO,SEC_FRET_AMT,SEC_CONS\n0001,99,XX,29-Mar-26,200,02,KA01,80.25,T335"],"secondary.csv");
  const b=await readFreight(file,"IMP-05");
  expect(matchFreight(index,[b])[0]).toMatchObject({status:"Matched",amount:"80.25"});
  await expect(readFreight(file,"IMP-03")).rejects.toThrow(/layout/);
  expect(compareHistory([row],[{...batch,rows:[{...row,vin:"other"}]}]).results[0].reason).toContain("Trip found");
});

it("checks dispatch by trip and reports each load once despite multiple trips and 1069 legs",async()=>{
  const rows:Historical[]=[
    {...row,group:"TVPB",count:"2",month:"May"},
    {...row,line:3,trip:"0002",group:"KT",dealer:"Test",vin:"0b",count:"2"},
    {...row,line:4,source:"TVPB",group:"KERL",vin:"0c",count:"1"}
  ];
  const primary=await readFreight(new File(["TRIP NO,LOAD_NO,REGN_NO,INV_DATE,PRIM_FRET_AMT,SEC_FRET_AMT,QTY,CONSIGNEE,SEC_LOAD_NO,SEC_REG_NO\n0001,02,KA01,29-Mar-26,400,90,1,T123,009,ZZ"],"p.csv"),"IMP-03");
  const secondary=await readFreight(new File(["TRIP,SEC_LOAD_NO,SEC_REG_NO,SEC_LOAD_DATE,INV_DATE,SEC_FRET_AMT,QTY,SEC_CONS\n0001,02,KA01,31-Mar-26,29-Mar-26,300,2,T335"],"s.csv"),"IMP-05");
  const results=compareHistory(rows,[]).results;
  const audit=dispatchAudit({file:"book",rows,batches:[],freight:[primary,primary,secondary]},results,initial().settings);
  expect(audit.checks).toHaveLength(4);
  expect(audit.loads).toHaveLength(2);
  expect(audit.loads[0]).toMatchObject({quantity:2,trips:2,issues:[]});
  expect(audit.checks.find(r=>r.category==="1068")).toMatchObject({reported:null,qtyStatus:"Unavailable"});
  expect(audit.checks.find(r=>r.category==="1070")).toMatchObject({month:"April",dateStatus:"Workbook only",reported:1,quantity:1});
  expect(audit.checks.find(r=>r.category==="1069")).toMatchObject({dispatch:"2026-04-01",load:"009",vehicle:"ZZ",reported:1});
  expect(audit.checks.find(r=>r.category==="TVPB to Dealer")).toMatchObject({dispatch:"2026-04-01",attachment:"2026-03-31",comparisonDate:"",dateStatus:"Exit pending",qtyStatus:"Different quantity"});
  expect(prepareMonths(results,[])[0].primary.rows).toHaveLength(2);
  expect(dispatchSheets(audit)).toHaveLength(5);
});

it("groups TVP by exit in IST across month boundaries and keeps attachment and workbook dates independent",async()=>{
  const rows:Historical[]=[{...row,source:"TVPB",dispatch:"2026-05-31",month:"May"}];
  const results=compareHistory(rows,[]).results;
  const grid=[["TRIP_NUMBER","VIN","SEC_LOAD_NO","SEC_CARRIER_NO","LOAD_EXIT_DATE","SEC_TPT"],["0001","0A","02","KA01","01-Jun-26 2:00 PM","T335"]];
  const exit=exitReport(grid,"one.xlsx");
  const second=exitReport([grid[0],["0001","0A","02","KA01","2026-05-31T21:00:00Z","T335"]],"two.xlsx");
  const freight=await readFreight(new File(["TRIP,SEC_LOAD_NO,SEC_REG_NO,SEC_LOAD_DATE,INV_DATE,SEC_FRET_AMT,QTY\n0001,02,KA01,31-May-26 9:00 PM,29-Mar-26,300,1"],"s.csv"),"IMP-05");
  const audit=(exits:typeof exit[])=>dispatchAudit({file:"book",rows,batches:[],freight:[freight],exits},results,initial().settings);
  const checked=audit([exit,second]);
  expect(checked.checks).toMatchObject([{month:"June",attachment:"2026-05-31",dispatch:"2026-06-01",workbookDate:"2026-05-31",dateStatus:"Different dates"}]);
  expect(checked.loads[0].month).toBe("June");
  const months=prepareMonths(results,[],checked.additions,checked.exits);
  expect(months[1].secondary.rows).toHaveLength(0);
  expect(months[2].secondary.rows).toHaveLength(1);
  expect(rows[0].dispatch).toBe("2026-05-31");
  expect(audit([{...exit,rows:[{...exit.rows[0],vin:"OTHER"}]}]).checks[0]).toMatchObject({month:"May",dateStatus:"Check exit VIN or carrier"});
  expect(audit([exit,{...exit,rows:[{...exit.rows[0],exit:"2026-06-02"}]}]).checks[0]).toMatchObject({month:"May",dateStatus:"Conflicting exits"});
  expect(()=>exitReport([["SEC_LOAD_DATE"],["31-May-26"]],"bad.csv")).toThrow(/EXIT_DATE/);
});

it("uses inline SEC_LOAD_EXIT_DATE for TVPFret-only trips and excludes December exits",async()=>{
  const b=await readFreight(new File(["TRIP,SEC_LOAD_NO,SEC_REG_NO,SEC_LOAD_DATE,SEC_LOAD_EXIT_DATE,INV_DATE,SEC_FRET_AMT,QTY\n090,02,KA01,31-May-26,1-Jun-26,29-Mar-26,300,1\n091,03,KA01,30-Nov-26,1-Dec-26,19-Nov-26,300,1"],"s.csv"),"IMP-05");
  const audit=dispatchAudit({file:"book",rows:[],batches:[],freight:[b]},[],initial().settings);
  expect(audit.additions).toMatchObject([{month:"June",basis:"Load exit",date:"2026-06-01"}]);
});

it("adds missing freight trips once by load or invoice month and never invents a VIN or dispatch date",async()=>{
  const secondary=await readFreight(new File(["TRIP,SEC_LOAD_NO,SEC_REG_NO,SEC_LOAD_DATE,INV_DATE,SEC_FRET_AMT,QTY,SEC_CONS\n090,02,KA01,25-Nov-26,29-Oct-26,300,1,T335\n091,02,KA01,01-Dec-26,24-Nov-26,500,1,T335"],"s.csv"),"IMP-05");
  const primary=await readFreight(new File(["TRIP NO,LOAD_NO,REGN_NO,INV_DATE,PRIM_FRET_AMT,QTY\n092,01,AB,03-Apr-26,100,1"],"p.csv"),"IMP-04");
  const snapshot={file:"book",rows:[],batches:[],freight:[secondary,secondary,primary]};
  const audit=dispatchAudit(snapshot,[],initial().settings);
  expect(audit.additions).toHaveLength(2);
  expect(audit.checks.find(c=>c.trip==="090")).toMatchObject({dispatch:"",month:"November",reported:1,qtyStatus:"TVPFret only"});
  const months=prepareMonths([],[],audit.additions);
  expect(months[0].primary.rows[0][5]).toBe("092");
  expect(months[7].secondary.rows).toHaveLength(1);
  expect(months[7].secondary.rows[0][18]).toBe("");
  const known={...row,source:"TVPB" as const,trip:"090",dispatch:"2026-12-01"};
  expect(dispatchAudit({...snapshot,rows:[known]},[],initial().settings).additions).toHaveLength(1);
});

it("rebuilds April through November using dispatch dates and separate trip and leg amounts",async()=>{
  const first={...row,group:"TVPB",dealer:"=notAFormula"};
  const rows=[first,{...first,line:3,vin:"0b"},{...row,source:"TVPB" as const,vin:"0c"},{...row,month:"December",dispatch:"2026-12-01",vin:"0d"}];
  const file=new File(["TRIP NO,LOAD_NO,REGN_NO,INV_DATE,PRIM_FRET_AMT,SEC_FRET_AMT,QTY,TOT_FREIGHT,FOR_CD,T_MODE\n0001,02,KA01,29-Mar-26,400,90,2,512.75,001,R"],"freight.csv");
  const b=await readFreight(file,"IMP-03");
  const index=tripIndex({file:"book",rows,batches:[]});
  const results=compareHistory(rows,[]).results;
  const months=prepareMonths(results,matchFreight(index,[b,b]));
  expect(months).toHaveLength(8);
  expect(months[0].primary.rows.map(r=>r[14])).toEqual([512.75,""]);
  expect(months[0].secondary.rows[0][14]).toBe("");
  expect(months[0].primary.rows[0][2]).toBe("001");
  expect(months[0].primary.rows[0][16]).toBe("");
  const conflict={...b,rows:[{...b.rows[0],total:"555.55"}]};
  expect(prepareMonths(results,matchFreight(index,[b,conflict]))[0].primary.rows[0][14]).toBe("");
  const book=await monthlyWorkbook(months);
  const saved=XLSX.read(await book.xlsx.writeBuffer(),{type:"buffer",cellDates:true});
  expect(saved.SheetNames).toHaveLength(17);
  const april=saved.Sheets["April Primary"];
  expect(XLSX.utils.sheet_to_json(april,{header:1})[0]).toEqual(monthlyHeaders);
  expect(april.F2.v).toBe("0001");
  expect(april.D2.f).toBeUndefined();
  expect(april.H2.t).toBe("d");
  expect(april.O2.v).toBe(512.75);
  expect(saved.Sheets.Review).toBeDefined();
},30000);
