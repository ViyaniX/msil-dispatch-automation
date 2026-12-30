import assert from "node:assert/strict";
import {initial} from "../lib/cns-model.ts";
import {prepare} from "../lib/cns-engine.ts";
import {runCns} from "../lib/cns-command.ts";
import {register} from "../lib/monthly.ts";

const at="2026-12-30T04:00:00Z",now=Date.parse(at);
const rights={role:"Admin",actor:"synthetic",create:true,update:true};
const vin="MA3TEST0000000001";
const base={trip:"TEST-01",vin,load:"LOAD-1",vehicle:"TEST VEHICLE",invoice:"2026-12-01",group:"KERL",dealer:"Dealer A",city:"City A",destination:"DEALER"};
const meta={id:"monthly",batch:"batch",period:"2026-12",confirmed:false,manual:false,version:1,createdBy:"synthetic",updatedBy:"synthetic",updatedAt:at};
const s=initial();
s.rows.monthly={source:"IMP-02",file:"monthly.xlsx",at,line:2,fields:base,meta,raw:{headers:["Dispatch Date"],values:["01-Dec-2026"]}};
s.rows.freight={source:"IMP-05",file:"freight.xlsx",at,line:2,fields:{trip:base.trip,secondLoad:base.load,secondVehicle:base.vehicle,secondDate:"2026-12-06",trans:"Partner",city:"City A",secondaryGrossFreight:"100.00",qty:"1"}};
s.settings.customers=[{name:"Partner",code:"1100",customer:"Partner"}];
const job=state=>Object.values(state.jobs).find(x=>x.active);
prepare(s,at);
assert.equal(job(s).dispatch,"2026-12-06");
assert.equal(register(s)[0].dispatch,"2026-12-06");
assert.equal(register(s)[0].confirmed,false);
assert.equal(job(s).invoice,"2026-12-01");
job(s).dispatch="2026-12-01";
Object.assign(job(s),{cns:"TEST-CNS",created:"2026-12-08",erp:"Matched"});
const before=structuredClone(s);
const cmd={op:"repairSecondaryDates",version:s.version};
const repaired=runCns(s,cmd,rights,now);
assert.equal(repaired.log.updated,1);
assert.equal(repaired.changes.length,1);
assert.deepEqual(job(repaired.state),{...job(before),dispatch:"2026-12-06"});
assert.deepEqual(repaired.state.rows,before.rows);
assert.deepEqual(runCns(repaired.state,{...cmd,version:repaired.state.version},rights,now).changes,[]);
assert.throws(()=>runCns(s,cmd,{...rights,role:"Operations",update:false},now),/Access denied/);
for(const protect of [
  x=>{x.rows.monthly.fields.dispatch="2026-12-03";x.rows.monthly.meta.confirmed=true;},
  x=>{x.rows.monthly.meta.recordedDispatch="2026-12-03";},
  x=>{x.rows.freight.fields.secondLoad="OTHER-LOAD";},
  x=>{x.rows.freight.fields.secondDate="2026-12-99";},
  x=>{x.rows.conflict={...x.rows.freight,fields:{...x.rows.freight.fields,secondDate:"2026-12-07"}};},
]){
  const x=structuredClone(s);protect(x);
  assert.equal(runCns(x,cmd,rights,now).changes.length,0);
}
assert.equal(runCns(s,cmd,rights,now,[{cluster:"TVPB","Trip No":base.trip,VIN_Number:vin,Dispatch_Date:"2026-12-03"}]).changes.length,0);
const manual=structuredClone(s);manual.rows.monthly.fields.dispatch="2026-12-03";manual.rows.monthly.meta.confirmed=true;prepare(manual,at);
assert.equal(job(manual).dispatch,"2026-12-03");
const primary=initial();primary.rows.monthly={...s.rows.monthly,source:"IMP-01",fields:{...base,group:"GUJ",tripFreight:"100.00"}};
prepare(primary,at);
assert.equal(job(primary).dispatch,base.invoice);
console.log("PASS: reviewed Secondary monthly dates use matched SEC_LOAD_DATE in CNS and register; repair is date-only, idempotent, permission-checked, protects manual/historical dates and rejects conflicting or invalid evidence; Primary remains unchanged.");
