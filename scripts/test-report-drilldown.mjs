// Synthetic regression checks; no database, credentials or mail delivery.
import assert from "node:assert/strict";
import {initial} from "../lib/cns-model.ts";
import {dashboardReport,pick,reportEvidence,exportSheets,sharedCnsSheets} from "../lib/cns-reports.ts";
import {dashboardCounts} from "../lib/cns-dashboard-metrics.ts";

const state=initial();
const job={active:true,origin:"BID",code:"1069",trip:"0001",concern:"Primary",tvp:"TVPB",
  cns:"CNS01",created:"2026-12-26",invoice:"2026-12-26",dispatch:"2026-12-26",consignee:"Synthetic dealer",
  address:"Synthetic city",consignor:"Synthetic consignor",secondary:"T222",secondLoad:"L01",secondVehicle:"AB01",
  quantity:1,erp:"Matched",eligible:"2026-12-26",issues:[],amount:10000,freightSource:"secondFreight",remarks:"private",
  status:"CNS Created",bill:"",pod:"",by:"",leg:"",erpError:"",time:"",updated:"",primary:"TLI",kind:"Second leg",
  load:"L01",vehicle:"AB01",dealer:"Synthetic dealer",city:"Synthetic city",group:"TVPB",provisional:false};
const pending={...job,trip:"0002",cns:"",created:"",erp:"Manual Update Pending"};
const missingDate={...job,trip:"0003",cns:"CNS03",created:"",erp:"Verification Pending"};
const jobs=[job,pending,missingDate];
for(const [label,expected] of [
  ["Pending CNS",7],["1069 · Pending CNS",7],["Total Primary · CNS Created",9],
  ["CNS Created · 26-Dec-2026 – 26-Dec-2026",9],["ERP Matched",12],
  ["ERP Mismatch",13],["Non Eligible CNS",20],["Eligible CNS",21],
  ["Other ERP statuses",22],["Primary · 1069 · Total CNS Requirements",5],["Total Secondary · Total CNS Requirements",6]
])assert.equal(dashboardReport(label),expected,label);
assert.deepEqual(pick(7,jobs,state.settings),dashboardCounts(jobs).pending);
assert.deepEqual(pick(9,jobs,state.settings),[job]);
const prep=exportSheets(7,pick(7,jobs,state.settings),state);
assert.equal(prep[0].name,"Pending CNS Preparation");
assert.equal(prep[0].rows.length,1);
assert.ok(prep[0].rows[0].includes("0002"));
assert.ok(prep[1].rows[0].includes("CNS03"));

