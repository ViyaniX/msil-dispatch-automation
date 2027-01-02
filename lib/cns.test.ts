import {expect,it,vi} from "vitest";
import {deliverOutlook,outlookSettings} from "./cns-outlook";
import {cnsSchema} from "./cns-local";
import * as XLSX from "xlsx";
import {mkdtempSync,rmSync,readFileSync,mkdirSync} from "node:fs";
import {cloudFolders,cloudName,draftName} from "./cns-cloud-mail";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {access,provisionLocal} from "./access";
import {billing,businessKey,dateOnly,hour,initial,mapping,type Fields,type Source,type State} from "./cns-model";
import {canRecordCns,primaryPodDates,cnsDateDefaults,pendingDirectTrips} from "./cns-engine";
import {diagnosticRows,transporterList,secondaryReasons as reasons} from "./cns-secondary";
import {currentMonthIST,monthRange,selectedMonth,displayCell,displayDate,enteredDate,normalized} from "./cns-model";
import {runCns} from "./cns-command";
import {exportSheets,pick,reportNames,sheets,sourceSheets} from "./cns-reports";
import {csv,workbook} from "./cns-export";
import {limits,readWorkspaceBody} from "./cns-limits";
import {dataRows,readPortalFile} from "./msil-file";

const t=Date.parse("2026-06-01T04:30Z");
const admin={actor:"synthetic",role:"Admin",create:false,update:false};
it("exports pending freight as a number and identifies every ERP discrepancy by saved CNS",async()=>{
  const state=base(),pending=exportSheets(7,active(state),state);
  const book=await workbook(pending,t);
  const sheet=book.worksheets[0];
  expect(sheet.getCell("I2").value).toBe(1234.56);
  expect(sheet.getCell("I2").numFmt).toBe("0.00");
  expect(sheet.getCell("H2").value).toBe("00123");
  expect(sheet.getCell("D2").value).toBe("CBBN");
  const saved=submit(state,"IMP-06",[{...erp,consignee:"Other",address:"Other",invoice:"2026-05-31"}],t+48*hour).state;
  const [summary,report]=exportSheets(13,active(saved),saved);
  expect(summary.rows).toHaveLength(1);
  expect(report.rows.map(r=>r[report.header.indexOf("Mismatch Field")])).toEqual(["Consignee Name Mismatch","Consignee Address Mismatch","Invoice Date Mismatch"]);
  expect(report.rows.map(r=>r[report.header.indexOf("CNS Number")])).toEqual([erp.cns,erp.cns,erp.cns]);
},30000);
it("sends new CNS once and attaches freight-free monthly and fiscal reports",async()=>{
  const root=mkdtempSync(join(tmpdir(),"test-cns-mail-")),path=join(root,"mail.sqlite"),db=new DatabaseSync(path);
  try{
    db.exec("create table accounts(email text primary key);create table events(at,actor,action,detail);"+cnsSchema);
    db.prepare("insert into accounts values(?)").run(admin.actor);
    const add=(trip:string,version:number,matched=true)=>{
      const j={...first(base()),trip,erpIssued:true,erp:matched?"Matched":"Mismatch Found",cns:erp.cns,created:"2026-06-02"};
      const payload=JSON.stringify(j);
      db.prepare("insert into cns_batches values(?,?,?,?)").run(version,admin.actor,"","{}");
      db.prepare("insert into cns_changes values(?,?,?,?,?)").run(version,"job",JSON.stringify([trip,j.code]),"null",payload);
      db.prepare("insert into cns_requirements values(?,?,?,?,?,?,?,?)").run(trip,j.code,j.cns,j.amount,null,null,payload,version);
    };
    add("001",1);
    const guid="12345678-1234-1234-1234-123456789012";
    vi.stubEnv("TLI_GRAPH_TENANT_ID",guid);vi.stubEnv("TLI_GRAPH_CLIENT_ID",guid);
    vi.stubEnv("TLI_GRAPH_CLIENT_SECRET","mock");vi.stubEnv("TLI_OUTLOOK_SENDER","sender@example.test");
    vi.stubEnv("TLI_MAIL_QUEUE_DIR",undefined);vi.stubEnv("TLI_MAIL_CLOUD_SCHEDULER",undefined);
    const clock=vi.spyOn(Date,"now").mockReturnValue(Date.parse("2026-06-02T17:29:00+05:30"));
    const config={op:"outlookSave",enabled:true,to:"billing@example.test",cc:"team@example.test",bcc:"Audit@example.test; audit@example.test, private@example.test",subject:"Billing",sender:"sender@example.test",version:0};
    for(const bcc of ["wrong","BILLING@example.test",config.cc,Array.from({length:29},(_,i)=>i+"@example.test").join(",")]){
      expect(outlookSettings(db,{...config,bcc},admin.actor,t).status).toBe(400);
    }
    expect(outlookSettings(db,config,admin.actor,t).status).toBe(200);
    expect(outlookSettings(db,{op:"outlookRead"},admin.actor,t).body).toMatchObject({bcc:"audit@example.test, private@example.test"});
    expect(outlookSettings(db,config,admin.actor,t).status).toBe(409);
    add("002",2);add("003",3,false);
    const send=vi.fn(async(url:Parameters<typeof fetch>[0],_options?:RequestInit)=>{
      if(String(url).includes("token"))return Response.json({access_token:"mock"});
      return new Response(null,{status:202});
    });
    expect(await deliverOutlook(path,send)).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
    clock.mockReturnValue(Date.parse("2026-06-02T17:30:00+05:30"));
    expect(await deliverOutlook(path,send)).toContain("accepted 1");
    const {message}=JSON.parse(String(send.mock.calls[1][1]?.body));
    expect(message.bccRecipients).toEqual(["audit@example.test","private@example.test"].map(address=>({emailAddress:{address}})));
    expect(JSON.stringify([message.toRecipients,message.ccRecipients,message.subject,message.body])).not.toMatch(/audit@|private@/);
    expect(message.body.content).toContain(">002<");
    expect(message.body.content).not.toMatch(/>00[13]<|Cumulative CNS Summary|Freight/i);
    expect(message.attachments.map((file:{name:string})=>file.name)).toEqual(["MSIL_CNS_2026-06.xlsx","MSIL_CNS_FY_2026-2027.xlsx"]);
    for(const file of message.attachments){
      const book=XLSX.read(Buffer.from(file.contentBytes,"base64"));
      expect(book.SheetNames).toEqual(["Customer Summary","Consolidated Data","1068","1070","1069","Secondary"]);
      for(const name of book.SheetNames.slice(1)){
        const [header]=XLSX.utils.sheet_to_json<string[]>(book.Sheets[name],{header:1});
        expect(header.slice(3,6)).toEqual(["Consignor Name","Consignee Name","Consignee Address"]);
        expect(header).toContain("TCS No");
        if(name!=="1069")expect(header.join(" ")).not.toMatch(/SEC_TPT|Secondary transporter evidence/);
        if(name==="1069")expect(header).toEqual(expect.arrayContaining(["SEC_TPT_CODE","SEC_TPTR_NAME"]));
      }
      expect(book.Sheets["1068"].B2.v).toBe("001");
      expect(book.Sheets["1068"].B3.v).toBe("002");
      expect(book.Sheets["1068"].B4?.v||"").toBe("");
      for(const name of book.SheetNames)expect(XLSX.utils.sheet_to_csv(book.Sheets[name])).not.toMatch(/freight|1234\.56|remarks/i);
    }
    expect(await deliverOutlook(path,send)).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(2);
    add("004",4);
    const timeout=async(url:Parameters<typeof fetch>[0])=>{
      if(String(url).includes("token"))return Response.json({access_token:"mock"});
      throw new Error("timeout");
    };
    expect(await deliverOutlook(path,timeout,true,1)).toContain("uncertain");
    expect(await deliverOutlook(path,send,true,1)).toContain("No new eligible");
    for(const name of cloudFolders)mkdirSync(join(root,name));
    vi.stubEnv("TLI_MAIL_QUEUE_DIR",root);
    vi.stubEnv("TLI_MAIL_CLOUD_SCHEDULER","1");
    add("005",5);
    await deliverOutlook(path,send);
    const draft=JSON.parse(readFileSync(join(root,"Scheduled",draftName),"utf8"));
    expect(draft).toMatchObject({bcc:"audit@example.test;private@example.test",cc:config.cc,to:config.to});
    await deliverOutlook(path,send,true,1);
    expect(JSON.parse(readFileSync(join(root,"Pending",cloudName(draft.batchId)),"utf8")).bcc).toBe(draft.bcc);
    expect(send).toHaveBeenCalledTimes(2);
  }finally{vi.restoreAllMocks();vi.unstubAllEnvs();db.close();rmSync(root,{recursive:true,force:true});}
});
const direct:Fields={trip:"00123",vehicle:"XX 01",load:"0007",vin:"v1",invoice:"01-Jun-2026",destination:"Dealer",dealer:"Sample",city:"Example",tripFreight:"1,234.56"};
const erp={consignee:"Sample",address:"Example",consignor:"MARUTI SUZUKI INDIA LIMITED (NF)",bill:"Bill Prepared",trip:"00123",code:"1068",branch:"CBBN",cns:"000003",quantity:"1",created:"02-Jun-2026",invoice:"2026-06-01",vehicle:"XX01"};
const command=(source:Source,items:Fields[],version=0,op="commit")=>({op,source,rows:items.map((fields,i)=>({line:i+2,fields})),file:"synthetic",version});
function submit(s:State,source:Source,items:Fields[],now=t,op="commit"){
  return runCns(s,command(source,items,s.version,op),admin,now);
}
const active=(s:State)=>Object.values(s.jobs).filter(j=>j.active);
const first=(s:State)=>active(s)[0];
it("replays retained TVPFret cells without reimport, keeps the dealer and counts freight once across VINs",()=>{
  const monthly={...direct,dealerId:"0010"};
  const start=submit(initial(),"IMP-02",[monthly,{...monthly,vin:"v2"}]).state;
  const headers=["Trip No","LOAD_NO","SEC LOAD NO","SEC_REG_NO","SEC_LOAD_DATE","POD_DATE","TRANS_NAME","FOR_CITY","SEC_CONS","CONS_NAME","NET SEC FRET AMT","SEC_FRET_AMT","QTY"];
  const cells=[direct.trip,"Primary",direct.load,"XX01","02-Jun-2026","05-Jun-2026","Partner",direct.city,"T335","Transport Company","130000","₹ 1,23,456.7800","2"];
  const legacy=runCns(start,{op:"commit",version:start.version,source:"IMP-05",headers,
    rows:[{line:2,cells,fields:{trip:direct.trip}}]},admin,t).state;
  const old=first(legacy);
  const retained=Object.values(legacy.rows).find(e=>e.source==="IMP-05")!;
  retained.fields.secondaryFreight="130000.00";
  old.amount=null;old.primary="";old.dispatch="";delete old.secondaryInfo;
  const replay=runCns(legacy,{op:"reprocessSecondary",version:legacy.version},admin,t);
  expect(replay.state.rows).toEqual(legacy.rows);
  expect(first(replay.state)).toMatchObject({amount:12345678,quantity:2,load:direct.load,vehicle:"XX01",consignee:"Sample",
    primary:"Partner",dispatch:"2026-06-02",issues:[reasons.mapping],secondaryInfo:{matched:true,sourceDate:"2026-06-02",
      carrierCode:"T335",dealerCode:"0010",podDate:"2026-06-05"}});
  expect(replay.log).toMatchObject({matched:1,unmatched:0,updated:1});
  const detail=sheets(6,active(replay.state),replay.state)[1];
  expect(detail.rows[0][detail.header.indexOf("Freight Source")]).toBe("SEC_FRET_AMT");
  expect(detail.rows[0][detail.header.indexOf("Freight Amount")]).toBe(123456.78);
  expect(diagnosticRows(replay.state,active(replay.state))[0].slice(5)).toEqual(["TRANS_NAME","Partner","ERP Customer Code",reasons.mapping]);
  expect(runCns(replay.state,{op:"reprocessSecondary",version:replay.state.version},admin,t+hour).changes).toEqual([]);
  const blank=[...cells];blank[11]="";
  const corrected=runCns(replay.state,{op:"commit",version:replay.state.version,source:"IMP-05",headers,
    rows:dataRows([headers,blank],0,mapping("IMP-05",headers),"IMP-05")},admin,t+hour);
  expect(first(corrected.state)).toMatchObject({amount:null,status:reasons.freight});
  const netOnly=[["TRIP","TRANS_NAME","SEC_LOAD_NO","NET_SEC_FRET_AMT"],[direct.trip,"Partner",direct.load,"98000"]];
  const netReport=runCns(replay.state,{op:"commit",version:replay.state.version,source:"IMP-05",headers:netOnly[0],
    rows:dataRows(netOnly,0,mapping("IMP-05",netOnly[0]),"IMP-05")},admin,t+hour);
  expect(first(netReport.state).amount).toBeNull();
  expect(first(netReport.state).issues).toEqual(expect.arrayContaining([reasons.freight,reasons.date]));
});
it("requires the secondary load and validates movement evidence without using a shared primary load",()=>{
  const s=submit(initial(),"IMP-02",[direct]).state;
  expect(first(s).status).toBe(reasons.absent);
  const good={trip:direct.trip,secondLoad:direct.load,trans:"Partner",secondaryGrossFreight:"80",secondDate:direct.invoice};
  const wrong={...good,secondLoad:"OTHER",load:direct.load,trans:"Unrelated Movement",secondaryGrossFreight:"90"};
  const check=(...rows:Fields[])=>first(submit(s,"IMP-05",rows).state);
  expect(check(wrong)).toMatchObject({amount:9000,status:reasons.load});
  expect(check(wrong,good)).toMatchObject({amount:8000,primary:"Partner",status:reasons.mapping});
  expect(check({...good,trip:"Other"})).toMatchObject({amount:null,status:reasons.absent});
  expect(check({...good,secondVehicle:"ZZ99"}).status).toBe(reasons.vehicle);
  expect(check({...good,vin:"OTHER"}).status).toBe(reasons.vin);
  expect(check({...good,invoice:"31-May-2026"}).status).toBe(reasons.invoice);
  expect(check({...good,city:"Other"}).status).toBe(reasons.destination);
  expect(check({...good,secondaryGrossFreight:""})).toMatchObject({amount:null,status:reasons.freight});
  expect(check(good,good)).toMatchObject({amount:8000,quantity:1});
  expect(()=>check(good,{...good,secondaryGrossFreight:"100"})).toThrow(/conflicting/);
  const multi=submit(initial(),"IMP-02",[direct,{...direct,vin:"V2"}]).state;
  const v1={...good,vin:"V1"},v2={...good,vin:"V2"};
  expect(first(submit(multi,"IMP-05",[v1,v2]).state)).toMatchObject({amount:8000,quantity:2});
  expect(first(submit(multi,"IMP-05",[v1,{...v2,trans:"Other"}]).state)).toMatchObject({amount:8000,status:reasons.conflict});
  expect(first(submit(multi,"IMP-05",[v1,{...v2,secondaryGrossFreight:"99"}]).state)).toMatchObject({amount:null,status:reasons.conflict});
});
it("restricts master writes and reuses approved mappings across reprocessing, remapping and future trips",()=>{
  const primary=submit(initial(),"IMP-01",[{...direct,vin:"OTHER",trip:"BID"}]).state;
  const s=submit(primary,"IMP-02",[direct]).state;
  const row={trip:direct.trip,trans:"Partner",secondaryGrossFreight:"80",secondDate:direct.invoice};
  const pending=submit(s,"IMP-05",[row,{...row,trip:"002",trans:"PARTNER"},{trip:"003",trans:"Unused"}]).state;
  expect(transporterList(pending)).toMatchObject([{name:"Partner",count:1}]);
  const mapping={name:"Partner",code:"0090",customer:"Verified ERP"};
  const command={op:"mapPrimaryTpt",version:pending.version,mapping};
  expect(()=>runCns(pending,command,{...admin,role:"Operations",update:true},t)).toThrow(/denied/);
  expect(()=>runCns(pending,{...command,op:"reprocessSecondary"},{...admin,role:"Management"},t)).toThrow(/denied/);
  for(const code of ["1068","1069","1070"])expect(()=>runCns(pending,{...command,mapping:{...mapping,code}},admin,t)).toThrow(/reserved/);
  const mapped=runCns(pending,command,admin,t).state;
  const saved=submit(mapped,"BULK",[{...erp,code:"0090"}],t+48*hour,"manual").state;
  const verified=submit(saved,"IMP-06",[{...erp,code:"0091",consignor:"Verified ERP"}],t+48*hour).state;
  expect(active(verified).find(j=>j.origin==="TVPB")?.erpError).toBe("ERP Customer Code Mismatch");
  const changed=runCns(verified,{...command,version:verified.version,mapping:{...mapping,code:"0091"}},admin,t+49*hour).state;
  const future=submit(changed,"IMP-02",[{...direct,trip:"002",vin:"v2"}],t+50*hour).state;
  expect(active(future).find(j=>j.trip==="002")?.status).toBe(reasons.absent);
  const reimport=submit(future,"IMP-05",[row,{...row,trip:"002"}],t+50*hour);
  expect(reimport.log).toMatchObject({inserted:1,duplicate:1});
  const replay=runCns(reimport.state,{op:"reprocessSecondary",version:reimport.state.version},{...admin,role:"Operations",update:true},t+51*hour);
  expect(first(replay.state)).toEqual(first(primary));
  expect(replay.state.settings.customers).toHaveLength(1);
  expect(active(replay.state).filter(j=>j.origin==="TVPB")).toMatchObject([
    {code:"0091",erp:"Matched",cns:erp.cns,created:"2026-06-02",eligible:new Date(t).toISOString(),secondaryInfo:{erpCustomer:"Verified ERP",previousCodes:["0090"]}},
    {code:"0091",cns:"",eligible:new Date(t+50*hour).toISOString()}]);
  expect(replay.changes).toEqual([]);
});
it("uses the current IST invoice month across midnight, leap days and year boundaries",()=>{
  expect(monthRange("2026-04")).toEqual({from:"2026-04-01",to:"2026-04-30"});
  expect(monthRange("2025-02").to).toBe("2025-02-28");
  expect(selectedMonth("2024-02-01","2024-02-29")).toBe("2024-02");
  expect(selectedMonth("2024-02-01","2024-02-28")).toBe("custom");
  expect(selectedMonth("","2024-03-31")).toBe("custom");
  expect(selectedMonth("","")).toBe("");
  expect(currentMonthIST(Date.parse("2026-12-31T18:29:59Z"))).toEqual({from:"2026-12-01",to:"2026-12-31"});
  expect(currentMonthIST(Date.parse("2026-12-31T18:30:00Z"))).toEqual({from:"2027-01-01",to:"2027-01-31"});
  expect(currentMonthIST(Date.parse("2024-02-15T01:00:00Z"))).toEqual({from:"2024-02-01",to:"2024-02-29"});
});
const base=()=>submit(initial(),"IMP-01",[direct]).state;
it("keeps 1068, 1070 and 1069 editable when the Primary file is selected as Secondary",()=>{
  const rows=[direct,{...direct,trip:"002",vin:"V2",destination:"TVPN"}];
  const primary=submit(initial(),"IMP-01",rows).state;
  const freight={trip:"002",secondLoad:"S",secondVehicle:"XX02",handoff:"T111",primaryGrossFreight:"50",secondFreight:"20"};
  const priced=submit(primary,"IMP-04",[freight]).state;
  const wrong=submit(priced,"IMP-02",rows,t,"preview");
  expect(wrong.log).toMatchObject({conflicting:2,inserted:0});
  expect(wrong.log.errors[0]).toContain("Monthly Trip Details · Primary");
  expect(wrong.changes).toEqual([]);
  expect(()=>submit(priced,"IMP-02",rows)).toThrow(/conflicting/);
  const skipped=submit(priced,"IMP-03",[freight]);
  expect(skipped.log).toMatchObject({ignored:1,inserted:0});
  expect(skipped.log.errors[0]).toContain("Nagpur");
  expect(skipped.changes).toEqual([]);
  expect(active(skipped.state).map(j=>[j.code,j.origin,canRecordCns(j)])).toEqual([
    ["1068","BID",true],["1070","BID",true],["1069","BID",true]]);
  const secondary=submit(initial(),"IMP-02",[direct]).state;
  expect(()=>submit(secondary,"IMP-01",[direct])).toThrow(/conflicting/);
});
it("retains real VIN conflicts across different trips for review on both movements",()=>{
  const result=submit(base(),"IMP-02",[{...direct,trip:"OTHER"}]);
  expect(active(result.state)).toHaveLength(2);
  expect(active(result.state).every(j=>j.issues.some(i=>i.includes("Duplicate VIN"))&&!canRecordCns(j))).toBe(true);
});
it("rebuilds only changed trips, keeping unchanged and omitted jobs intact",()=>{
  const b={...direct,trip:"B",vin:"B"},c={...direct,trip:"C",vin:"C"};
  const original=submit(initial(),"IMP-01",[direct,b,c]).state;
  first(original).issues=["Review retained from earlier processing"];
  const unchanged=submit(original,"IMP-01",[direct,b],t+hour);
  expect(unchanged.changes).toEqual([]);
  const mixed=submit(original,"IMP-01",[direct,{...b,city:"Revised"},{...c,trip:"D",vin:"D"}],t+hour);
  expect(mixed.log).toMatchObject({duplicate:1,updated:1,inserted:1});
  expect(mixed.changes.filter(c=>c.entity==="job").map(c=>c.key)).toEqual(['["B","1068"]','["D","1068"]']);
  expect(first(mixed.state)).toEqual(first(original));
});
it("ignores serial renumbering and JSON property order but preserves changes to source-only fields",()=>{
  const upload=(s:State,serial:string,duic:string)=>runCns(s,{...command("IMP-01",[direct],s.version),
    headers:["S.No","DUIC NO"],rows:[{line:2,fields:direct,cells:[serial,duic]}]},admin,t);
  const s=upload(initial(),"1","A").state;
  const row=Object.values(s.rows)[0];
  row.raw={values:row.raw!.values,headers:row.raw!.headers};
  expect(upload(s,"2","A").changes).toEqual([]);
  expect(upload(s,"2","B").changes.map(c=>c.entity)).toEqual(["source"]);
});
it("normalizes mixed date formats without changing identifiers or inventing calendar dates",()=>{
  for(const value of ["03-Dec-26","3 DEC 2026","03/12/26","3.12.2026","December 3, 2026","20261203","03122026","2026/12/03","12/3/2026 1:00:00 PM","2026-12-03T09:10:00","2026-12-02T18:30:00Z"]){
    expect(dateOnly(value)).toBe("2026-12-03");
    expect(displayCell("CNS_DATE",value)).toBe("03-Dec-2026");
  }
  expect(dateOnly("29-Feb-24")).toBe("2024-02-29");
  expect(enteredDate("29-Feb-25")).toBe("");
  expect(dateOnly("03/04/26")).toBe("2026-04-03");
  expect(displayCell("LORRY_NO","45658")).toBe("45658");
  expect(displayCell("SEC_LOAD_DATE","45658")).toBe("01-Jan-2025");
  expect(normalized("IMP-06",{created:"02-Jun-26 2:03 PM",sheetDate:"01-Jun-26"})).toMatchObject({created:"2026-06-02",time:"14:03",sheetDate:"2026-06-01"});
  expect(normalized("IMP-05",{invoice:"01-Jun-26",secondDate:"02-Jun-26",pod:"03-Jun-26"})).toMatchObject({invoice:"2026-06-01",secondDate:"2026-06-02",pod:"2026-06-03"});
});
it("keeps all original ERP columns only for reconciliation candidates and skips unrelated conflicts",async()=>{
  const now=t+48*hour;
  const saved=submit(base(),"BULK",[erp],now,"manual").state;
  const prior=submit(saved,"IMP-06",[{...erp,vehicle:""}],now).state;
  expect(first(prior).erpError).toBe("Carrier Number Mismatch");
  const grid=[["INVOICE_NO","BRANCH_BRANCH_CODE","CNS_NO","CNS_DATE","LORRY_NO","CUSTOMER_CUST_CODE","CONSIGNOR_NAME","NO_OF_PKGS","BILL_FLAG","CNEE_NAME","CNEE_ADDRESS","INVOICE_DTAE"],
    [erp.trip,erp.branch,erp.cns,"02-Jun-26",erp.vehicle,erp.code,erp.consignor,erp.quantity,erp.bill,erp.consignee,erp.address,erp.invoice]];
  for(const vehicle of ["A","B"])grid.push(["unrelated",erp.branch,"888","02-Jun-26",vehicle,...grid[1].slice(5)]);
  grid.push([erp.trip,"OTHER",...grid[1].slice(2)],[erp.trip,erp.branch,"extra",...grid[1].slice(3)],
    [erp.trip,erp.branch,erp.cns,"31-Feb-26",...grid[1].slice(4)]);
  grid.forEach((r,i)=>r.push(i===0?"Extra column":i===1?"Kept value":"Excluded value"));
  const cmd={op:"commit",version:prior.version,source:"IMP-06" as const,headers:grid[0],rows:dataRows(grid,0,mapping("IMP-06",grid[0]),"IMP-06")};
  const {state,log,changes}=runCns(prior,cmd,admin,now);
  expect(log).toMatchObject({matched:1,unmatched:0,ignored:4,rejected:1,conflicting:0,updated:1});
  expect(JSON.stringify({state,changes})).not.toContain("Excluded value");
  expect(first(state)).toMatchObject({erp:"Matched",cns:erp.cns,created:"2026-06-02"});
  const evidence=Object.values(state.rows).filter(e=>e.source==="IMP-06");
  expect(evidence).toHaveLength(1);
  expect(evidence[0].raw).toEqual({headers:grid[0],values:grid[1]});
  expect(runCns(state,{...cmd,version:state.version},admin,now).changes).toEqual([]);
  const partial=submit(state,"IMP-06",[{...erp,cns:"EXTRA"}],now);
  expect(partial.log).toMatchObject({ignored:1,inserted:0,matched:1});
  expect(partial.changes).toEqual([]);
  const sheet=sourceSheets(evidence)[0];
  expect(csv(sheet)).toContain("02-Jun-2026");
  const book=await workbook([sheet],now);
  expect(book.worksheets[0].getCell("D2").numFmt).toBe("dd-mmm-yyyy");
  expect(book.worksheets[0].getCell("A2").value).toBe("00123");
  const wrong=submit(saved,"IMP-06",[{...erp,created:"31-Feb-26"}],now);
  expect(wrong.log.rejected).toBe(1);
  expect(first(wrong.state).erp).not.toBe("Matched");
},30000);
it("formats day, short English month and year and rejects invalid manual dates",()=>{
  expect(displayDate("2026-12-08")).toBe("08-Dec-2026");
  expect(enteredDate("8-dec-2026")).toBe("2026-12-08");
  expect(enteredDate("29-Feb-2026")).toBe("");
  expect(enteredDate("31-Apr-2026")).toBe("");
  expect(enteredDate("")).toBe("");
});
it.each(["TVPB","TVPN"])("suggests dates for %s using the correct leg and never creates a CNS from evidence",yard=>{
  const s=initial();
  s.settings.addresses[yard as "TVPB"|"TVPN"]="Yard";
  const source=yard==="TVPB"?"IMP-03":"IMP-04";
  const monthly=submit(s,"IMP-01",[direct,{...direct,trip:"02",vin:"V2",destination:yard}]).state;
  const freight={trip:"02",handoff:"T111",primaryGrossFreight:"2",secondFreight:"3",secondLoad:"S",secondVehicle:"YY"};
  const missing=submit(monthly,source,[freight]).state;
  const [dealer,stockyard,onward]=active(missing);
  const customers=["NF","KB AF","KB BF"].map(suffix=>"MARUTI SUZUKI INDIA LIMITED ("+suffix+")");
  expect([dealer.customer,stockyard.customer,onward.customer]).toEqual(customers);
  const legacy=active(missing).map(j=>({...j,customer:"MSIL "+j.code}));
  expect(sheets(2,legacy,missing)[0].rows.map(r=>r[9])).toEqual(customers);
  expect([dealer,stockyard].map(j=>[j.invoice,j.dispatch,cnsDateDefaults(missing)(j)])).toEqual(
    Array(2).fill(["2026-06-01","2026-06-01","2026-06-01"]));
  expect(sheets(5,[onward],missing)[0].rows[0][4]).toBe("");
  expect(cnsDateDefaults(missing)(onward)).toBe("");
  expect(canRecordCns(onward)).toBe(true);
  const dated=submit(missing,source,[{...freight,invoice:"31-May-2026",pod:"07-Jun-2026"}]).state;
  const [,plant,leg]=active(dated);
  for(const report of [5,7]){
    const sheet=sheets(report,[leg],dated)[0];
    expect(sheet.header.slice(3,5)).toEqual(["Invoice Date","POD Date"]);
    expect(sheet.rows[0].slice(3,5)).toEqual(["2026-06-01","2026-06-07"]);
  }
  expect(sheets(4,[plant],dated)[0].rows[0][4]).toBe(plant.dispatch);
  expect(sheets(7,[plant,leg],dated)[0].header[4]).toBe("Dispatch Date");
  const evidence=Object.values(dated.rows).find(e=>e.source===source)!;
  const duplicate={...evidence,fields:{...evidence.fields,pod:"2026-06-08"}};
  const lookup=(extra:typeof evidence)=>primaryPodDates({...dated,rows:{...dated.rows,extra}})(leg);
  expect(lookup(evidence)).toBe("2026-06-07");
  expect(lookup({...duplicate,source:yard==="TVPB"?"IMP-04":"IMP-03"})).toBe("2026-06-07");
  expect(lookup({...duplicate,fields:{...duplicate.fields,secondLoad:"OTHER"}})).toBe("2026-06-07");
  expect(lookup(duplicate)).toBe("");
  expect(active(dated).map(cnsDateDefaults(dated))).toEqual(["2026-06-01","2026-06-01","2026-05-31"]);
  expect(active(dated).every(j=>!j.created&&!j.cns&&j.status!=="CNS Created")).toBe(true);
  const saved=submit(missing,"BULK",[{trip:"02",code:"1069",cns:"007",created:"02-Jun-2026"}],t+48*hour,"manual").state;
  const revised=submit(saved,source,[{...freight,invoice:"01-Jun-2026"}],t+48*hour).state;
  expect(active(revised).map(j=>j.customer)).toEqual(customers);
  expect(active(revised)[2]).toMatchObject({created:"2026-06-02",cns:"007",invoice:"2026-06-01",dispatch:"2026-06-01"});
  expect(cnsDateDefaults(revised)(active(revised)[2])).toBe("2026-06-01");
});
it("derives a TVPB suggestion only from SEC_LOAD_DATE, retaining the operator date across reimports",()=>{
  const s=submit(initial(),"IMP-02",[direct]).state;
  const freight={trip:direct.trip,trans:"Partner",invoice:direct.invoice};
  const blank=submit(s,"IMP-05",[freight]).state;
  expect(cnsDateDefaults(blank)(first(blank))).toBe("");
  const dated=submit(blank,"IMP-05",[{...freight,secondDate:"02-Jun-2026"}]).state;
  expect(cnsDateDefaults(dated)(first(dated))).toBe("2026-06-02");
  const saved=submit(dated,"BULK",[{trip:direct.trip,code:"",created:"03-Jun-2026",cns:"0001"}],t+72*hour,"manual").state;
  const again=submit(saved,"IMP-05",[{...freight,secondDate:"04-Jun-2026"}],t+72*hour).state;
  expect(first(again)).toMatchObject({invoice:"2026-06-01",dispatch:"2026-06-04",created:"2026-06-03",cns:"0001"});
  expect(cnsDateDefaults(again)(first(again))).toBe("2026-06-04");
});
it("allows manual dates when the only missing source is the invoice date",()=>{
  const s=submit(initial(),"IMP-01",[{...direct,invoice:""}]).state;
  expect(cnsDateDefaults(s)(first(s))).toBe("");
  expect(canRecordCns(first(s))).toBe(true);
  expect(first(submit(s,"BULK",[erp],t+48*hour,"manual").state)).toMatchObject({created:"2026-06-02",invoice:"",dispatch:"",eligible:""});
});
it("holds ERP rows without a customer code and reports mismatches without replacing the saved pair",()=>{
  const grid=[["INVOICE_NO","BRANCH_BRANCH_CODE","CNS_NO","CNS_DATE","INVOICE_DATE","LORRY_NO","NO_OF_PKGS"],
    [direct.trip,"CBBN","000002","01-Jun-2026","01-Jun-2026","XX01","1"]];
  expect(()=>dataRows(grid,0,mapping("IMP-06",grid[0]),"IMP-06")).toThrow(/CNEE_NAME/);
  grid[0].push("CUSTOMER_CUST_CODE","CONSIGNOR_NAME","BILL_FLAG","CNEE_NAME","CNEE_ADDRESS");
  grid[1].push("","","",erp.consignee,erp.address);
  const rows=dataRows(grid,0,mapping("IMP-06",grid[0]),"IMP-06");
  const early=submit(base(),"IMP-06",rows.map(r=>r.fields));
  expect(early.log).toMatchObject({ignored:1,inserted:0});
  expect(early.changes).toEqual([]);
  const manual=submit(early.state,"BULK",[erp],t+48*hour,"manual").state;
  expect(first(manual).erp).toBe("Verification Pending");
  const job=first(submit(manual,"IMP-06",rows.map(r=>r.fields),t+48*hour).state);
  expect(job).toMatchObject({cns:"000003",created:"2026-06-02",erp:"Mismatch Found"});
  expect(job.differences?.map(d=>d.field)).toEqual(["CNS Number Mismatch","CNS Date Mismatch","ERP Customer Code Mismatch","Consignor Name Mismatch","Bill Flag Mismatch"]);
});
it("rejects the retired source and keeps ERP fields aligned in the register",()=>{
  expect(()=>submit(initial(),"IMP-07" as Source,[direct])).toThrow(/supported import/);
  const s=base(),j=first(s);
  j.erp="Matched";j.bill="Y";j.issues=["Review"];j.pod="POD Completed";
  const [sheet]=sheets(2,[j],s);
  expect(sheet.header).not.toContain("Weekly Bill");
  expect(sheet.rows[0]).toHaveLength(sheet.header.length);
  const row=Object.fromEntries(sheet.header.map((name,i)=>[name,sheet.rows[0][i]]));
  expect(row).toMatchObject({"ERP Reconciliation":"Matched","ERP Bill Flag":"Y","POD Status":"POD Completed",Dependencies:"Review","Financial Year":"2026–27"});
});
it("BID dealer 1068 uses unique VIN and freight once, retaining first eligibility on reimport",()=>{
  const many=[direct,{...direct,vin:"V2"},direct];
  const result=submit(initial(),"IMP-01",many);
  expect(result.log).toMatchObject({inserted:2,duplicate:1});
  const second=submit(result.state,"IMP-01",[direct],t+hour*30);
  expect(second.changes).toEqual([]);
  expect(active(second.state)).toHaveLength(1);
  expect(first(second.state)).toMatchObject({quantity:2,code:"1068",consignee:"Sample",address:"Example",amount:123456,status:"Ready for CNS Creation",eligible:new Date(t).toISOString(),pod:"POD Pending"});
  const revised=submit(second.state,"IMP-01",[{...direct,tripFreight:"1.25"}]);
  expect(first(revised.state)).toMatchObject({amount:null,status:"Validation Pending",quantity:2});
  expect(first(submit(initial(),"IMP-01",[{...direct,tripFreight:""}]).state)).toMatchObject({eligible:"",status:"Freight Pending"});
  expect(first(submit(initial(),"IMP-01",[{...direct,vin:""}]).state)).toMatchObject({eligible:"",quantity:0});
});
it.each(["TVPB","TVPN"])("records 1070 for %s while address or freight is pending without changing eligibility",yard=>{
  const monthly:Fields[]=[{...direct,destination:yard},{...direct,destination:yard,trip:"002",vin:"V2",invoice:""}];
  const unconfigured=initial();
  unconfigured.settings.addresses={TVPB:"",TVPN:""};
  const s=submit(unconfigured,"IMP-01",monthly).state;
  const source=yard==="TVPB"?"IMP-03":"IMP-04";
  const pending=submit(s,source,[{trip:direct.trip,primaryGrossFreight:"99"}]).state;
  expect(first(pending).issues).toEqual(["TVP address"]);
  expect([...active(pending)[1].issues].sort()).toEqual(["Invoice date","TVP address"]);
  expect(active(pending).every(canRecordCns)).toBe(true);
  expect(active(pending).map(cnsDateDefaults(pending))).toEqual(["2026-06-01",""]);
  const rows=monthly.map((m,i)=>({trip:m.trip,code:"1070",created:"02-Jun-2026",cns:"000"+i}));
  const when=t+48*hour;
  expect(()=>submit(pending,"BULK",[{...rows[0],cns:""}],when,"manual")).toThrow(/both/);
  expect(()=>submit(pending,"BULK",[{...rows[0],created:""}],when,"manual")).toThrow(/both/);
  expect(()=>runCns(pending,command("BULK",rows,pending.version,"manual"),{...admin,role:"Management"},when)).toThrow(/denied/);
  const saved=submit(pending,"BULK",rows,when,"manual").state;
  expect(active(saved).every(j=>j.status==="CNS Created"&&!j.eligible&&!j.deadline&&!canRecordCns(j))).toBe(true);
  const again=submit(saved,"IMP-01",monthly,when+hour).state;
  expect(first(again)).toMatchObject({invoice:"2026-06-01",created:"2026-06-02",cns:"0000",amount:9900,issues:["TVP address"]});
  const conflict=submit(s,source,[{trip:direct.trip,load:"wrong",primaryGrossFreight:"99"}]).state;
  expect(canRecordCns(first(conflict))).toBe(false);
  expect(()=>submit(conflict,"BULK",[rows[0]],when,"manual")).toThrow(/dependencies/);
});
it.each(["TVPB","TVPN"])("prefers retained %s net primary freight, falls back to gross and never uses monthly freight",yard=>{
  const source=yard==="TVPB"?"IMP-03":"IMP-04";
  const primary=submit(initial(),"IMP-01",[{...direct,destination:yard}]).state;
  const legacy=submit(primary,source,[{trip:direct.trip,handoff:"T111",secondLoad:"B",secondVehicle:"XX02",secondFreight:"40"}]).state;
  const report=Object.values(legacy.rows).find(e=>e.source===source)!;
  const headers=["TRIP NO","NET_PRIM_FRET_AMT","PRIM_FRET_AMT","SEC_FRET_AMT","CONSIGNEE","SEC_LOAD_NO","SEC_REG_NO"];
  report.fields.primaryFreight="95.00";
  report.raw={headers,values:[direct.trip,"95","108.75","40","T111","B","XX02"]};
  expect(submit(legacy,"IMP-01",[{...direct,destination:yard}],t+hour).changes).toEqual([]);
  const replay=runCns(legacy,{op:"config",version:legacy.version,settings:legacy.settings,reason:"Recalculate retained freight"},admin,t+hour).state;
  expect(replay.rows).toEqual(legacy.rows);
  expect(active(replay)).toMatchObject([
    {code:"1070",amount:9500,freightSource:"primaryFreight",eligible:new Date(t).toISOString()},
    {code:"1069",amount:4000,eligible:new Date(t).toISOString()}
  ]);
  const gross=[headers,[direct.trip,"","108.75","40","T111","B","XX02"]];
  const fallback=runCns(replay,{op:"commit",source,headers,rows:dataRows(gross,0,mapping(source,headers),source),version:replay.version},admin,t+2*hour).state;
  expect(first(fallback)).toMatchObject({amount:10875,freightSource:"primaryGrossFreight"});
  const grid=[headers,[direct.trip,"","","","T111","B","XX02"]];
  const rows=dataRows(grid,0,mapping(source,headers),source);
  const blank=runCns(replay,{op:"commit",source,headers,rows,version:replay.version},admin,t+2*hour).state;
  expect(active(blank).map(j=>j.amount)).toEqual([null,null]);
  expect(active(blank).map(j=>j.eligible)).toEqual(active(replay).map(j=>j.eligible));
  expect(mapping(source,["TRIP NO","NET_PRIM_FRET_AMT","NET_SEC_FRET_AMT"])).toMatchObject({primaryGrossFreight:-1,secondFreight:-1});
});
it.each(["TVPB","TVPN"])("BID to %s keeps 1070 and 1069 Primary without POD",yard=>{
  const s=initial();s.settings.addresses={TVPB:"B yard",TVPN:"N yard"};
  const p=submit(s,"IMP-01",[{...direct,destination:yard}]).state;
  expect(first(p)).toMatchObject({code:"1070",eligible:new Date(t).toISOString(),amount:null,leg:"Awaiting Second Leg"});
  const report=yard==="TVPB"?"IMP-03":"IMP-04";
  const f={trip:"00123",primaryGrossFreight:"99",secondFreight:"123",secondLoad:"A",secondVehicle:"BB",city:"Final City",dealer:"Final Dealer",onward:"Other"};
  const a=submit(p,report,[f]).state;
  expect(active(a)).toMatchObject([{code:"1070",concern:"Primary",amount:9900,tvp:yard,address:yard==="TVPB"?"B yard":"N yard",status:"Ready for CNS Creation"},
    {code:"1069",amount:12300,origin:"BID",concern:"Primary",consignee:"Final Dealer",address:"Final City",status:"Ready for CNS Creation"}]);
  expect(pick(17,active(a),a.settings)).toEqual([]);
  expect(sheets(19,active(a),a).slice(-2).map(x=>x.rows.length)).toEqual([1,0]);
  const own=submit(p,report,[{...f,onward:"T335"}]).state;
  expect(active(own)).toHaveLength(2);expect(active(own)[1]).toMatchObject({code:"1069",kind:"TLI second leg",vehicle:"BB",load:"A"});
  expect(active(submit(p,report,[{...f,secondVehicle:""}]).state)[1].status).toBe("Awaiting Second Leg");
});
it("TVPB joins secondary freight and flags missing, ambiguous and unapproved TPT",()=>{
  const p=submit(initial(),"IMP-02",[direct]).state;
  const report={trip:direct.trip,trans:"Partner",secondaryGrossFreight:"200.59",secondLoad:direct.load,secondVehicle:direct.vehicle,secondDate:direct.invoice};
  const a=submit(p,"IMP-05",[report]).state;
  expect(first(a)).toMatchObject({code:"",customer:"Partner",consignee:"Sample",eligible:"",status:"Primary TPT Mapping Pending"});
  const customer={name:"Partner",code:"00045",customer:"Partner ERP"};
  const config=(customers:typeof customer[])=>runCns(a,{op:"config",version:a.version,settings:{...a.settings,customers},reason:"Reviewed"},admin,t).state;
  expect(active(config([customer]))).toMatchObject([{code:"00045",customer:"Partner",amount:20059,concern:"Secondary",origin:"TVPB",dispatch:"2026-06-01",status:"Ready for CNS Creation"}]);
  expect(first(config([customer,customer])).status).toBe("Conflicting Source Records");
  expect(first(submit(p,"IMP-05",[{...report,trans:"TLI"}]).state)).toMatchObject({status:"TLI to TLI · business review",code:""});
});
it("ERP exact match, unrelated exclusions, manual and bulk conflicts and saved timestamps",()=>{
  const s=base();s.settings.billed=["Y"];
  const manual=submit(s,"BULK",[{...erp,time:"09:59"}],t+hour*25,"manual").state;
  expect(first(manual)).toMatchObject({cns:"000003",status:"CNS Created",by:"synthetic"});
  expect(pick(0,active(manual),s.settings)).toHaveLength(0);
  expect(()=>submit(manual,"BULK",[{...erp,cns:"OTHER"}],t+hour*30)).toThrow();
  const result=submit(manual,"IMP-06",[{...erp,bill:"Y"},{...erp,invoice:erp.invoice,bill:"Y"},{...erp,branch:"ZZ"},{...erp,trip:"unknown",code:"33"},{...erp,trip:"unknown",cns:"001"}],t+hour*50);
  expect(result.log).toMatchObject({matched:1,ignored:3});
  expect(first(result.state)).toMatchObject({status:"CNS Created",erp:"Matched",updated:first(manual).updated});
  expect(billing(first(result.state),s.settings)).toBe("Bill Prepared");
  const mismatch=submit(manual,"IMP-06",[{...erp,cns:"123",created:"01-Jun-2026",invoice:"2026-05-09",vehicle:"OTHER",quantity:"3"}],t+hour*50);
  expect(first(mismatch.state).erpError).toMatch(/CNS Number.*CNS Date.*CBU.*Carrier/);
  expect(first(mismatch.state).differences).toHaveLength(5);
  expect(first(mismatch.state).cns).toBe(erp.cns);
  const unknown=submit(s,"IMP-06",[{...erp,code:"1070"}],t+hour*72);
  expect(first(unknown.state)).toMatchObject({cns:"",created:"",erp:"Manual Update Pending"});
  expect(unknown.log.unmatched).toBe(0);
  expect(pick(13,active(unknown.state),s.settings)).toHaveLength(0);
  expect(first(s).deadline).toBe("");
  expect(first(manual)).toMatchObject({time:"09:59",eligible:first(s).eligible,deadline:""});
});
it("previews, fills and reconciles all four movements in one ERP import without changing the original state",()=>{
  const s=initial(),now=t+48*hour;
  s.settings.customers=[{name:"Partner",code:"0090",customer:"ERP Partner"}];
  let st=submit(s,"IMP-01",[direct,{...direct,trip:"02",vin:"v2",destination:"TVPB"}]).state;
  st=submit(st,"IMP-03",[{trip:"02",secondLoad:"S",secondVehicle:"YY 45",handoff:"T110",primaryGrossFreight:"11",secondFreight:"20"}]).state;
  st=submit(st,"IMP-02",[{...direct,trip:"03",vin:"v3"}]).state;
  st=submit(st,"IMP-05",[{trip:"03",trans:"Partner",secondDate:direct.invoice,secondaryGrossFreight:"10"}]).state;
  const rows=active(st).map((j,i)=>({...erp,trip:j.trip,code:j.code,consignee:j.consignee,address:j.address,consignor:j.secondaryInfo?.erpCustomer||j.customer,
    invoice:j.code==="1069"?"2026-06-02":erp.invoice,vehicle:j.code==="1069"?"YY45":erp.vehicle,cns:"000"+(i+1),created:"02-Jun-2026 14:00"}));
  first(st).remarks="Keep this";
  const preview=submit(st,"IMP-06",rows,now,"preview");
  expect(preview.log).toMatchObject({filled:4,held:0,inserted:4,updated:0,matched:4});
  expect(preview.proposals?.map(p=>p.code)).toEqual(["1068","1070","1069","0090"]);
  expect(active(st).every(j=>!j.cns)).toBe(true);
  const committed=submit(st,"IMP-06",rows,now);
  expect(committed.changes).toEqual(preview.changes);
  expect(first(committed.state).remarks).toBe("Keep this");
  active(committed.state).forEach((j,i)=>{
    expect(j).toMatchObject({cns:rows[i].cns,created:"2026-06-02",time:"14:00",by:admin.actor,status:"CNS Created",erp:"Matched",eligible:active(st)[i].eligible});
  });
  expect(submit(committed.state,"IMP-06",rows,now+hour).changes).toEqual([]);
  const conflicting=submit(committed.state,"IMP-06",[{...rows[0],cns:"9999"}],now);
  expect(first(conflicting.state).cns).toBe("0001");
  expect(conflicting.log.filled).toBe(0);
});
it("accepts consignor aliases when the customer code matches and still checks carrier and quantity",()=>{
  const st=submit(initial(),"IMP-01",[{...direct,tripFreight:""}]).state;
  const result=submit(st,"IMP-06",[{...erp,vehicle:"OTHER",quantity:"2",consignor:"Other"}],t+48*hour);
  expect(result.log).toMatchObject({filled:1,held:0,unmatched:1});
  const j=first(result.state);
  expect(j).toMatchObject({cns:erp.cns,created:"2026-06-02",eligible:"",amount:null,erp:"Mismatch Found"});
  expect(j.differences?.map(d=>d.field)).toEqual(["CBU Quantity Mismatch","Carrier Number Mismatch"]);
  expect(result.proposals?.[0].differences).toEqual(j.differences?.map(d=>d.field));
});
it("holds unsafe ERP assignments and retains only validated movement evidence",()=>{
  const now=t+48*hour;
  const invalid:Fields[]=[{code:""},{code:"1070"},
    {cns:""},{created:"31-Feb-2026"},{created:"01-Jan-2027"},{time:"27:00"}];
  for(const patch of invalid){
    const result=submit(base(),"IMP-06",[{...erp,...patch}],now);
    expect(result.changes).toEqual([]);
    expect(result.log).toMatchObject({filled:0,held:1,ignored:1});
  }
  expect(submit(base(),"IMP-06",[{...erp,branch:"OTHER"}],now).changes).toEqual([]);
  const unmapped=submit(initial(),"IMP-02",[direct]).state;
  expect(submit(unmapped,"IMP-06",[erp],now).changes).toEqual([]);
  const duplicate=submit(base(),"IMP-06",[erp,erp],now);
  expect(duplicate.log).toMatchObject({filled:1,duplicate:1,matched:1});
  for(const other of [{...erp,cns:"000099"},{...erp,created:"01-Jun-26"}]){
    expect(submit(base(),"IMP-06",[erp,other],now).changes).toEqual([]);
  }
  const st=submit(base(),"IMP-01",[{...direct,trip:"02",vin:"v2"}]).state;
  const shared=submit(st,"IMP-06",[erp,{...erp,trip:"02"}],now);
  expect(shared.log).toMatchObject({filled:2,held:0,inserted:2,matched:2,unmatched:0});
  expect(active(shared.state).every(j=>j.cns===erp.cns&&j.erpIssued&&j.erp==="Matched")).toBe(true);
  expect(shared.proposals?.every(p=>!p.differences.length)).toBe(true);
  expect(submit(shared.state,"IMP-06",[erp,{...erp,trip:"02"}],now).changes).toEqual([]);
  const partial=submit(st,"IMP-06",[erp,{...erp,trip:"02",code:"1070",cns:"000004"}],now);
  expect(partial.log).toMatchObject({filled:1,held:1,inserted:1,matched:1});
  expect(active(partial.state)[1].cns).toBe("");
  expect(()=>submit(partial.state,"BULK",[{...erp,trip:"02"}],now,"manual")).toThrow(/Duplicate CNS/);
  const taken=submit(partial.state,"IMP-06",[{...erp,trip:"02"}],now);
  expect(taken.log).toMatchObject({filled:1,matched:2});
  const historic=runCns(base(),command("IMP-06",[erp],1),admin,now,[{id:1,cluster:"BID","Trip No":"OTHER",CNS_Number:erp.cns}]);
  expect(historic.changes).toEqual([]);
});
it("accepts a repeated CNS total only across distinct trips with the same nonempty ERP consignor",()=>{
  const now=t+48*hour;
  const st=submit(base(),"IMP-01",[{...direct,trip:"02",vin:"v2"},{...direct,trip:"02",vin:"v3"}]).state;
  const rows=[{...erp,consignor:"ERP Partner Ltd.",quantity:"3"},{...erp,trip:"02",consignor:"ERP PARTNER LTD",quantity:"3"}];
  const accepted=submit(st,"IMP-06",rows,now);
  expect(accepted.log).toMatchObject({matched:2,unmatched:0});
  expect(accepted.proposals?.every(p=>!p.differences.length)).toBe(true);
  expect(active(accepted.state).map(j=>j.quantity)).toEqual([1,2]);
  expect(active(accepted.state).every(j=>j.bill===erp.bill)).toBe(true);
  for(const consignor of ["Other",""]){
    const rejected=submit(st,"IMP-06",[rows[0],{...rows[1],consignor}],now);
    expect(rejected.log).toMatchObject({matched:0,unmatched:2});
    expect(rejected.proposals?.every(p=>p.differences.includes("Duplicate CNS Number"))).toBe(true);
  }
  const wrong=submit(st,"IMP-06",rows.map(row=>({...row,quantity:"4"})),now);
  expect(active(wrong.state).every(j=>j.erpError==="CBU Quantity Mismatch")).toBe(true);
  const changed=submit(accepted.state,"IMP-06",[{...rows[1],consignor:"Other"}],now);
  expect(changed.log.unmatched).toBe(2);
  expect(submit(changed.state,"IMP-06",[rows[1]],now).log.matched).toBe(2);
});
it("uses CNS write permissions on ERP import and keeps accounting reconciliation only",()=>{
  const st=base(),cmd=command("IMP-06",[erp],st.version),now=t+48*hour;
  for(const role of ["Admin","Billing","Operations"]){
    expect(runCns(st,cmd,{...admin,role,update:true},now).log.filled).toBe(1);
  }
  expect(runCns(st,cmd,{...admin,role:"Accounting"},now).changes).toEqual([]);
  expect(()=>runCns(st,cmd,{...admin,role:"Management"},now)).toThrow(/Access denied/);
  expect(()=>runCns(st,cmd,{...admin,role:"Operations",create:true},now)).toThrow(/Access denied/);
});
it("preserves historical evidence, rejects changed revisions, denies role escalation",()=>{
  const cmd=command("IMP-01",[direct]);
  expect(()=>runCns(initial(),cmd,{...admin,role:"Management"},t)).toThrow(/denied/);
  expect(()=>runCns(initial(),cmd,{...admin,role:"Operations"},t)).toThrow(/denied/);
  expect(()=>runCns(base(),cmd,admin,t)).toThrow(/Refresh/);
  const result=runCns(initial(),cmd,admin,t,[{cluster:"BID",id:12,VIN_Number:"V1","Trip No":"00123",Dispatch_Date:"2026-06-02",CNS_Number:"Z"}]);
  expect(first(result.state)).toMatchObject({dispatch:"2026-06-02",cns:"",status:"Ready for CNS Creation"});
});
it("records explicit admin corrections, preserves the original eligibility timestamp and denies silently replacing a number",()=>{
  const a=submit(base(),"BULK",[erp],t+30*hour,"manual").state;
  const cmd={...command("BULK",[{...erp,cns:"0010"}],a.version,"correct"),reason:"Verified revised number"};
  expect(()=>runCns(a,cmd,{...admin,role:"Billing"},t+31*hour)).toThrow();
  const corrected=runCns(a,cmd,admin,t+31*hour);
  expect(first(corrected.state)).toMatchObject({cns:"0010",status:"CNS Created",erp:"Verification Pending",eligible:first(a).eligible});
  expect(corrected.changes[0].before).toMatchObject({cns:erp.cns});
});
function reviewedFile(source:"IMP-01"|"IMP-02",data:Fields,version=0){
  const fields={...data,group:"GUJ"};
  return {...command(source,[fields],version),period:"2026-06",headers:Object.keys(fields),rows:[{fields,line:2,cells:Object.values(fields)}]};
}
it("isolates preview, commits to the existing SQLite database, audits changes and blocks stale writes",()=>{
  const root=mkdtempSync(join(tmpdir(),"cns-test-")),old=process.env.TLI_LOCAL_LOGIN;
  try{
    process.env.TLI_LOCAL_LOGIN="password";provisionLocal(root);
    const password=readFileSync(join(root,"local-logins.txt"),"utf8").match(/Password: (\S+)/)![1];
    const token=access("password","",{username:"admin",password},"next",root).token!;
    const call=(data:object)=>access("workspace",token,{action:"cns",...data},"next",root);
    const cmd=reviewedFile("IMP-01",direct);
    expect(call({...cmd,op:"preview"}).status).toBe(200);
    expect((call({op:"read"}).body.state as State).version).toBe(0);
    expect(call(cmd).status).toBe(200);expect(call(cmd).status).toBe(400);
    expect(call({...cmd,version:1}).status).toBe(409);
    expect(active(call({op:"read"}).body.state as State)).toHaveLength(1);
    expect(call({op:"history",key:'["00123","1068"]'}).body.events).toHaveLength(1);
    const oldIndex=new DatabaseSync(join(root,"accounts.sqlite"));
    try{oldIndex.exec("create unique index cns_numbers on cns_requirements(cns) where cns is not null");}
    finally{oldIndex.close();}
    expect(call(reviewedFile("IMP-01",{...direct,trip:"02",vin:"V2"},1)).status).toBe(200);
    const shared=command("IMP-06",[erp,{...erp,trip:"02",quantity:"2"}],2);
    expect(call({...shared,op:"preview"}).body.log).toMatchObject({filled:2,matched:1,unmatched:1});
    expect(call(shared).status).toBe(200);
    const restored=active(call({op:"read"}).body.state as State);
    expect(restored).toHaveLength(2);
    expect(restored.every(j=>j.cns===erp.cns&&j.erpIssued&&!j.erpError.includes("Duplicate CNS Number"))).toBe(true);
    expect(restored.find(j=>j.trip==="02")?.erpError).toContain("CBU Quantity Mismatch");
    expect(call({...shared,version:3}).status).toBe(200);
  }finally{if(old===undefined)delete process.env.TLI_LOCAL_LOGIN;else process.env.TLI_LOCAL_LOGIN=old;rmSync(root,{recursive:true,force:true});}
},15000);
it("supports Excel, HTML, CSV, normalizes dates and headers, preserves identifiers",async()=>{
  expect(dateOnly("45658")).toBe("2025-01-01");
  expect(mapping("IMP-06",[" invoice_no ","CnS_ NO","customer_cust_code"])).toMatchObject({trip:0,cns:1,code:2});
  expect((await readPortalFile("<table><tr><td>Trip</td><td>VIN</td></tr></table>"))[0]).toEqual(["Trip","VIN"]);
  expect((await readPortalFile("Trip,VIN\n001,V1"))[1][0]).toBe("001");
  for(const bookType of ["xls","xlsx"] as const){
    const b=XLSX.utils.book_new();XLSX.utils.book_append_sheet(b,XLSX.utils.aoa_to_sheet([["Trip","VIN"],["00007","00003"]]));
    const data=XLSX.write(b,{bookType,type:"array"});
    expect((await readPortalFile(new File([data],"a."+bookType)))[1][0]).toBe("00007");
  }
});
it("generates every workbook, filters records, totals once, and neutralizes formulas",async()=>{
  const s=submit(base(),"IMP-01",[{...direct,vin:"v2"},{...direct,vin:"v3",trip:"other"}]).state;
  const blocked=submit(initial(),"IMP-01",[{...direct,tripFreight:""}]).state;
  const missing=pick(20,[first(s),first(blocked)],blocked.settings);
  expect(missing).toEqual([first(blocked)]);
  expect(exportSheets(20,missing,blocked)[0].rows[0].slice(-3)).toEqual(["","TRIP FREIGHT","Freight pending"]);
  expect(Object.values(reportNames).join(" ")).not.toMatch(/overdue|sla|on.time/i);
  for(const i of Object.keys(reportNames).map(Number)){
    const list=pick(i,active(s).slice(0,1),s.settings);
    const out=exportSheets(i,list,s);
    for(const sheet of out){
      if(i===7){expect(sheet.header).toEqual(["CNS Date","Customer Name","CBU Quantity","Branch Code","Consignee Name","Consignee Address","Invoice Date","Trip No","Freight Amt","Carrier No"]);continue;}
      if(i===20){
        expect(sheet.header).toEqual(["Trip No","ERP Customer Code","CNS Concern","Dispatch Date","CNS Number","CNS Date","CNS Status","Freight Amount","Freight Source","Non Eligibility Reason"]);
        expect(sheet.rows).toEqual([]);
        continue;
      }
      const excluded=["Dispatch Confirmation","Freight Source","ERP Bill Flag","Bill Flag","TVP","Second Load","Second Vehicle",
        "Updated By","POD Status","Dependencies","Remarks","CNS Time","CNS Update Date & Time","CNS Eligibility Date & Time",
        "Primary TPT","Second Leg Origin","Secondary TPT","Financial Year","Consignor Name","Customer Name"];
      expect(sheet.header.filter(h=>excluded.includes(h))).toEqual([]);
      expect(sheet.header.filter(h=>h==="Consigner Name")).toHaveLength(1);
      expect(csv(sheet).split("\r\n")[0]).toBe("\uFEFF"+sheet.header.map(h=>'"'+h+'"').join(","));
      expect(sheet.header.join(" ")).not.toMatch(/SLA|Deadline|Pending Hours|Overdue|On.time|Assessed/i);
      expect(sheet.rows.every(row=>row.length===sheet.header.length)).toBe(true);
      const invoice=sheet.header.indexOf("Invoice Date");
      if(sheet.name==="ERP evidence")expect(sheet.header.slice(5,9)).toEqual(["Branch Code","Consignee Name","Consignee Address","Invoice Date"]);
      else if(invoice>=0)expect(sheet.header[invoice+1]).toBe(i===5?"POD Date":"Dispatch Date");
    }
    const file=await (await workbook(out,t)).xlsx.writeBuffer();
    const book=XLSX.read(file,{type:"array"});
    expect(book.SheetNames).toHaveLength(out.length);
    if(i===0){
      const ws=book.Sheets[book.SheetNames[0]];
      expect(ws.N2.v).toBe("00123");expect(ws.P3.v).toBe(2);expect(ws.T3.v).toBe(1234.56);
      expect(ws.N4).toBeUndefined();
    }
  }
  expect(csv({name:"Safety",header:["Remarks"],rows:[["=1+1"]]})).toContain("'=1+1");
},30000);

