import {dateValid,displayCell,fields,id,mapping,norm,normalized,type Evidence,type Fields,type Job,type State} from "./cns-model.ts";

export const secondaryReasons={
  mapping:"Primary TPT Mapping Pending",absent:"Source Record Not Found",load:"Secondary Load Matching Failed",
  trip:"Trip Matching Failed",freight:"Freight Pending",consignee:"Consignee Details Missing",
  carrier:"Carrier Details Missing",date:"Source Date Missing",conflict:"Conflicting Source Records",
  transporter:"Primary TPT Missing",vin:"VIN Matching Failed",quantity:"CBU Quantity Mismatch",
  destination:"Destination Matching Failed",vehicle:"Carrier Matching Failed",invoice:"Invoice Date Mismatch"
};
const reason=secondaryReasons;
export const secondaryPending=new Set<string>([reason.mapping,reason.freight,reason.date,"Invoice date","Primary transporter mapping","Customer code","Freight pending"]);
const amountPattern=/^\d{1,10}\.\d{2}$/;
export const paise=(s:string)=>amountPattern.test(s)?Number(s.replace(".","")):null;

// Recover omitted projections from original headers without mutating the evidence or
// overriding a nonempty operator-mapped field. Cache column indexes per layout.
export function secondaryEvidence(items:Evidence[]){
  const layouts=new Map<string,Record<string,number>>();
  return items.map(e=>{
    if(!e.raw||e.error||(e.source!=="IMP-05"&&e.source!=="IMP-02"))return e;
    const key=JSON.stringify([e.source,e.raw.headers]);
    let map=layouts.get(key);
    if(!map){map=mapping(e.source,e.raw.headers);layouts.set(key,map);}
    const input:Fields={};
    for(const [k,i] of Object.entries(map)){
      // Reviewed Secondary monthly rows deliberately omit an unconfirmed raw dispatch date.
      if(e.source==="IMP-02"&&e.meta&&k==="dispatch")continue;
      if(!e.fields[k]&&i>=0&&e.raw.values[i])input[k]=e.raw.values[i];
    }
    const recovered=normalized(e.source,input);
    const projected={...e.fields};
    // The retained SEC_FRET_AMT cell is authoritative, including when it is blank.
    if(e.source==="IMP-05"){
      const amount=normalized("IMP-05",{secondaryGrossFreight:e.raw.values[map.secondaryGrossFreight]||""}).secondaryGrossFreight;
      if(paise(amount)===null)delete projected.secondaryGrossFreight;
      else projected.secondaryGrossFreight=amount;
    }
    for(const [k,v] of Object.entries(recovered)){
      if((k==="secondDate"||k==="pod"||k==="invoice")&&!dateValid(v))continue;
      if(k==="secondaryGrossFreight"&&paise(v)===null)continue;
      projected[k]=v;
    }
    return {...e,fields:projected};
  });
}
function append(map:Map<string,Evidence[]>,key:string,e:Evidence){
  if(!key)return;
  if(!map.has(key))map.set(key,[]);
  map.get(key)!.push(e);
}
export function secondaryIndex(items:Evidence[]){
  const trips=new Map<string,Evidence[]>(),loads=new Map<string,Evidence[]>(),vins=new Map<string,Evidence[]>();
  for(const e of items){
    if(e.source!=="IMP-05"||e.error)continue;
    append(trips,id(e.fields.trip),e);
    append(loads,id(e.fields.secondLoad),e);
    append(vins,id(e.fields.vin),e);
  }
  return {trips,loads,vins};
}
// Freight is a trip-level amount, independent of customer mapping or the
// movement validation result. Never join it through a load or multiply by VINs.
export function tripFreightAmount(index:ReturnType<typeof secondaryIndex>,trip:string,load:string){
  const candidates=index.trips.get(trip)??[];
  const exact=candidates.filter(e=>load&&e.fields.secondLoad===load);
  const values=new Set((exact.length?exact:candidates).map(e=>paise(e.fields.secondaryGrossFreight)).filter(v=>v!==null));
  return {amount:values.size===1?[...values][0]:null,conflict:values.size>1};
}
export function matchSecondary(index:ReturnType<typeof secondaryIndex>,trip:string,base:Fields[],load:string,vehicle:string,invoice:string,vins:Set<string>){
  const candidates=index.trips.get(trip)??[];
  const fail=(problem:string,related=candidates)=>({matched:false,problem,related,rows:[] as Fields[]});
  if(!candidates.length){
    const related=[...new Set([...vins].flatMap(v=>index.vins.get(v)??[]).concat(index.loads.get(load)??[]))];
    return fail(related.length?reason.trip:reason.absent,related);
  }
  const exactLoad=candidates.filter(e=>load&&e.fields.secondLoad===load);
  // LOAD_NO on TVPFret is the primary load. It never identifies a secondary dispatch.
  const selected=exactLoad.length?exactLoad:candidates;
  if(load&&!exactLoad.length&&candidates.some(e=>e.fields.secondLoad))return fail(reason.load);
  if(!load&&new Set(selected.map(e=>e.fields.secondLoad).filter(Boolean)).size>1)return fail(reason.conflict);
  const rows=selected.map(e=>e.fields);
  if(vehicle&&rows.some(r=>r.secondVehicle&&norm(r.secondVehicle)!==norm(vehicle)))return fail(reason.vehicle,selected);
  const tagged=rows.filter(r=>r.vin);
  if(tagged.length&&(tagged.length!==rows.length||tagged.some(r=>!vins.has(id(r.vin)))||new Set(tagged.map(r=>id(r.vin))).size!==vins.size))
    return fail(reason.vin,selected);
  if(rows.some(r=>r.qty&&Number(r.qty)!==vins.size&&!(r.vin&&Number(r.qty)===1)))return fail(reason.quantity,selected);
  if(rows.some(r=>base.some(b=>(r.forCode&&b.forCode&&id(r.forCode)!==id(b.forCode))||
    (r.city&&b.city&&norm(r.city)!==norm(b.city)))))return fail(reason.destination,selected);
  if(["secondLoad","secondVehicle","trans","trtr","cons","dealer","city","secondDate","pod"].some(k=>
    new Set(rows.map(r=>r[k]).filter(Boolean).map(v=>["trans","secondVehicle","city","dealer"].includes(k)?norm(v):v)).size>1))
    return fail(reason.conflict,selected);
  return {matched:true,problem:invoice&&rows.some(r=>r.invoice&&r.invoice!==invoice)?reason.invoice:"",related:selected,rows};
}

