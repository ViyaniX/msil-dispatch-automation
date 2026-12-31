import {businessKey,challanMovement,dateValid,id,mapping,norm,normalized,primaryErpName,stockyardConsignees,type State,type Evidence,type Fields,type Job} from "./cns-model.ts";
import type {DispatchRecord} from "./types.ts";
import {matchSecondary,paise,tripFreightAmount,secondaryEvidence,secondaryIndex,secondaryPending,secondaryReasons as reason} from "./cns-secondary.ts";

export function groupBy<T>(items:T[],key:(row:T)=>string){
  const result=new Map<string,T[]>();
  for(const item of items){
    const k=key(item);
    if(!result.has(k))result.set(k,[]);
    result.get(k)!.push(item);
  }
  return result;
}
const unique=(a:string[])=>[...new Set(a.filter(Boolean))];

// Read suggestions from evidence, including jobs prepared before defaults were introduced.
// Never put a suggestion into the saved creation fields.
export function cnsDateDefaults(state:State){
  const dates=new Map<string,Set<string>>();
  for(const {source,fields:f,error} of Object.values(state.rows)){
    if(error||!["IMP-03","IMP-04","IMP-05"].includes(source))continue;
    const date=source==="IMP-05"?f.secondDate:f.invoice;
    if(!date||!dateValid(date))continue;
    const key=businessKey(f.trip,source);
    if(!dates.has(key))dates.set(key,new Set());
    dates.get(key)!.add(date);
  }
  return (j:Job)=>{
    if(j.origin==="TVPB"&&j.secondaryInfo)return j.secondaryInfo.sourceDate;
    if(j.origin==="BID"&&(j.code==="1068"||j.code==="1070"))return dateValid(j.invoice)?j.invoice:"";
    const source=j.origin==="TVPB"?"IMP-05":j.code==="1069"?(j.tvp==="TVPN"?"IMP-04":"IMP-03"):"";
    const options=dates.get(businessKey(j.trip,source));
    return options?.size===1?[...options][0]:"";
  };
}

// Primary stockyard and second-leg freight is informational, not an eligibility gate.
export const optionalFreight=(j:Pick<Job,"origin"|"code">)=>j.origin==="BID"&&["1070","1069"].includes(j.code);
export const freightEligibilityIssue=(issue:string)=>/^(Freight pending|Conflict · (tripFreight|primaryFreight|primaryGrossFreight|secondFreight|secondaryGrossFreight))$/i.test(issue);
export const eligibilityIssues=(j:Job)=>j.issues.filter(issue=>!optionalFreight(j)||!freightEligibilityIssue(issue));
export const isCnsEligible=(j:Job)=>j.active&&eligibilityIssues(j).length===0&&
  (optionalFreight(j)||j.amount!==null&&!!j.eligible);
