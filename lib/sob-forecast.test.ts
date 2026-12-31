import {describe,it,expect} from "vitest";
import {forecast2027,defaultForecast} from "./sob-forecast";
import {parseHistoricalSob} from "./sob";
import type {Snapshot} from "./monthly";
describe("calendar 2027 planning",()=>{
  const rows=parseHistoricalSob([["MONTH","ORIGIN","REQUIRED","ACHIEVEMENTS","ATTAINMENT"],["2026-04","BID","57","115","203%"],["2026-04","TVPB","100","85","85%"],["2026-05","BID","100","20","20%"]],"history.csv").map((r,i)=>({...r,id:String(i),approved:true,actor:"test",at:"",version:1,kind:"sob" as const})) as Snapshot[];
  it("uses complete closed months only and allocates exactly 9000",()=>{
    const result=forecast2027(rows,"2026-06-01",defaultForecast);
    expect(result.history).toEqual([{month:"2026-04",target:157,actual:200}]);
    expect(result.rows.reduce((n,r)=>n+r.plan,0)).toBe(9000);
    expect(result.rows[3]).toMatchObject({estimatedSobTarget:157,expected:200,conservative:180,stretch:220});
  });
  it("distinguishes missing evidence from zero and respects quarterly assumptions",()=>{
    const absent=forecast2027(rows,"2026-04-30",defaultForecast);
    expect(absent.history).toEqual([]);expect(absent.rows.every(r=>r.expected===null)).toBe(true);
    const model=forecast2027(rows,"2026-06-01",{annualPlan:101,growthPercent:10,quarterPercent:[100,50,100,100]});
    expect(model.rows[3].expected).toBe(110);
    expect(model.rows.reduce((n,r)=>n+r.plan,0)).toBe(101);
  });
});
