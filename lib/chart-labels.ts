// Rendering-only helpers. Never round or coerce the underlying reporting data.
export type LabelMode="value"|"percent"|"variance"|"stack-total"|"center";
export type LabelBox={left:number;right:number;top:number;bottom:number};
const exact=new Intl.NumberFormat("en-IN",{maximumFractionDigits:3});
const compact=new Intl.NumberFormat("en-IN",{notation:"compact",maximumFractionDigits:1});
export function chartLabel(value:number,mode:LabelMode){
  const signed=mode==="variance"&&value>0?"+":"";
  return signed+(Math.abs(value)>=10000&&mode!=="percent"?compact.format(value):exact.format(value))+(mode==="percent"?"%":"");
}
export function labelFits(box:LabelBox,bounds:LabelBox,placed:LabelBox[],gap=3){
  return box.left>=bounds.left&&box.right<=bounds.right&&box.top>=bounds.top&&box.bottom<=bounds.bottom&&
    !placed.some(p=>box.left<p.right+gap&&box.right>p.left-gap&&box.top<p.bottom+gap&&box.bottom>p.top-gap);
}
export function positiveStack(values:(number|null)[]){
  return values.reduce<number>((sum,v)=>sum+(typeof v==="number"&&Number.isFinite(v)&&v>0?v:0),0);
}