// Recording an existing ERP consignment is independent of eligibility.
export function canRecordCns(j:Job){
  if(!j.active||j.cns||j.created)return false;
  if(isCnsEligible(j))return true;
  // Stockyard addresses and freight gate preparation, not recording a CNS already issued in ERP.
  if(j.origin==="BID"&&j.code==="1070"&&["TVPB","TVPN"].includes(j.tvp)&&j.issues.length)
    return j.issues.every(issue=>["TVP address","Freight pending","Invoice date"].includes(issue));
  // A missing invoice date prevents eligibility, but need not block manual dating.
  if(j.origin==="BID"&&["1068","1070","1069"].includes(j.code)&&j.issues.length===1&&j.issues[0]==="Invoice date")return true;
  return j.origin==="TVPB"&&j.concern==="Secondary"&&!!j.primary&&
    j.issues.every(issue=>secondaryPending.has(issue));
}
// The monthly export identifies a direct BID delivery by group and Dealer Name.
// A dealer name also appears on stockyard trips, so it cannot override the route.
const directGroups=["GUJ","KT","PUNE"];
export function pendingDirectTrips(s:State){
  const trips=new Set(Object.values(s.jobs).filter(j=>j.active&&j.origin==="BID"&&!j.code&&!j.cns&&!j.eligible&&
    j.dealer&&directGroups.includes(j.group)&&j.issues.includes("Destination requires review")&&
    !j.issues.some(issue=>issue.startsWith("Conflict"))&&!s.jobs[businessKey(j.trip,"1068")]).map(j=>j.trip));
  if(trips.size)for(const e of Object.values(s.rows)){
    if(e.source==="IMP-01"&&e.fields.destination&&norm(e.fields.destination)!=="DIRECTDEALER")trips.delete(e.fields.trip);
  }
  return trips;
}
export function status(j:Job){
  if(j.cns&&j.created)return "CNS Created";
  if(j.origin==="TVPB"&&j.secondaryInfo&&j.issues.length){
    return j.issues.find(issue=>!secondaryPending.has(issue))||j.issues.find(issue=>issue!==reason.mapping)||reason.mapping;
  }
  const blockers=eligibilityIssues(j);
  if(blockers.some(s=>/Conflict|Mismatch|Duplicate|review/i.test(s)))return "Validation Pending";
  if(j.issues.includes("Primary transporter mapping"))return "Customer Mapping Pending";
  if(j.issues.includes("Second leg details"))return "Awaiting Second Leg";
  if(j.amount===null&&j.code&&!optionalFreight(j))return "Freight Pending";
  return blockers.length?"Validation Pending":"Ready for CNS Creation";
}
// Previously imported Primary reports projected only the net amount for 1070.
// Re-read the two leg amounts from retained cells without changing source evidence.
function primaryAmounts(items:Evidence[]){
  const layouts=new Map<string,Record<string,number>>();
  return items.map(e=>{
    if(!e.raw||e.error||(e.source!=="IMP-03"&&e.source!=="IMP-04"))return e;
    const layout=JSON.stringify(e.raw.headers);
    let columns=layouts.get(layout);
    if(!columns){
      columns=mapping(e.source,e.raw.headers);
      layouts.set(layout,columns);
    }
    const fields={...e.fields};
    const amounts=normalized(e.source,{
      primaryFreight:e.raw.values[columns.primaryFreight],
      primaryGrossFreight:e.raw.values[columns.primaryGrossFreight],
      secondFreight:e.raw.values[columns.secondFreight]
    });
    for(const key of ["primaryFreight","primaryGrossFreight","secondFreight"]){
      if(paise(amounts[key])===null)delete fields[key];
      else fields[key]=amounts[key];
    }
    return {...e,fields};
  });
}
// Repair existing dispatch dates only. Do not rebuild requirements or touch
// CNS details, freight, reconciliation, invoice dates, or original imports.
export function repairSecondaryDates(s:State,history:DispatchRecord[]){
  const evidence=secondaryEvidence(Object.values(s.rows).filter(e=>!e.error&&!e.meta?.hold&&!e.meta?.removed));
  const monthly=groupBy(evidence.filter(e=>e.source==="IMP-02"),e=>e.fields.trip);
  const index=secondaryIndex(evidence);
  const past=groupBy(history.filter(r=>r.cluster==="TVPB"),r=>id(String(r["Trip No"]??"")));
  let total=0,updated=0,ignored=0;
  for(const j of Object.values(s.jobs)){
    if(!j.active||j.origin!=="TVPB"||j.concern!=="Secondary"||j.kind!=="Dealer")continue;
    total++;
    const records=monthly.get(j.trip)??[];
    const protectedDate=records.some(e=>e.fields.dispatch||e.meta?.recordedDispatch||e.meta?.confirmed);
    if(!records.length||protectedDate||(past.get(j.trip)??[]).some(r=>r.Dispatch_Date)){ignored++;continue;}
    const base=records.map(e=>e.fields),vins=new Set(base.map(r=>r.vin).filter(Boolean));
    if(!vins.size||vins.size!==base.length){ignored++;continue;}
    const match=matchSecondary(index,j.trip,base,j.load,j.vehicle,j.invoice,vins);
    const dates=unique(match.rows.map(r=>r.secondDate));
    if(!match.matched||match.problem||dates.length!==1||!dateValid(dates[0])){ignored++;continue;}
    if(j.dispatch!==dates[0]||j.secondaryInfo?.matched&&j.secondaryInfo.sourceDate!==dates[0]){
      j.dispatch=dates[0];
      if(j.secondaryInfo?.matched)j.secondaryInfo.sourceDate=dates[0];
      updated++;
    }
  }
  return {total,updated,ignored};
}