const evidence=(source,fields,headers,values)=>({source,fields,raw:{headers,values},file:"synthetic",at:"",line:2});
const erp=evidence("IMP-06",{trip:"0001",code:"1069",cns:"CNS01",branch:"CBBN"},["TCS No"],["000090"]);
const tvp=evidence("IMP-03",{trip:"0001",secondLoad:"L01",secondVehicle:"AB01"},["SEC_TPT_CODE","SEC_TPTR_NAME"],["T222","Synthetic transporter"]);
const wrong=evidence("IMP-04",tvp.fields,tvp.raw.headers,["T999","Wrong yard"]);
const wrongCns=evidence("IMP-06",{...erp.fields,cns:"OLD"},["TCS_NO"],["OLD"]);
const wrongBranch=evidence("IMP-06",{...erp.fields,branch:"OTHER"},["TCS_NO"],["OTHER"]);
state.rows={erp,tvp,wrong,wrongCns,wrongBranch};
const read=reportEvidence(Object.values(state.rows),state.settings.branch);
assert.deepEqual(read(job),{tcsNo:"000090",tcsStatus:"Verified",secStatus:"Verified",secTptCode:"T222",secTptName:"Synthetic transporter"});
const shared=sharedCnsSheets(jobs,read);
for(const sheet of shared.filter(s=>["Consolidated Data","1069"].includes(s.name))){
  assert.equal(sheet.rows.length,1);
  for(const [header,value] of [["Consignee Name",job.consignee],["Consignee Address",job.address]])
    assert.equal(sheet.rows[0][sheet.header.indexOf(header)],value);
  if(sheet.name==="1069")assert.deepEqual(sheet.rows[0].slice(-3),["T222","Synthetic transporter","Verified"]);
  else assert.ok(!sheet.header.some(h=>h.startsWith("SEC_TPT")));
  assert.equal(sheet.rows[0].length,sheet.header.length);
}
assert.ok(shared.every(s=>!s.header.some(h=>/freight|remarks/i.test(h))));
const full=exportSheets(5,[job],state)[0];
assert.equal(full.rows[0][full.header.indexOf("SEC_TPT_CODE")],"T222");
assert.equal(full.rows[0][full.header.indexOf("SEC_TPTR_NAME")],"Synthetic transporter");
const conflict=evidence("IMP-03",tvp.fields,tvp.raw.headers,["T333","Different transporter"]);
assert.equal(reportEvidence([erp,tvp,conflict],"CBBN")(job).secTptCode,"");
assert.equal(reportEvidence([erp,{...erp,raw:{headers:["TCS_NO"],values:["DIFFERENT"]}}],"CBBN")(job).tcsNo,"");
assert.equal(reportEvidence([],"CBBN")(job).tcsNo,"");
assert.equal(reportEvidence([erp],"CBBN")({...job,erp:"Mismatch Found"}).tcsNo,"");
assert.equal(dashboardReport("1069 CNS"),5);
assert.equal(reportEvidence([tvp,conflict],"CBBN")(job).secStatus,"Conflict");
assert.equal(reportEvidence([wrong],"CBBN")({...job,tvp:"TVPN"}).secTptCode,"T999");
assert.equal(reportEvidence([tvp],"CBBN")({...job,secondVehicle:""}).secTptCode,"T222");
const unrelated={...tvp,fields:{...tvp.fields,secondVehicle:"Other"}};
assert.equal(reportEvidence([unrelated],"CBBN")(job).secStatus,"Missing");
assert.equal(reportEvidence([unrelated,tvp],"CBBN")({...job,secondVehicle:""}).secStatus,"Conflict");
const old=evidence("IMP-06",erp.fields,["TRIP_SHEET_NO"],["not-tcs"]);
assert.equal(reportEvidence([old],"CBBN")(job).tcsStatus,"Missing");
assert.equal(reportEvidence([erp,{...erp,fields:{...erp.fields,tcsNo:"different"}}],"CBBN")(job).tcsStatus,"Conflict");
assert.equal(reportEvidence([evidence("IMP-03",tvp.fields,["TRANS_NAME","TRTR"],["primary","001"])],"CBBN")(job).secStatus,"Missing");
for(const id of [2,3,4,5,6,7,9,12,13,15,18,20,21,22]){
  const items=pick(id,jobs,state.settings);
  const sheets=exportSheets(id,items,state);
  for(const sheet of sheets)for(const row of sheet.rows)assert.equal(row.length,sheet.header.length);
  assert.equal(id===7?sheets.reduce((n,s)=>n+s.rows.length,0):sheets[id===15||id===6?1:0].rows.length,items.length);
}
console.log("Report drill-down, pending-date review, billing allowlist, 1069 mapping and conflict checks passed.");
const wrongTrip=evidence("IMP-06",{...erp.fields,trip:"0002"},["TCS_NO"],["OTHER"]);
assert.equal(reportEvidence([wrongTrip],"CBBN")(job).tcsNo,"");
assert.equal(reportEvidence([wrongTrip,erp],"CBBN")(job).tcsNo,"000090");
const [query,matchedEvidence]=exportSheets(12,[job],state,true);
assert.equal(matchedEvidence.rows.length,1);
assert.ok(!query.header.some(h=>/TCS/i.test(h)));
for(const sheet of shared.slice(1)){
  assert.deepEqual(sheet.header.slice(3,6),["Consignor Name","Consignee Name","Consignee Address"]);
  assert.ok(sheet.header.includes("TCS No"));
  assert.ok(sheet.rows.every(r=>r[sheet.header.indexOf("TCS No")]==="000090"));
}

