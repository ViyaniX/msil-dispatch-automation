import {CalendarDays} from "lucide-react";
import {displayDate,enteredDate} from "../lib/cns-model";

type Props={
  label:string;value:string;onChange:(value:string)=>void;
  disabled?:boolean;name?:string;max:string;
};

// The browser localizes native date inputs. Keep the visible date consistent across devices.
export function CnsDate({label,value,onChange,disabled,name,max}:Props){
  const iso=enteredDate(value);
  return <span className="cn-date-field">
    <input type="text" name={name} aria-label={label} required autoComplete="off" disabled={disabled}
      placeholder="DD-MMM-YYYY" maxLength={11} value={value} aria-invalid={!!value&&(!iso||iso>max)}
      onChange={e=>onChange(e.target.value)} onBlur={()=>{if(iso&&displayDate(iso)!==value)onChange(displayDate(iso));}}/>
    <span className="cn-calendar">
      <CalendarDays size={16} aria-hidden="true"/>
      <input type="date" aria-label={"Choose "+label} title="Choose date" max={max} disabled={disabled}
        value={iso} onChange={e=>onChange(displayDate(e.target.value))}
        onClick={e=>e.currentTarget.showPicker?.()}/>
    </span>
  </span>;
}
