import {describe,it,expect} from "vitest";
import type {Snapshot} from "./monthly";
import {buildSobView,sobPeriods,ratio,performance,type SobQuery,type SobDispatch} from "./sob-view";
const snapshot=(month:string,cluster:string,group:string,target:number,actual:number,asOf=month+"-25",version=1,scope:"origin"|"group"="group"):Snapshot=>({kind:"sob",id:cluster+group+month+version,cluster,group,from:month+"-01",to:month+"-30",asOf,target,actual,file:"synthetic.csv",actor:"test",at:"",version,approved:true,scope,...(scope==="group"?{sobPercent:2}: {})});
const query:SobQuery={month:"2026-06",asOf:"2026-06-30",period:"quarter",origin:"",group:""};
describe("SOB dashboard filters",()=>{
  it("uses India FY quarter and cutoff, never includes future months",()=>{
    expect(sobPeriods(query).selected).toEqual(["2026-04","2026-05","2026-06"]);
    expect(sobPeriods({...query,asOf:"2026-05-15"}).selected).toEqual(["2026-04","2026-05"]);
    expect(sobPeriods({...query,month:"2027-02",period:"fy",asOf:"2027-02-12"}).selected).toHaveLength(11);
  });
  it("selects latest cumulative snapshot and avoids adding origin total to group report",()=>{
    const reports=[snapshot("2026-04","BID","GUJ",10,12,"2026-04-10"),snapshot("2026-04","BID","GUJ",15,20,"2026-04-20",2),snapshot("2026-04","BID","ALL",15,20,"2026-04-30",1,"origin"),snapshot("2026-05","TVPB","ALL",25,30,"2026-05-31",1,"origin")];
    const v=buildSobView(reports,[],query);
    expect(v.totals).toMatchObject({target:40,actual:50,reports:2});
    expect(v.coverage).toEqual({covered:2,expected:6});
    expect(v.monthly[2].reports).toBe(0);
    expect(buildSobView(reports,[],{...query,group:"GUJ"}).totals).toMatchObject({target:15,actual:20});
    expect(buildSobView(reports,[],{...query,origin:"TVPB"}).totals.actual).toBe(30);
    expect(buildSobView(reports,[],{...query,month:"2026-04",period:"month",asOf:"2026-04-15"}).totals.actual).toBe(12);
  });
  it("keeps prior quarterly percentages as revision context and filters archived rows to the selected period",()=>{
    const older={...snapshot("2026-06","BID","GUJ",10,12),sobPercent:2.0};
    const first={...snapshot("2026-07","BID","GUJ",14,15,"2026-07-05"),sobPercent:2.5};
    const revised={...snapshot("2026-07","BID","GUJ",18,20,"2026-07-20",2),sobPercent:3.0};
    const results=buildSobView([older,first,revised],[],{...query,month:"2026-07",period:"month",asOf:"2026-07-31"});
    expect(results.history).toHaveLength(2);
    expect(results.revisions.map(r=>[r.previous,r.snapshot.sobPercent])).toEqual([[2.5,3],[2,2.5]]);
    expect(results.totals.actual).toBe(20);
  });
  it("separates provisional imported records from confirmed CBUs and excludes undated, future or missing VIN rows",()=>{
    const row:SobDispatch={cluster:"BID",group:"GUJ",dispatch:"2026-06-15",confirmed:false,status:"Provisional",missing:false};
    const result=buildSobView([],[row,{...row,confirmed:true,status:"Dispatched"},{...row,missing:true},{...row,dispatch:""},{...row,dispatch:"2026-07-01"}],query);
    expect(result.totals).toMatchObject({confirmed:1,provisional:1,reports:0});
    expect(ratio(0,10)).toBeUndefined();expect(performance(0,10)).toBe("no-target");
  });
});


it("preserves official filter results and archive history without dispatch enrichment",()=>{
  const entries=[snapshot("2026-04","BID","GUJ",10,12),snapshot("2026-05","TVPB","KERL",20,30),
    snapshot("2026-04","BID","GUJ",15,20,"2026-04-28",2)];
  const dispatch:SobDispatch[]=[
    {cluster:"BID",group:"GUJ",dispatch:"2026-04-15",status:"Dispatched",confirmed:true,missing:false},
    {cluster:"TVPB",group:"KERL",dispatch:"2026-05-15",status:"Provisional",confirmed:false,missing:false}
  ];
  const official=(v:ReturnType<typeof buildSobView>)=>JSON.parse(JSON.stringify(v,(key,value)=>
    key==="confirmed"||key==="provisional"?undefined:value));
  for(const period of ["month","quarter","fy"] as const)for(const origin of ["","BID","TVPB"])for(const group of ["","GUJ","KERL"]){
    const filters={...query,period,origin,group};
    expect(official(buildSobView(entries,[],filters))).toEqual(official(buildSobView(entries,dispatch,filters)));
  }
});
