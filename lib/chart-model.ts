import {ratio} from "./sob-view.ts";
import type {SobChartMode} from "./sob-chart.ts";
type Month={target:number;actual:number;reports:number};
export function sobChartSeries(months:Month[],mode:SobChartMode){
  if(mode==="volume")return {
    target:months.map(m=>m.reports?m.target:null),actual:months.map(m=>m.reports?m.actual:null),
    value:[] as (number|null)[],reference:[] as (number|null)[]
  };
  return {target:[] as (number|null)[],actual:[] as (number|null)[],
    value:months.map(m=>!m.reports?null:mode==="attainment"?ratio(m.target,m.actual)??null:m.actual-m.target),
    reference:mode==="attainment"?months.map(()=>100):[] as (number|null)[]};
}
export function countSeries<T extends {primary:{length:number};secondary:{length:number}}>(buckets:T[]){
  return {primary:buckets.map(b=>b.primary.length),secondary:buckets.map(b=>b.secondary.length),
    total:buckets.map(b=>b.primary.length+b.secondary.length)};
}
export function movementSeries<T extends {created:{length:number};pending:{length:number}}>(rows:T[]){
  return {created:rows.map(r=>r.created.length),pending:rows.map(r=>r.pending.length)};
}
