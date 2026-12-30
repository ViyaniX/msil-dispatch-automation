import {CalendarDays, ChevronDown, MapPin} from "lucide-react";
import {useState} from "react";
import {displayDate,monthRange} from "../lib/cns-model";
import {fiscal} from "../lib/monthly";
import "./quick-filters.css";

type Range = {from:string; to:string};
type PeriodProps = Range & {
  today:string;
  calendarMonth?:boolean;
  change:(range:Range)=>void;
};

export function PeriodShortcuts({today,from,to,calendarMonth,change}:PeriodProps){
  const [lastChoice,choose]=useState("");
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
  // On 1 April, today, month-to-date and FY-to-date can all be the same day.
  const matching=periods.filter(p=>p.from===from&&p.to===to);
  const current=matching.find(p=>p.name===lastChoice)??matching.at(-1);
  return <div className="quick-options periods" role="group" aria-label="Reporting period">
    <CalendarDays size={16} aria-hidden="true"/>
    {periods.map(p=><button type="button" key={p.name} aria-pressed={current===p}
      onClick={()=>{choose(p.name);change({from:p.from,to:p.to});}}>{p.name}</button>)}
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
  const [open,toggle]=useState(false);
  const summary=from&&to?
    (from===to?displayDate(from):displayDate(from)+" – "+displayDate(to)):
    from?"From "+displayDate(from):to?"Until "+displayDate(to):"All dates";
  return <div className="date-fields">
    <button type="button" className="range-toggle" onClick={()=>toggle(!open)} aria-expanded={open}>
      <CalendarDays size={16}/>{summary}<ChevronDown size={15}/>
    </button>
    <label>From<input type="date" aria-label="From" max={max} value={from}
      onChange={e=>change({from:e.target.value,to})}/></label>
    <label>To<input type="date" aria-label="To" max={max} value={to}
      onChange={e=>change({from,to:e.target.value})}/></label>
  </div>;
}
