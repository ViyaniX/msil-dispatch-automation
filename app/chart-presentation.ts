import type {ChartConfiguration,ChartOptions,ChartType,Plugin,ScriptableContext} from "chart.js";
import type {ChartPalette} from "./chart-canvas";
import {chartLabel,labelFits,positiveStack,type LabelBox,type LabelMode} from "../lib/chart-labels";

type Data=(number|null)[];
type Point={x:number;y:number;base?:number;width?:number;height?:number;horizontal?:boolean;skip?:boolean;innerRadius?:number};
const family="Inter, system-ui, sans-serif";

// Paint only text that fits. Values remain available in the native table / tooltips.
function valueLabels<T extends ChartType>(theme:ChartPalette,mode:LabelMode):Plugin<T>{
  return {id:"operationalValueLabels",afterDatasetsDraw(chart){
    const ctx=chart.ctx,area=chart.chartArea;
    if(!area||!chart.width||!chart.height)return;
    const metas=chart.getSortedVisibleDatasetMetas();
    ctx.save();
    try{
      ctx.fillStyle=theme.ink;
      ctx.textAlign="center";ctx.textBaseline="middle";
      ctx.font="600 10px "+family;
      if(mode==="center"){
        const meta=metas[0],point=meta?.data[0] as unknown as Point|undefined;
        if(!point||!point.innerRadius)return;
        const total=positiveStack(chart.data.datasets[meta.index].data as Data);
        const label=chartLabel(total,"value");
        const size=Math.max(11,Math.min(22,point.innerRadius*0.45));
        ctx.font="700 "+size+"px "+family;
        ctx.fillText(label,point.x,point.y-5);
        ctx.font="500 10px "+family;ctx.fillStyle=theme.muted;
        ctx.fillText("Total CNS",point.x,point.y+size/2+5);
        return;
      }
      const placed:LabelBox[]=[];
      const bounds={left:area.left,right:chart.width-4,top:2,bottom:area.bottom};
      const draw=(value:number,point:Point)=>{
        if(!Number.isFinite(value)||point.skip||!Number.isFinite(point.x)||!Number.isFinite(point.y))return;
        // Zero is real, but annotating every zero overwhelms busy activity charts.
        if(value===0&&mode==="stack-total")return;
        const label=chartLabel(value,mode);
        const width=ctx.measureText(label).width+5;
        const horizontal=point.horizontal===true;
        const x=horizontal?point.x+(value<0?-1:1)*(width/2+5):point.x;
        const y=horizontal?point.y:point.y+(value<0?9:-9);
        const box={left:x-width/2,right:x+width/2,top:y-7,bottom:y+7};
        if(!labelFits(box,bounds,placed))return;
        placed.push(box);
        ctx.fillStyle=theme.panel;ctx.fillRect(box.left,box.top,width,14);
        ctx.fillStyle=theme.ink;ctx.fillText(label,x,y);
      };
      if(mode==="stack-total"){
        const count=chart.data.labels?.length??0;
        for(let i=0;i<count;i++){
          const values=metas.map(m=>(chart.data.datasets[m.index].data as Data)[i]);
          const total=positiveStack(values);
          const candidates=metas.filter((m,j)=>typeof values[j]==="number"&&Number(values[j])>0).map(m=>m.data[i] as unknown as Point);
          if(!candidates.length)continue;
          const end=candidates.reduce((best,p)=>p.horizontal?(p.x>best.x?p:best):(p.y<best.y?p:best));
          draw(total,end);
        }
      }else{
        // Achievement is the primary decision metric; place its labels before target labels.
        for(const meta of [...metas].reverse()){
          const dataset=chart.data.datasets[meta.index];
          if(dataset.label==="100% target")continue;
          const values=dataset.data as Data;
          meta.data.forEach((element,i)=>{const value=values[i];if(typeof value==="number")draw(value,element as unknown as Point);});
        }
      }
    }finally{ctx.restore();}
  }};
}
function barGradient<T extends ChartType>(color:string){
  // Each dataset shares a gradient. Recompute only on resize / theme rebuild.
  let key="",paint:CanvasGradient|undefined;
  return (context:ScriptableContext<T>)=>{
    const {chart}=context,area=chart.chartArea;
    if(!area||area.bottom<=area.top||area.right<=area.left)return color;
    const horizontal=chart.options.indexAxis==="y";
    const next=[area.left,area.top,area.right,area.bottom,horizontal].join("|");
    if(!paint||next!==key){
      const gradient=horizontal?chart.ctx.createLinearGradient(area.left,0,area.right,0):chart.ctx.createLinearGradient(0,area.bottom,0,area.top);
      // Retain the exact category hue; introduce a restrained light-to-dark depth.
      gradient.addColorStop(0,/^#[0-9a-f]{6}$/i.test(color)?color+"B8":color);
      gradient.addColorStop(1,color);paint=gradient;key=next;
    }return paint;
  };
}
export function presentChart<T extends ChartType>(config:ChartConfiguration<T,Data,string>,theme:ChartPalette,mode?:LabelMode){
  const options=(config.options??{}) as ChartOptions<ChartType>;
  config.options=options as NonNullable<typeof config.options>;
  const plugins=options.plugins??(options.plugins={});
  const tooltip=plugins.tooltip??{};
  plugins.tooltip={backgroundColor:theme.panel,titleColor:theme.ink,bodyColor:theme.ink,footerColor:theme.muted,borderColor:theme.grid,borderWidth:1,cornerRadius:8,padding:11,boxPadding:4,caretSize:5,titleFont:{family,size:12,weight:"bold"},bodyFont:{family,size:12},footerFont:{family,size:11,weight:"normal"},...tooltip};
  options.color=theme.ink;
  options.font={family,size:11};
  if(mode&&mode!=="center"){
    options.layout={...options.layout,padding:{top:20,right:22,left:4,bottom:5}};
  }
  if(mode)config.plugins=[...(config.plugins??[]),valueLabels<T>(theme,mode)];
  for(const dataset of config.data.datasets){
    const d=dataset as unknown as {type?:string;hoverBorderWidth?:number;backgroundColor?:unknown};
    if((d.type??config.type)==="bar"){
      if(typeof d.backgroundColor==="string")d.backgroundColor=barGradient<T>(d.backgroundColor);
      d.hoverBorderWidth=1;
    }
  }
  return config;
}