it("reads large HTML-based XLS files and stores only TVPFret rows for existing monthly trips",async()=>{
  const source="IMP-05",n=10_100;
  const header="<tr><th>TRIP</th><th>TRANS_NAME</th><th>SEC_FRET_AMT</th><th>SEC_LOAD_DATE</th></tr>";
  const body=Array.from({length:n},(_,i)=>'<tr class="'+("x".repeat(420))+'"><td>00'+i+'</td><td>T &amp; Co</td><td>100.50</td><td>01-Jun-2026</td></tr>').join("");
  const html="<div><table>"+header+body+"</table></div>";
  expect(html.length).toBeGreaterThan(limits.pasteChars);
  await expect(readPortalFile(html)).rejects.toThrow(/Paste up to/);
  const grid=await readPortalFile(new File([html],"synthetic.xls"));
  const rows=dataRows(grid,0,mapping(source,grid[0]),source);
  expect(rows).toHaveLength(n);
  expect(rows[n-1]).toMatchObject({line:n+1,fields:{trip:"0010099",trans:"T & Co"}});
  const s=submit(initial(),"IMP-02",[{...direct,trip:"0010099"}]).state;
  const cmd={op:"preview",source,version:s.version,headers:grid[0],rows} as const;
  const preview=runCns(s,cmd,admin,t);
  expect(preview.log).toMatchObject({inserted:1,ignored:n-1,rejected:0,conflicting:0});
  expect(Object.keys(s.rows)).toHaveLength(1);
  const committed=runCns(s,{...cmd,op:"commit"},admin,t);
  expect(committed.changes).toEqual(preview.changes);
  expect(committed.changes.filter(c=>c.entity==="source")).toHaveLength(1);
  expect(Object.values(committed.state.rows).filter(e=>e.source===source)).toMatchObject([{line:n+1,raw:{headers:grid[0],values:grid[n]}}]);
  expect(runCns(committed.state,{...cmd,version:committed.state.version},admin,t).log).toMatchObject({duplicate:1,ignored:n-1});
},30000);
it("reads larger pastes, allows 50,000 rows with a final newline, and applies explicit bounds",async()=>{
  const csv="TRIP,TRANS_NAME\n"+"001,Example Carrier\n".repeat(limits.rows);
  expect((await readPortalFile(csv)).length).toBe(limits.rows+1);
  await expect(readPortalFile(csv+"002,Extra")).rejects.toThrow(/50,000/);
  await expect(readPortalFile({size:limits.fileBytes+1} as File)).rejects.toThrow(/25 MB/);
  await expect(readPortalFile("Trip,"+"A".repeat(513))).rejects.toThrow(/Row 1, column 2/);
  expect((await readPortalFile(Array(128).fill("a").join(",")))[0]).toHaveLength(128);
  await expect(readPortalFile(Array(129).fill("a").join(","))).rejects.toThrow(/128 columns/);
  expect((await readPortalFile('name,value\n"Carrier, ""ABC""",001'))[1]).toEqual(['Carrier, "ABC"',"001"]);
  expect(()=>runCns(initial(),{source:"IMP-05",op:"commit",version:0,rows:Array(limits.rows+1)},admin,t)).toThrow(/50,000/);
});
it("checks mapped request size in bytes and handles a large valid body",async()=>{
  const data="₹".repeat(3_000_000);
  const request=new Request("https://example.test",{method:"POST",body:data});
  expect((await readWorkspaceBody(request))?.length).toBe(data.length);
  const invalid=new Request("https://example.test",{method:"POST",headers:{"content-length":String(limits.requestBytes+1)}});
  expect(await readWorkspaceBody(invalid)).toBeNull();
});

