import {ratio} from "./sob-view.ts";

export type SobChartMode="volume"|"attainment"|"variance";
type Month={target:number;actual:number;reports:number};
export function sobChartValues(month:Month,mode:SobChartMode):number[]{
  if(!month.reports)return [];
  if(mode==="attainment"){const value=ratio(month.target,month.actual);return value===undefined?[]:[value];}
  return mode==="variance"?[month.actual-month.target]:[month.target,month.actual];
}
export function sobChartAxis(months:Month[],mode:SobChartMode){
  const values=months.flatMap(month=>sobChartValues(month,mode)).filter(Number.isFinite);
  if(mode==="attainment")values.push(100);
  const high=Math.max(0,...values),low=Math.min(0,...values);
  const rough=(high-low||1)/4,power=10**Math.floor(Math.log10(rough));
  const step=([1,2,2.5,5,10].find(v=>v*power>=rough)||10)*power;
  const min=Math.floor(low/step)*step,max=Math.ceil(high/step)*step||step;
  const ticks=Array.from({length:Math.round((max-min)/step)+1},(_,i)=>Number((min+i*step).toPrecision(12)));
  return {min,max,ticks};
}
export const chartPosition=(value:number,axis:{min:number;max:number})=>Math.max(0,Math.min(100,(value-axis.min)/(axis.max-axis.min)*100));
