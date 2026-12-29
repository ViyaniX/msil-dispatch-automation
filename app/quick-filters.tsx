import {CalendarDays, MapPin} from "lucide-react";
import {monthRange} from "../lib/cns-model";
import {fiscal} from "../lib/monthly";
import "./quick-filters.css";

type Range = {from:string; to:string};
type PeriodProps = Range & {
  today:string;
  calendarMonth?:boolean;
  change:(range:Range)=>void;
};

export function PeriodShortcuts({today,from,to,calendarMonth,change}:PeriodProps){
  // Work on the supplied IST calendar day, independently of the browser time zone.
  const start = new Date(today+"T00:00:00Z");
  start.setUTCDate(start.getUTCDate()-6);
  const month = monthRange(today.slice(0,7));
  const periods = [
    {name:"Today", from:today, to:today},
    {name:"Last 7 days", from:start.toISOString().slice(0,10), to:today},
    {name:calendarMonth?"This month":"Month to date", from:month.from, to:calendarMonth?month.to:today},
    {name:"FY to date", from:fiscal(today.slice(0,7))+"-04-01", to:today},
  ];
  return <div className="quick-options periods" role="group" aria-label="Reporting period">
    <CalendarDays size={16} aria-hidden="true"/>
    {periods.map(p=><button type="button" key={p.name} aria-pressed={from===p.from&&to===p.to}
      onClick={()=>change({from:p.from,to:p.to})}>{p.name}</button>)}
  </div>;
}

export function OriginShortcuts({value,change}:{value:string;change:(origin:string)=>void}){
  return <div className="quick-options origins" role="group" aria-label="Origin">
    <MapPin size={16} aria-hidden="true"/>
    {["","BID","TVPB"].map(origin=><button key={origin} type="button" aria-pressed={value===origin}
      onClick={()=>change(origin)}>{origin||"All origins"}</button>)}
  </div>;
}

export function DateFields({from,to,max,change}:Range & {max?:string;change:(range:Range)=>void}){
  return <div className="date-fields">
    <label>From<input type="date" aria-label="From" max={max} value={from}
      onChange={e=>change({from:e.target.value,to})}/></label>
    <label>To<input type="date" aria-label="To" max={max} value={to}
      onChange={e=>change({from,to:e.target.value})}/></label>
  </div>;
}