it("saves all four categories atomically, preserves them on refresh and reimport and rechecks after admin correction",()=>{
  const s=initial();
  s.settings.addresses.TVPB="Verified Yard";s.settings.customers=[{name:"Other",code:"0009",customer:"Other"}];
  const primary=[direct,{...direct,trip:"02",vin:"v2",destination:"TVPB"}];
  let st=submit(s,"IMP-01",primary).state;
  st=submit(st,"IMP-03",[{trip:"02",primaryGrossFreight:"2",secondFreight:"3",secondLoad:"S",secondVehicle:"AB",handoff:"T110"}]).state;
  st=submit(st,"IMP-02",[{...direct,trip:"03",vin:"V3"}]).state;
  st=submit(st,"IMP-05",[{trip:"03",trans:"Other",dealer:"Short",secondaryGrossFreight:"1",cons:"T335"}]).state;
  expect(active(st).map(j=>j.code)).toEqual(["1068","1070","1069","0009"]);
  const rows=active(st).map((j,i)=>({...erp,trip:j.trip,code:j.code,consignee:j.consignee,address:j.address,consignor:j.customer,cns:"000"+i,invoice:j.code==="1069"?"2026-06-02":erp.invoice,vehicle:j.code==="1069"?"AB":erp.vehicle}));
  const now=t+48*hour;
  expect(()=>submit(st,"BULK",[rows[0],{...rows[1],cns:""}],now,"manual")).toThrow();
  expect(active(st).every(j=>!j.cns)).toBe(true);
  st=submit(st,"BULK",rows,now,"manual").state;
  st=submit(st,"IMP-01",primary,now).state;
  expect(active(st).every(j=>j.erp==="Verification Pending"&&j.cns&&j.created)).toBe(true);
  const wrong=rows.map((v,i)=>i?v:{...v,cns:"099"});
  st=submit(st,"IMP-06",wrong,now).state;
  expect(active(st).filter(j=>j.erp==="Matched")).toHaveLength(3);
  const fix={...command("BULK",[wrong[0]],st.version,"correct"),reason:"Verified correction"};
  st=runCns(st,fix,admin,now).state;
  expect(first(st).erp).toBe("Matched");
  expect(active(runCns(st,{op:"verify",version:st.version},admin,now).state).every(j=>j.erp==="Matched")).toBe(true);
});
it("handles ambiguous ERP, code candidates, duplicates and absent records independently",()=>{
  const now=t+48*hour;
  const s=submit(base(),"BULK",[erp],now,"manual").state;
  const check=(rows:Fields[])=>first(submit(s,"IMP-06",rows,now).state);
  expect(check([{...erp,code:"2222"}]).erpError).toBe("ERP Customer Code Mismatch");
  expect(check([{...erp,code:""}]).erpError).toBe("ERP Customer Code Mismatch");
  expect(check([{...erp,code:"1001"}]).erpError).toBe("ERP Customer Code Mismatch");
  expect(check([erp,{...erp,cns:"another"}]).erp).toBe("Matched");
  expect(check([erp,{...erp,code:"ZZ"}]).erp).toBe("Ambiguous Match");
  expect(check([{...erp,branch:"ZZ"}]).erp).toBe("Not Found in ERP");
  expect(check([{...erp,consignor:"Other"}]).erp).toBe("Matched");
  expect(check([{...erp,consignor:"Other",code:"2222"}]).erpError).toBe("ERP Customer Code Mismatch, Consignor Name Mismatch");
  for(const bill of ["","Unknown"])expect(check([{...erp,bill}]).erpError).toBe("Bill Flag Mismatch");
  for(const bill of ["Bill Prepared","BILL_NOT_PREPARED","Not to Bill"]){
    const j=check([{...erp,consignor:"Maruti Suzuki India Limited - nf",bill}]);
    expect(j.erp).toBe("Matched");
    expect(billing(j,s.settings)).toBe(bill==="BILL_NOT_PREPARED"?"ERP Billing Pending":bill);
  }
  expect(check([{...erp,cns:"A"},{...erp,cns:"B"}]).erp).toBe("Ambiguous Match");
  expect(check([{...erp,trip:"unrelated"}]).erp).toBe("Not Found in ERP");
  const second=submit(s,"IMP-01",[{...direct,trip:"002",vin:"V2"}],now).state;
  const two=submit(second,"BULK",[{...erp,trip:"002",cns:"000004"}],now,"manual").state;
  const shared=submit(two,"IMP-06",[erp,{...erp,trip:"002"}],now).state;
  expect(first(shared).erp).toBe("Matched");
  expect(active(shared)[1].erpError).toBe("CNS Number Mismatch");
});
it("preserves extra, blank and repeated source columns",async()=>{
  const g=await readPortalFile('Trip No,VIN Number,Extra,Extra,Blank\n001,v1,  padded ,00004,');
  for(const source of ["IMP-01","IMP-02"] as const){
    const cmd={op:"commit",version:0,source,headers:g[0],rows:dataRows(g,0,mapping(source,g[0]),source)};
    const s=runCns(initial(),cmd,admin,t).state;
    expect(sourceSheets(Object.values(s.rows))[0]).toMatchObject({header:g[0],rows:[g[1]]});
    expect(runCns(s,{...cmd,version:1},admin,t).log.duplicate).toBe(1);
  }
  expect(dateOnly("4/25/2026 9:15:00 AM")).toBe("2026-04-25");
  expect(()=>dataRows([["TRIP","NET_SEC_FRET_AMT"]],0,{vin:-1},"IMP-02")).toThrow(/IMP-05/);
});