export function transporterList(s:State){
  const table=new Map<string,{name:string;count:number}>();
  function add(name:string,count:number){
    const key=norm(name);
    if(!key)return;
    const item=table.get(key)??{name,count:0};
    item.count+=count;
    table.set(key,item);
  }
  for(const e of secondaryEvidence(Object.values(s.rows)))if(e.source==="IMP-05"&&!e.error&&e.fields.trans)add(e.fields.trans,0);
  for(const c of s.settings.customers)add(c.name,0);
  for(const j of Object.values(s.jobs))if(j.active&&j.origin==="TVPB"&&j.primary)add(j.primary,1);
  return [...table.values()].map(item=>({...item,mappings:s.settings.customers.filter(c=>norm(c.name)===norm(item.name))}))
    .sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
}
const diagnosticFields:Record<string,[string,string]>={
  [reason.mapping]:["trans","ERP Customer Code"],[reason.transporter]:["trans","Primary TPT"],
  [reason.absent]:["trip","Source record"],[reason.trip]:["trip","Trip No"],[reason.load]:["secondLoad","Secondary Load No"],
  [reason.carrier]:["secondVehicle","Carrier No"],[reason.vehicle]:["secondVehicle","Carrier No"],
  [reason.freight]:["secondaryGrossFreight","Freight amount"],[reason.date]:["secondDate","Dispatch date"],
  [reason.consignee]:["dealer","Dealer or city"],[reason.destination]:["city","Destination"],
  [reason.invoice]:["invoice","Invoice date"],[reason.vin]:["vin","VIN"],[reason.quantity]:["qty","CBU quantity"]
};
export function diagnosticRows(s:State,jobs:Job[]){
  const index=secondaryIndex(secondaryEvidence(Object.values(s.rows)));
  return jobs.filter(j=>j.active&&j.origin==="TVPB"&&j.issues.length).flatMap(j=>{
    const direct=index.trips.get(j.trip)??[];
    const exact=direct.filter(e=>e.fields.secondLoad===j.load);
    const records=exact.length?exact:direct.length?direct:index.loads.get(j.load)??[];
    return j.issues.flatMap(issue=>{
      const [field,target]=diagnosticFields[issue]??["","Source review"];
      return (records.length?records:[undefined]).map(e=>{
        const f=e?.fields;
        const available=field?displayCell(field,f?.[field]||""):f&&Object.entries(f).map(([k,v])=>fields["IMP-05"][k]+" = "+displayCell(k,v)).join(", ");
        const candidate=e&&(!j.secondaryInfo?.matched||f?.trip!==j.trip)?"Candidate · ":"";
        return [j.trip,j.load,f?.trip||"",f?.secondLoad||"",e?candidate+"TVPFret Secondary · "+e.file+" · "+e.line:"TVPFret Secondary",
          fields["IMP-05"][field]||"Movement fields",available||"",target,issue];
      });
    });
  });
}