export function prepare(s:State,at:string,history:DispatchRecord[]=[],directOnly?:Set<string>,secondaryOnly=false,
  include?:(trip:string,origin:Job["origin"])=>boolean){
  const cfg=s.settings;
  const isTli=(v:string)=>cfg.tli.some(x=>norm(x)===norm(v));
  const evidence=primaryAmounts(secondaryEvidence(Object.values(s.rows).filter(e=>!e.meta?.hold&&!e.meta?.removed)));
  const secondary=secondaryIndex(evidence);
  const byTrip=groupBy(evidence,r=>r.fields.trip);
  const monthly=evidence.filter(r=>["IMP-01","IMP-02"].includes(r.source));
  const vins=groupBy(monthly.filter(r=>r.fields.vin),r=>r.fields.vin);
  const past=groupBy(history,r=>businessKey(String(r["Trip No"]??""),r.cluster));
  const oldJobs=groupBy(Object.values(s.jobs),j=>j.trip);
  for(const [scope,records] of groupBy(monthly,r=>businessKey(r.fields.trip,r.source))){
    const [trip,source]=JSON.parse(scope) as [string,string];
    const primary=source==="IMP-01",origin=primary?"BID":"TVPB",concern=primary?"Primary":"Secondary";
    if(include&&!include(trip,origin))continue;
    if(directOnly&&(!primary||!directOnly.has(trip)))continue;
    if(secondaryOnly&&primary)continue;
    const base=records.map(r=>r.fields);
    const prior=(oldJobs.get(trip)??[]).filter(j=>j.origin===origin);
    const linked=past.get(businessKey(trip,origin))??[];
    const general:string[]=[];
    function one(rows:Fields[],key:string,issues=general){
      let set=unique(rows.map(r=>r[key]));
      if(!primary&&["trans","secondVehicle","city","dealer"].includes(key)&&set.length>1&&new Set(set.map(norm)).size===1)
        set=[set.sort()[0]];
      if(set.length>1)issues.push("Conflict · "+key);
      return set.length===1?set[0]:"";
    }
    const group=one(base,"group"),destination=one(base,"destination");
    const explicit=norm(destination)==="DIRECTDEALER"?"DEALER":destination;
    const yard=["TVPB","TVPN"].includes(group)?group:"";
    const namedDealer=primary&&directGroups.includes(group)&&base.some(r=>r.dealer);
    const dest=yard||explicit||(!primary||namedDealer||cfg.dealerGroups.includes(group)?"DEALER":"");
    if(directOnly&&(dest!=="DEALER"||general.length))continue;
    if(yard&&explicit&&explicit!==yard)general.push("Conflict · stockyard destination");
    if(!["TVPB","TVPN","DEALER"].includes(dest)||(!primary&&dest!=="DEALER"))general.push("Destination requires review");
    const tvp=primary?(["TVPB","TVPN"].includes(dest)?dest:""):"TVPB";
    const invoice=one(base,"invoice");
    let load=one(base,"load"),vehicle=one(base,"vehicle");
    const vinSet=new Set(unique(base.map(r=>r.vin)));
    const secondaryAmount=primary?undefined:tripFreightAmount(secondary,trip,load);
    if(secondaryAmount?.conflict)general.push(reason.conflict);
    const linkedSecondary=primary?undefined:matchSecondary(secondary,trip,base,load,vehicle,invoice,vinSet);
    if(linkedSecondary?.problem)general.push(linkedSecondary.problem);
    if(linkedSecondary?.matched){
      load=one(linkedSecondary.rows,"secondLoad")||load;
      vehicle=one(linkedSecondary.rows,"secondVehicle")||vehicle;
    }
    if(!invoice)general.push("Invoice date");
    if(!load)general.push(primary?"Load number":reason.load);
    if(!vehicle)general.push(primary?"Carrier":reason.carrier);
    if(!vinSet.size||base.some(r=>!r.vin))general.push("VIN coverage for CBU count");
    if([...vinSet].some(v=>vins.get(v)!.length>1))general.push("Duplicate VIN across trips or origins · review");
    const historical=linked.filter(r=>vinSet.has(id(String(r.VIN_Number??""))));
    const dates=unique(historical.map(r=>String(r.Dispatch_Date??"")));
    const manual=one(base,"dispatch")||one(records.map(e=>({dispatch:e.meta?.recordedDispatch||""})),"dispatch");
    if(dates.length>1||manual&&dates.length&&dates[0]!==manual)general.push("Conflict · dispatch date");
    const sourceDate=linkedSecondary?.matched&&!linkedSecondary.problem?one(linkedSecondary.rows,"secondDate"):"";
    const verifiedSourceDate=dateValid(sourceDate)?sourceDate:"";
    const reviewed=records.some(e=>e.meta);
    const dispatch=reviewed?manual||dates[0]||(primary?invoice:verifiedSourceDate):dates[0]||manual||(primary?invoice:verifiedSourceDate);
    if(linkedSecondary?.matched&&!verifiedSourceDate)general.push(reason.date);
    const sourceId=primary?tvp==="TVPN"?"IMP-04":"IMP-03":"IMP-05";
    const freightRows=(byTrip.get(trip)??[]).filter(r=>r.source===sourceId).map(r=>r.fields);
    const match=linkedSecondary?linkedSecondary.rows:tvp?freightRows:[];
    if(primary&&!tvp&&(byTrip.get(trip)??[]).some(r=>["IMP-03","IMP-04"].includes(r.source)))general.push("Conflict · dealer trip has TVP freight");
    if(primary&&tvp&&(byTrip.get(trip)??[]).some(r=>r.source===(sourceId==="IMP-03"?"IMP-04":"IMP-03")))
      general.push("Mismatch · TVP freight origin");
    for(const r of match){
      const l=primary?r.load:r.secondLoad,v=primary?r.vehicle:r.secondVehicle;
      if(l&&load&&l!==load)general.push("Mismatch · load");
      if(v&&vehicle&&norm(v)!==norm(vehicle))general.push("Mismatch · vehicle");
      if(primary&&r.invoice&&invoice&&r.invoice!==invoice)general.push("Mismatch · invoice date");
      if(primary&&r.forCode&&base.some(b=>b.forCode&&b.forCode!==r.forCode))general.push("Mismatch · destination code");
      if(primary&&r.trtr&&!isTli(r.trtr))general.push("Mismatch · primary transporter");
      if(!primary&&/^T\d{3}$/.test(id(r.cons))&&!isTli(r.cons))general.push("Mismatch · secondary transporter");
      if(r.qty&&!r.vin&&Number(r.qty)!==vinSet.size)general.push("Mismatch · reported quantity and VIN coverage");
      if(r.vin&&!vinSet.has(r.vin))general.push("Mismatch · VIN");
    }
    const tpt=primary?"TLI":one(match,"trans");
    const mappings=cfg.customers.filter(c=>norm(c.name)===norm(tpt));
    const mapped=mappings.length===1?mappings[0]:undefined;
    if(!primary){
      if(isTli(tpt))general.push("TLI to TLI · business review");
      else if(!tpt&&linkedSecondary?.matched)general.push(reason.transporter);
      else if(tpt&&!mapped)general.push(reason.mapping);
      if(mappings.length>1)general.push(reason.conflict);
    }
    const primaryCode=primary?(tvp?"1070":dest==="DEALER"?"1068":""):(isTli(tpt)?"":mapped?.code||"");
    const onwardIssues:string[]=[];
    // In the MSIL Primary report CONSIGNEE contains the onward TPT code.
    // TRANS_NAME describes the primary transporter, never the handoff.
    const handoff=one(match,"handoff",onwardIssues);
    const explicitTpt=one([...base,...match],"onward",onwardIssues);
    const verifiedCode=/^T\d{3}$/.test(id(handoff))?id(handoff):"";
    if(verifiedCode&&explicitTpt&&isTli(verifiedCode)!==isTli(explicitTpt))onwardIssues.push("Conflict · onward transporter");
    const onward=primary&&tvp?(verifiedCode||explicitTpt):"";
    const secondLoad=one(match,"secondLoad",onwardIssues),secondVehicle=one(match,"secondVehicle",onwardIssues);
    const codes=[primaryCode];
    // An explicitly identified TLI handoff is also a 1069 requirement. The
    // same second-leg evidence and conflict checks apply; never infer a handoff.
    if(primary&&tvp&&onward)codes.push("1069");
    // A TVPB CNS may have been entered while the transporter code was pending.
    // Promote only the same movement, retaining its manual details and audit link.
    const provisional=!primary&&prior.find(j=>j.active&&(j.cns||j.eligible||j.remarks));
    if(provisional){
      const target=s.jobs[businessKey(trip,primaryCode)];
      if(provisional.primary&&norm(provisional.primary)!==norm(tpt)||provisional.load&&provisional.load!==load||
        provisional.vehicle&&norm(provisional.vehicle)!==norm(vehicle)||provisional.invoice&&provisional.invoice!==invoice||
        general.some(issue=>!secondaryPending.has(issue))||
        (primaryCode!==provisional.code&&target&&(target.origin!==origin||target.active||target.cns||target.eligible))){
        provisional.issues=unique([reason.conflict,...general]);
        if(secondaryAmount){provisional.amount=secondaryAmount.amount;provisional.freightSource="secondaryGrossFreight";}
        if(provisional.secondaryInfo)provisional.secondaryInfo.matched=false;
        provisional.status=status(provisional);
        continue;
      }
      if(primaryCode!==provisional.code){
        s.jobs[businessKey(trip,primaryCode)]={...provisional,code:primaryCode,fromUnmapped:!provisional.code||provisional.fromUnmapped};
        Object.assign(provisional,{active:false,cns:"",created:"",eligible:"",deadline:"",time:"",updated:"",by:"",remarks:"",erp:"",erpError:"",differences:[],bill:""});
        provisional.status=status(provisional);
      }
    }
    for(const prev of prior){
      if(!codes.includes(prev.code)){
        prev.active=!!(prev.eligible||prev.cns);
        if(prev.active){
          prev.issues=["Classification changed · review existing requirement"];
          prev.status=status(prev);
          general.push("Conflict · previous customer requires review");
        }
      }
    }
    for(const code of codes){
      const key=businessKey(trip,code),previous=s.jobs[key];
      const extra=code==="1069",yardJob=code==="1070";
      const issues=[...general];
      if(previous&&previous.origin!==origin){
        if(secondaryOnly)throw new TypeError("Trip and customer already belong to a Primary requirement.");
        previous.issues=["Conflict · trip and customer reused across origins"];previous.status=status(previous);continue;
      }
      const amountKey=extra?"secondFreight":yardJob?(match.some(r=>paise(r.primaryFreight)!==null)?"primaryFreight":"primaryGrossFreight"):primary?"tripFreight":"secondaryGrossFreight";
      const freight=primary?one((code==="1068"?base:match).filter(r=>paise(r[amountKey])!==null),amountKey,issues):"";
      const amount=secondaryAmount?secondaryAmount.amount:freight?Math.round(Number(freight)*100):null;
      if(amount===null&&(primary||linkedSecondary?.matched&&!secondaryAmount?.conflict))issues.push(primary?"Freight pending":reason.freight);
      if(extra){
        issues.push(...onwardIssues);
        if(!secondLoad||!secondVehicle)issues.push("Second leg details");
        else if(!match.some(r=>r.secondLoad===secondLoad&&r.secondVehicle===secondVehicle))
          issues.push("Conflict · second-leg load and carrier are on different rows");
        if(match.some(r=>r.vin)&&match.some(r=>!r.vin&&r.secondLoad))issues.push("Conflict · partial second leg VIN coverage");
      }
      // Dealer Name on the monthly movement takes precedence over the abbreviated
      // CONS_NAME on freight. A separately supplied final dealer can identify a handoff.
      const partyIssues=yardJob?[]:issues;
      const cons=primary?"":one(match,"cons",issues),consName=primary?"":one(match,"dealer",issues);
      const transporterParty=!!cons&&(isTli(cons)||/^T\d{3}$/.test(id(cons)))||!!consName&&isTli(consName);
      const dealerCode=primary?"":one(base,"dealerId",issues)||(!transporterParty?cons:"");
      const dealer=extra?one(match,"dealer",issues)||one(base,"dealer",issues):
        one(base,"dealer",partyIssues)||(!transporterParty?consName:"");
      const city=extra?one(match,"city",issues)||one(base,"city",issues):
        one(base,"city",partyIssues)||(!primary?one(match,"city",issues):"");
      if(!primary&&city&&match.some(r=>r.city&&norm(r.city)!==norm(city)))issues.push("Mismatch · dealer city");
      const yardCode=yardJob&&(tvp==="TVPB"||tvp==="TVPN")?tvp:undefined;
      const consignee=yardCode?stockyardConsignees[yardCode].name:dealer;
      const address=yardCode?cfg.addresses[yardCode]:city;
      if(!consignee)issues.push(primary?"Dealer name":reason.consignee);
      if(!address)issues.push(primary?yardJob?"TVP address":"Dealer city":reason.consignee);
      if(!code&&primary)issues.push("Customer code");
      // Historical CNS numbers are evidence for manual review, never creation input.
      const consignor=one(base,"consignor",issues);
      if(optionalFreight({origin,code})){
        for(let i=issues.length-1;i>=0;i--)if(freightEligibilityIssue(issues[i]))issues.splice(i,1);
      }
      const eligible=previous?.eligible||(!issues.length?at:"");
      // IMP-05 supplies the customer name independently of the ERP code master.
      const customer=primary?primaryErpName(code):tpt;
      const pendingLeg=yardJob&&!onward?"Awaiting Second Leg":"";
      const j:Job={workflow:2,fromUnmapped:previous?.fromUnmapped,erpIssued:previous?.erpIssued,trip,code,concern,origin,kind:extra?(isTli(onward)?"TLI second leg":"Other TPT second leg"):yardJob?"Stockyard":dest==="DEALER"?"Dealer":"Review",
        ...(linkedSecondary?{secondaryInfo:{matched:linkedSecondary.matched,sourceDate,podDate:one(match,"pod"),
          dealerCode,carrierCode:cons,carrierName:consName,
          erpCustomer:mapped?.customer||"",sourceLines:linkedSecondary.related.map(e=>e.line),
          previousCodes:unique([...(previous?.secondaryInfo?.previousCodes??[]),...(provisional&&provisional.code!==code?[provisional.code]:[])])}}:{}),
        tvp,customer,consignor,consignee,address,...challanMovement({code,load,vehicle,secondLoad,secondVehicle}),
        quantity:extra&&match.some(r=>r.vin)?unique(match.map(r=>r.vin)).filter(v=>vinSet.has(v)).length:vinSet.size,
        dealer,city,group,primary:tpt,secondary:primary?onward:"TLI",invoice,dispatch,amount,freightSource:amountKey,
        pod:match.some(r=>r.pod)?"POD Completed":"POD Pending",eligible,deadline:previous?.deadline||"",
        cns:previous?.cns||"",created:previous?.created||"",time:previous?.time||"",updated:previous?.updated||"",
        by:previous?.by||"",remarks:previous?.remarks||(code==="1068"?prior.find(j=>!j.code)?.remarks:"")||"",bill:previous?.bill||"",issues:unique(issues),status:"",
        differences:previous?.differences||[],erp:previous?.erp||"Manual Update Pending",erpError:previous?.erpError||"",active:true,secondLoad,secondVehicle,
        leg:yardJob?onwardIssues.join(", ")||pendingLeg||(onward?(isTli(onward)?"TLI":"Other TPT"):""):"",provisional:reviewed?!!dispatch&&!records.every(e=>e.meta?.confirmed||!e.meta&&!!e.fields.dispatch):primary&&!manual&&!dates.length};
      if(previous?.reviews)j.reviews=previous.reviews;
      // Keep a verified local correction only while its underlying source is unchanged.
      if(previous?.corrections){
        for(const key of ["consignee","address","invoice","vehicle","secondVehicle"] as const){
          const edit=previous.corrections[key];
          if(edit&&j[key]===edit.original){
            (j.corrections??={})[key]=edit;
            j[key]=edit.value;
          }
        }
      }
      j.status=status(j);
      s.jobs[key]=j;
    }
  }
}
export function evidenceKey(source:Evidence["source"],f:Fields){
  return JSON.stringify([source,f.trip,...(source==="IMP-06"?[f.code,f.cns||"",f.branch||""]:source==="IMP-01"||source==="IMP-02"?[f.vin||""]:[f.vin||"",f.secondLoad||""])]);
}
// POD belongs to the onward movement. Keep it separate from dispatch and CNS creation.
export function primaryPodDates(state:State){
  const byTrip=groupBy(Object.values(state.rows).filter(e=>
    !e.error&&(e.source==="IMP-03"||e.source==="IMP-04")&&dateValid(e.fields.pod)
  ),e=>businessKey(e.fields.trip,e.source));
  return (j:Job)=>{
    if(j.origin!=="BID"||j.code!=="1069"||!j.trip||!["TVPB","TVPN"].includes(j.tvp))return "";
    const key=businessKey(j.trip,j.tvp==="TVPN"?"IMP-04":"IMP-03");
    const dates=unique((byTrip.get(key)??[]).filter(({fields:f})=>
      (!j.secondLoad||!f.secondLoad||j.secondLoad===f.secondLoad)&&
      (!j.secondVehicle||!f.secondVehicle||norm(j.secondVehicle)===norm(f.secondVehicle))
    ).map(e=>e.fields.pod));
    return dates.length===1?dates[0]:"";
  };
}