it.each(["GUJ","KT","PUNE"])("uses the Primary monthly Dealer Name and freight directly for %s",group=>{
  const grid=[
    ["Trip No","Dealer","Dealer Name","Load No","Regn No","Invoice Date","Destination City","Exclusive Group","VIN Number","TRIP FREIGHT"],
    ["0001","00055","Sample Dealer","003","AB01","01-Jun-2026","Sample City",group,"V1","111.20"],
    ["0001","00055","Sample Dealer","003","AB01","01-Jun-2026","Sample City",group,"V2","111.20"]
  ];
  const rows=dataRows(grid,0,mapping("IMP-01",grid[0]),"IMP-01");
  const cmd={op:"commit",version:0,source:"IMP-01",headers:grid[0],rows} as const;
  const s=runCns(initial(),cmd,admin,t).state;
  expect(active(s)).toMatchObject([{code:"1068",customer:"MARUTI SUZUKI INDIA LIMITED (NF)",origin:"BID",concern:"Primary",trip:"0001",dealer:"Sample Dealer",consignee:"Sample Dealer",address:"Sample City",amount:11120,quantity:2,status:"Ready for CNS Creation"}]);
  expect(runCns(s,{...cmd,version:1},admin,t+hour).changes).toHaveLength(0);
});
it.each([
  ["TVPB","MSIL TVP, Bangalore(TVPB)","Dabaspet"],
  ["TVPN","MSIL TVP, Nagpur(TVPN)","Nagpur"]
])("keeps the %s consignee and address on 1070 through reimport and export", (group,consignee,address)=>{
  const monthly={...direct,destination:"",group};
  const s=submit(initial(),"IMP-01",[monthly]).state;
  const priced=submit(s,group==="TVPB"?"IMP-03":"IMP-04",[{trip:direct.trip,primaryGrossFreight:"99",handoff:"T111",secondLoad:"A",secondVehicle:"BB",secondFreight:"123"}]).state;
  const again=submit(priced,"IMP-01",[monthly],t+hour).state;
  expect(active(again)).toMatchObject([
    {code:"1070",tvp:group,consignee,address,dealer:direct.dealer,eligible:new Date(t).toISOString()},
    {code:"1069",consignee:direct.dealer,address:direct.city}
  ]);
  const report=sheets(4,[first(again)],again)[0];
  expect(report.rows[0].slice(11,13)).toEqual([consignee,address]);
});
it("keeps uncertain movements out of direct 1068",()=>{
  const row={...direct,destination:"",group:"GUJ"};
  expect(first(submit(initial(),"IMP-01",[{...row,group:"UNVERIFIED"}]).state).code).toBe("");
  expect(first(submit(initial(),"IMP-01",[{...row,dealer:"",dealerId:"123"}]).state).eligible).toBe("");
  expect(first(submit(initial(),"IMP-02",[row]).state).code).toBe("");
  expect(first(submit(initial(),"IMP-01",[row,{...row,vin:"V2",dealer:"Different"}]).state).eligible).toBe("");
});
it("repairs previously unassigned direct trips once, with an audit and update rights",()=>{
  const s=submit(initial(),"IMP-01",[{...direct,destination:"",group:"UNKNOWN"}]).state;
  first(s).group="KT";first(s).remarks="Keep this";
  Object.values(s.rows)[0].fields.group="KT";
  const cmd={op:"directDealers",version:s.version};
  expect(()=>runCns(s,cmd,{...admin,role:"Management"},t)).toThrow(/denied/);
  const fixed=runCns(s,cmd,admin,t);
  expect(active(fixed.state)).toMatchObject([{code:"1068",consignee:"Sample",remarks:"Keep this",amount:123456}]);
  expect(fixed.log.updated).toBe(1);
  expect(fixed.changes).toHaveLength(2);
  expect(fixed.state.rows).toEqual(s.rows);
  expect(pendingDirectTrips(fixed.state).size).toBe(0);
});

