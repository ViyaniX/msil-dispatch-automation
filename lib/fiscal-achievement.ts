import {fiscal,fyMonths,official,type Snapshot} from "./monthly.ts";

// The selected end date identifies the FY. Include March for a closed FY.
export function fiscalAchievement(entries:Snapshot[],to:string,today:string){
  const months=fyMonths(fiscal(to.slice(0,7))).map(month=>({
    start:month+"-01",
    end:new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).toISOString().slice(0,10),
  })).filter(({end})=>end<=to&&end<today);
  if(!months.length)return {attainment:null,reason:"No completed months"};
  const end=months[months.length-1].end;
  // Prefer an approved cumulative period. Never add overlapping snapshots to it.
  const cumulative=official(entries,months[0].start,end,end);
  let actual=0,target=0;
  if(cumulative){
    ({actual,target}=cumulative);
  }else{
    for(const period of months){
      const data=official(entries,period.start,period.end,period.end);
      if(!data)return {attainment:null,reason:"Missing approved SOB for "+period.start.slice(0,7)};
      actual+=data.actual;
      target+=data.target;
    }
  }
  return target?{attainment:actual*100/target,reason:""}:{attainment:null,reason:"Zero target"};
}