it("uses Secondary TRANS_NAME in the register and Excel even for previously unmapped customers",async()=>{
  const s=submit(initial(),"IMP-02",[direct]).state;
  const grid=[["TRIP","SEC_LOAD_NO","SEC_REG_NO","TRANS_NAME","CONS_NAME","SEC_FRET_AMT"],
    [direct.trip,direct.load,direct.vehicle,"Primary Partner","Short dealer","200.59"]];
  const source="IMP-05";
  const rows=dataRows(grid,0,mapping(source,grid[0]),source);
  const updated=runCns(s,{op:"commit",source,headers:grid[0],rows,version:s.version},admin,t).state;
  const j=first(updated);
  expect(j).toMatchObject({primary:"Primary Partner",customer:"Primary Partner",consignee:"Sample",code:"",eligible:""});
  const legacy={...j,customer:""};
  const out=sheets(6,[legacy],updated);
  const detail=out[1];
  expect(detail.rows[0][detail.header.indexOf("Customer Name")]).toBe("Primary Partner");
  const book=await workbook(out,t);
  expect(book.worksheets[1].getCell("J2").value).toBe("Primary Partner");
  expect(book.worksheets[1].getCell("L2").value).toBe("Sample");
  const exported=exportSheets(6,[legacy,{...legacy,trip:"002",consignor:"Recorded name"}],updated);
  const reduced=await workbook(exported,t);
  const productivity=exportSheets(15,[legacy],updated);
  expect(productivity[0].rows[0][productivity[0].header.indexOf("Required")]).toBe(1);
  expect(productivity[1].header).toEqual(exported[1].header);
  for(const sheet of [...exported,...productivity]){
    expect(sheet.header).toContain("Consigner Name");
    expect(sheet.header.filter(h=>["ERP Reconciliation","Dealer Code","POD Date","Secondary Load Date","SEC_CONS","CONS_NAME"].includes(h))).toEqual([]);
  }
  expect(csv(exported[0])).toContain("Primary Partner · Recorded name");
  expect(reduced.worksheets[0].getCell("D2").value).toBe(2);
  expect(reduced.worksheets[1].getCell("J2").value).toBe("Primary Partner");
  expect(reduced.worksheets[1].getCell("J3").value).toBe("Recorded name");
  expect(reduced.worksheets[1].getCell("K2").value).toBe("Sample");
  expect(exportSheets(7,[legacy],updated)[0].header).toContain("Freight Amt");
  const revision=submit(updated,source,[{...rows[0].fields,trans:"Revised Partner"}]).state;
  expect(first(revision)).toMatchObject({customer:"Revised Partner",consignee:"Sample",code:""});
  const ambiguous=submit(s,source,[{trip:direct.trip,trans:"Partner A",secondLoad:"001"},{trip:direct.trip,trans:"Partner B",secondLoad:"002"}]).state;
  expect(first(ambiguous)).toMatchObject({customer:"",code:"",status:"Secondary Load Matching Failed"});
});

it("records and verifies Secondary CNS with pending customer codes and freight",()=>{
  const trips=[direct,{...direct,trip:"002",vin:"V2"}];
  const start=submit(initial(),"IMP-02",trips).state;
  const pending=submit(start,"IMP-05",[
    {trip:direct.trip,trans:"Partner",secondaryGrossFreight:"100"},
    {trip:"002",trans:"Partner"}
  ]).state;
  expect(active(pending).every(canRecordCns)).toBe(true);
  const manual:Fields[]=[{trip:direct.trip,code:"",created:"2026-06-01",cns:"000003",remarks:"Original"},
    {trip:"002",code:"",created:"2026-06-01",cns:"000004"}];
  const cmd=command("BULK",manual,pending.version,"manual");
  expect(()=>runCns(pending,cmd,{...admin,role:"Management"},t)).toThrow(/denied/);
  expect(()=>submit(pending,"BULK",[manual[0],{...manual[1],created:""}],t,"manual")).toThrow(/both/);
  expect(()=>submit(pending,"BULK",[manual[0],{...manual[1],cns:"000003"}],t,"manual")).toThrow(/Duplicate/);
  const saved=runCns(pending,cmd,{...admin,role:"Operations"},t).state;
  expect(active(saved).every(j=>j.status==="CNS Created"&&!j.eligible&&!j.code&&j.erp==="Verification Pending")).toBe(true);
  const imported=submit(saved,"IMP-06",[{...erp,code:"0009",consignor:"Partner",created:"01-Jun-2026"}]).state;
  expect(first(imported)).toMatchObject({cns:"000003",erp:"Mismatch Found",erpError:"ERP Customer Code Mismatch"});
  const reloaded=submit(imported,"IMP-02",trips).state;
  expect(active(reloaded)).toHaveLength(2);
  const mapped=runCns(reloaded,{op:"config",version:reloaded.version,reason:"Approved",settings:{
    ...reloaded.settings,customers:[{name:"Partner",code:"0009",customer:"Partner"}]
  }},admin,t+hour).state;
  expect(active(mapped)).toHaveLength(2);
  expect(first(mapped)).toMatchObject({code:"0009",cns:"000003",erp:"Matched",created:"2026-06-01",updated:new Date(t).toISOString(),remarks:"Original",by:"synthetic"});
  expect(active(mapped)[1]).toMatchObject({code:"0009",cns:"000004",eligible:"",amount:null});
  const priced=submit(mapped,"IMP-05",[{trip:"002",trans:"Partner",secondaryGrossFreight:"55",secondDate:direct.invoice}],t+hour*2).state;
  expect(active(priced)[1]).toMatchObject({code:"0009",cns:"000004",amount:5500,eligible:new Date(t+2*hour).toISOString()});
  const changed=submit(saved,"IMP-05",[{trip:direct.trip,trans:"Different Partner"}]).state;
  expect(first(changed).issues.join()).toContain("Conflict");
  expect(first(changed)).toMatchObject({primary:"Partner",cns:"000003"});
  const conflict=submit(start,"IMP-05",[{trip:direct.trip,trans:"Partner",secondLoad:"wrong"}]).state;
  expect(canRecordCns(first(conflict))).toBe(false);
  expect(()=>submit(conflict,"BULK",[manual[0]],t,"manual")).toThrow(/dependencies/);
  expect(canRecordCns(first(submit(initial(),"IMP-01",[{...direct,tripFreight:""}]).state))).toBe(false);
});

it.each(["IMP-03","IMP-04"] as const)("stores %s freight only after a Primary monthly trip exists",source=>{
  const secondary=submit(initial(),"IMP-02",[direct]).state;
  const rows=[{trip:direct.trip,primaryGrossFreight:"75"},{trip:"UNRELATED",primaryGrossFreight:"invalid"}];
  const early=submit(secondary,source,rows);
  expect(early.log).toMatchObject({ignored:2,inserted:0,rejected:0});
  expect(early.changes).toEqual([]);
  const primary=submit(early.state,"IMP-01",[{...direct,vin:"V2",destination:source==="IMP-03"?"TVPB":"TVPN"}]).state;
  const imported=submit(primary,source,rows);
  expect(imported.log).toMatchObject({ignored:1,inserted:1,rejected:0});
  expect(active(imported.state).find(j=>j.origin==="BID")?.amount).toBe(7500);
  expect(JSON.stringify(imported)).not.toContain("UNRELATED");
  expect(submit(imported.state,source,rows).changes).toEqual([]);
});

it("persists a provisional Secondary CNS across SQLite reload, correction and mapping without duplicate numbers",()=>{
  const root=mkdtempSync(join(tmpdir(),"secondary-cns-")),old=process.env.TLI_LOCAL_LOGIN;
  try{
    process.env.TLI_LOCAL_LOGIN="password";provisionLocal(root);
    const password=readFileSync(join(root,"local-logins.txt"),"utf8").match(/Password: (\S+)/)![1];
    const token=access("password","",{username:"admin",password},"next",root).token!;
    function call(data:object){
      const result=access("workspace",token,{action:"cns",...data},"next",root);
      expect(result.status).toBe(200);
      return result.body.state as State;
    }
    call(reviewedFile("IMP-02",direct));
    call(command("IMP-05",[{trip:direct.trip,trans:"Partner"},{trip:"SKIPPED-TRIP",trans:"Other"}],1));
    const entry={trip:direct.trip,code:"",cns:"0050",created:"2025-01-02"};
    call(command("BULK",[entry],2,"manual"));
    const saved=call({op:"read"});
    expect(first(saved)).toMatchObject({status:"CNS Created",cns:"0050",created:"2025-01-02"});
    call({...command("BULK",[{...entry,cns:"0051"}],3,"correct"),reason:"Verified number"});
    call({op:"config",version:4,reason:"Verified customer",settings:{...saved.settings,customers:[{name:"Partner",customer:"Partner",code:"0040"}]}});
    const reload=call({op:"read"});
    expect(active(reload)).toMatchObject([{code:"0040",cns:"0051",created:entry.created,fromUnmapped:true}]);
    expect(Object.values(reload.jobs).filter(j=>j.cns)).toHaveLength(1);
    call(command("IMP-06",[{...erp,created:entry.created,cns:"0051",code:"0040",consignor:"Partner"},
      {...erp,trip:"SKIPPED-TRIP"},{...erp,branch:"SKIPPED-BRANCH"}],reload.version));
    const db=new DatabaseSync(join(root,"accounts.sqlite"),{readOnly:true});
    try{
      const stored=db.prepare("select source, payload from cns_evidence order by source").all();
      expect(stored.map(r=>r.source)).toEqual(["IMP-02","IMP-05","IMP-06"]);
      const changes=db.prepare("select * from cns_changes").all();
      const batches=db.prepare("select * from cns_batches").all();
      expect(JSON.stringify({stored,changes,batches})).not.toContain("SKIPPED-");
    }finally{db.close();}
  }finally{
    if(old===undefined)delete process.env.TLI_LOCAL_LOGIN;else process.env.TLI_LOCAL_LOGIN=old;
    rmSync(root,{recursive:true,force:true});
  }
},30000);

it.each(["TVPB","TVPN"])("uses only the %s second-leg challan load and carrier for 1069 in preparation, exports and ERP matching",async yard=>{
  const s=initial();
  s.settings.addresses={TVPB:"B yard",TVPN:"N yard"};
  const p=submit(s,"IMP-01",[{...direct,destination:yard}]).state;
  const source=yard==="TVPB"?"IMP-03":"IMP-04";
  const grid=[["TRIP NO","LOAD_NO","REGN_NO","NET_PRIM_FRET_AMT","PRIM_FRET_AMT","CONSIGNEE","SEC_LOAD_NO","SEC_REG_NO","SEC_FRET_AMT"],
    [direct.trip,direct.load,direct.vehicle,"73","100","T111","00006","YY 0002","45"]];
  const rows=dataRows(grid,0,mapping(source,grid[0]),source);
  const prepared=runCns(p,{op:"commit",source,version:p.version,headers:grid[0],rows},admin,t).state;
  const [stockyard,onward]=active(prepared);
  expect(stockyard).toMatchObject({code:"1070",vehicle:direct.vehicle,load:direct.load,amount:7300});
  expect(onward).toMatchObject({code:"1069",amount:4500,vehicle:"YY 0002",concern:"Primary",load:"00006",trip:direct.trip,secondLoad:"00006"});
  const legacy={...onward,vehicle:direct.vehicle,load:direct.load};
  const out=sheets(7,[stockyard,legacy],prepared);
  expect(out[0].rows.map(row=>row[out[0].header.indexOf("Freight Source")])).toEqual(["NET_PRIM_FRET_AMT","SEC_FRET_AMT"]);
  const book=await workbook(out,t);
  expect(book.worksheets[0].getCell("N2").value).toBe(direct.load);
  expect(book.worksheets[0].getCell("N3").value).toBe("00006");
  expect(book.worksheets[0].getCell("O3").value).toBe(direct.trip);
  expect(book.worksheets[0].getCell("P2").value).toBe(direct.vehicle);
  expect(book.worksheets[0].getCell("P3").value).toBe("YY 0002");
  expect(sheets(5,[legacy],prepared)[0].rows[0][15]).toBe("YY 0002");
  expect(sheets(16,[stockyard],prepared)[0].rows[0][2]).toBe(direct.vehicle);
  const withoutLoad=submit(p,source,[{...rows[0].fields,secondLoad:""}]).state;
  expect(canRecordCns(active(withoutLoad)[1])).toBe(false);
  expect(sheets(5,[active(withoutLoad)[1]],withoutLoad)[0].rows[0][13]).toBe("");
  const missing=submit(p,source,[{...rows[0].fields,secondVehicle:""}]).state;
  const unassigned=active(missing)[1];
  expect(canRecordCns(unassigned)).toBe(false);
  expect(sheets(5,[unassigned],missing)[0].rows[0][15]).toBe("");
  const now=t+48*hour;
  const entry={...erp,code:"1069",invoice:"2026-06-02",consignor:"MARUTI SUZUKI INDIA LIMITED (KB BF)"};
  onward.vehicle=direct.vehicle; // Stored prior to the carrier correction.
  const manual=submit(prepared,"BULK",[entry],now,"manual").state;
  const mismatched=submit(manual,"IMP-06",[entry],now).state;
  expect(active(mismatched)[1].differences).toEqual([{field:"Carrier Number Mismatch",system:"YY 0002",erp:"XX01"}]);
  const matched=submit(mismatched,"IMP-06",[{...entry,vehicle:"YY0002"}],now).state;
  expect(active(matched)[1]).toMatchObject({erp:"Matched",cns:erp.cns});
  const revised=submit(matched,source,[{...rows[0].fields,secondVehicle:"ZZ03"}],now).state;
  expect(active(revised)[1]).toMatchObject({vehicle:"ZZ03",erp:"Mismatch Found",cns:erp.cns,eligible:onward.eligible});
});

it("rejects retired bulk approvals even for administrators",()=>{
  const now=t+48*hour;
  const initialState=submit(initial(),"IMP-01",[direct,{...direct,trip:"002",vin:"v2"}]).state;
  const erpRows=[
    {...erp,consignee:"Sample Limited",address:"Example Region"},
    {...erp,trip:"002",code:"1068",cns:"000004",consignee:"Sample Limited",address:"Example Region"}
  ];
  const mismatched=submit(initialState,"IMP-06",erpRows,now).state;
  const keys=active(mismatched).map(j=>businessKey(j.trip,j.code));
  const bulk={op:"bulkReview",bulkReview:{keys},version:mismatched.version,reason:"Bulk verified matching consignee data"};
  expect(()=>runCns(mismatched,bulk,admin,now)).toThrow(/supported import/);
  expect(active(mismatched).every(j=>j.erp==="Mismatch Found")).toBe(true);
});

it("bulk approves only the selected field and exact selected trip pairs",()=>{
  const now=t+48*hour;
  const prepared=submit(initial(),"IMP-01",[direct,{...direct,trip:"002",vin:"v2"},{...direct,trip:"003",vin:"v3"}]).state;
  const erpRows=[{...erp,consignee:"Sample Limited",address:"Example Region"},
    {...erp,trip:"002",cns:"000004",consignee:"Sample Limited",address:"Example Region"},
    {...erp,trip:"003",cns:"000005",consignee:"Sample Limited",address:"Example Region"}];
  const state=submit(prepared,"IMP-06",erpRows,now).state;
  const field="Consignee Name Mismatch";
  const items=active(state).slice(0,2).map(j=>({trip:j.trip,code:j.code,cns:j.cns,...j.differences!.find(d=>d.field===field)!}));
  const cmd={op:"approveMismatchField",version:state.version,reason:"Verified equivalent customer names",fieldApproval:{field,items}};
  const original=structuredClone(state);
  expect(()=>runCns(state,cmd,{...admin,role:"Operations",update:true},now)).toThrow(/Access denied/);
  expect(()=>runCns(state,{...cmd,version:state.version-1},admin,now)).toThrow(/Data changed/);
  expect(()=>runCns(state,{...cmd,fieldApproval:{field:"Carrier Number Mismatch",items}},admin,now)).toThrow(/Only consignee/);
  expect(()=>runCns(state,{...cmd,fieldApproval:{field,items:[items[0],items[0]]}},admin,now)).toThrow(/Duplicate/);
  expect(()=>runCns(state,{...cmd,fieldApproval:{field,items:[items[0],{...items[1],erp:"Changed"}]}},admin,now)).toThrow(/changed/);
  expect(()=>runCns(state,{...cmd,reason:""},admin,now)).toThrow(/explain/);
  expect(state).toEqual(original);
  const result=runCns(state,cmd,admin,now);
  expect(result.log).toMatchObject({updated:2,matched:0,unmatched:2});
  expect(result.state.rows).toEqual(state.rows);
  for(const item of items){
    const j=result.state.jobs[businessKey(item.trip,item.code)];
    expect(j.erpError).toBe("Consignee Address Mismatch");
    expect(j.reviews).toEqual([{field,system:item.system,erp:item.erp,decision:"Approve",branch:"CBBN",cns:item.cns,code:item.code,actor:admin.actor,at:new Date(now).toISOString(),reason:cmd.reason}]);
  }
  expect(result.state.jobs[businessKey("003","1068")]).toEqual(state.jobs[businessKey("003","1068")]);
  const address="Consignee Address Mismatch";
  const addressItems=items.map(i=>{const j=result.state.jobs[businessKey(i.trip,i.code)];return {...i,...j.differences!.find(d=>d.field===address)!};});
  const approved=runCns(result.state,{...cmd,version:result.state.version,fieldApproval:{field:address,items:addressItems}},admin,now);
  expect(approved.log).toMatchObject({updated:2,matched:2,unmatched:0});
  const changed=submit(approved.state,"IMP-06",[{...erpRows[0],consignee:"New name"}],now).state;
  expect(changed.jobs[businessKey(erp.trip,erp.code)].erpError).toBe(field);
});

it("reviews each exact consignee pair, keeps rejections visible, and reopens changed ERP evidence",()=>{
  const now=t+48*hour;
  const fields={...erp,consignee:"Sample Limited",address:"Example Region"};
  const state=submit(base(),"IMP-06",[fields],now).state;
  const review={trip:erp.trip,code:erp.code,actions:[
    {field:"Consignee Name Mismatch",action:"Approve" as const},
    {field:"Consignee Address Mismatch",action:"Reject" as const}
  ]};
  const cmd={op:"review",review,version:state.version,reason:"Checked customer address"};
  expect(()=>runCns(state,cmd,{...admin,role:"Operations",update:true},now)).toThrow(/Access denied/);
  const reviewed=runCns(state,cmd,admin,now).state;
  expect(first(reviewed)).toMatchObject({erp:"Mismatch Found",erpError:"Consignee Address Mismatch"});
  expect(first(reviewed).reviews?.[1].decision).toBe("Reject");
  expect(()=>runCns(reviewed,cmd,admin,now)).toThrow(/Data changed/);
  const approved=runCns(reviewed,{...cmd,version:reviewed.version,review:{...review,actions:[{...review.actions[1],action:"Approve"}]}},admin,now).state;
  expect(first(approved)).toMatchObject({erp:"Matched",consignee:"Sample",address:"Example",differences:[]});
  const verified=runCns(approved,{op:"verify",version:approved.version},admin,now).state;
  expect(first(verified).erp).toBe("Matched");
  const changed=submit(verified,"IMP-06",[{...fields,address:"New location"}],now).state;
  expect(first(changed)).toMatchObject({erp:"Mismatch Found",erpError:"Consignee Address Mismatch"});
  expect(first(changed).reviews).toHaveLength(1);
});
it("requires real corrections for carrier differences and preserves source evidence on replay",()=>{
  const now=t+48*hour;
  const state=submit(base(),"IMP-06",[{...erp,vehicle:"XX02",address:"Example Region"}],now).state;
  const review={trip:erp.trip,code:erp.code,actions:[{field:"Carrier Number Mismatch",action:"Approve" as const}]};
  const cmd={op:"review",review,version:state.version,reason:"Checked the vehicle"};
  expect(()=>runCns(state,cmd,admin,now)).toThrow(/Only consignee/);
  const result=runCns(state,{...cmd,review:{...review,actions:[{field:"Consignee Address Mismatch",action:"Approve"}]}},admin,now).state;
  expect(first(result).erpError).toBe("Carrier Number Mismatch");
  const updated=runCns(result,{...cmd,version:result.version,review:{...review,actions:[{field:"Carrier Number Mismatch",action:"Update",value:"XX02"}]}},admin,now).state;
  expect(first(updated)).toMatchObject({erp:"Matched",vehicle:"XX02",cns:erp.cns});
  expect(updated.rows).toEqual(state.rows);
  const replay=submit(updated,"IMP-01",[{...direct,tripFreight:"2000"}],now).state;
  expect(first(replay)).toMatchObject({erp:"Matched",vehicle:"XX02"});
  const changed=submit(replay,"IMP-01",[{...direct,vehicle:"XX03"}],now).state;
  expect(first(changed)).toMatchObject({erp:"Mismatch Found",vehicle:"XX03"});
});


// An ERP-only operator must be able to preview, commit and re-run verification,
// without acquiring dispatch import, manual editing or Admin approval rights.
it("enforces the independent ERP switch through actual imports and reconciliation",()=>{
  const st=base(),now=t+48*hour;
  const operator={actor:"erp-only",role:"Operations",create:false,update:false,features:{editCns:false,reconcileErp:true,exportReports:false}};
  const cmd={...command("IMP-06",[erp],st.version),op:"preview"};
  const preview=runCns(st,cmd,operator,now);
  expect(preview.log).toMatchObject({filled:1,held:0,inserted:1,matched:1});
  const result=runCns(st,{...cmd,op:"commit"},operator,now);
  expect(result.changes).toEqual(preview.changes);
  expect(first(result.state).erp).toBe("Matched");
  expect(runCns(result.state,{op:"verify",version:result.state.version},operator,now).log.matched).toBe(1);
  const denied={...operator,create:true,update:true,features:{...operator.features,reconcileErp:false}};
  for(const op of ["preview","commit"])expect(()=>runCns(st,{...cmd,op},denied,now)).toThrow("Access denied.");
  expect(()=>runCns(result.state,{op:"verify",version:result.state.version},denied,now)).toThrow("Access denied.");
  expect(()=>runCns(st,command("IMP-01",[direct],st.version),operator,now)).toThrow("Access denied.");
  expect(()=>runCns(st,{op:"review",version:st.version},operator,now)).toThrow("Access denied.");
});
