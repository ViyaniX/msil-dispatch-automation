"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import type {Chart,ChartConfiguration,ChartType} from "chart.js";
import "./chart-canvas.css";
import {presentChart} from "./chart-presentation";
import type {LabelMode} from "../lib/chart-labels";
import {useMotionRef} from "./ui-motion";

export type ChartPalette={ink:string;muted:string;grid:string;panel:string;primary:string;secondary:string;pending:string;alert:string;target:string;actual:string;selection:string};
function palette(canvas:HTMLCanvasElement):ChartPalette{
  const css=getComputedStyle(canvas);
  const get=(key:string,fallback:string)=>css.getPropertyValue(key).trim()||fallback;
  const dark=canvas.closest("[data-theme=dark]")!==null;
  return {ink:get("--ink",dark?"#e8eef8":"#14283e"),muted:get("--muted",dark?"#b0bfd0":"#54677b"),
    grid:get("--rule",dark?"#344457":"#dce5ed"),panel:get("--panel",dark?"#152638":"#fff"),
    primary:get("--ci-primary","#2563eb"),secondary:get("--ci-secondary","#0d9488"),pending:get("--ci-pending","#f2ad3a"),
    alert:get("--ci-alert",get("--sob-short","#d45b57")),target:get("--sob-target","#6c9bdd"),actual:get("--sob-actual","#129b89"),
    selection:dark?"rgba(105,155,255,.09)":"rgba(37,99,235,.055)"};
}
let moduleFlight:Promise<typeof import("./chart-runtime")>|undefined;
function runtime(){
  return moduleFlight??=import("./chart-runtime").catch(error=>{moduleFlight=undefined;throw error;});
}
export type ChartFactory<T extends ChartType>= (theme:ChartPalette)=>ChartConfiguration<T,(number|null)[],string>;
export function ChartCanvas<T extends ChartType>({factory,label,className="",fallback,height=238,labels,motionKey=""}:{factory:ChartFactory<T>;label:string;className?:string;fallback?:ReactNode;height?:number;labels?:LabelMode;motionKey?:string}){
  const ref=useRef<HTMLCanvasElement>(null);
  const [state,setState]=useState<"loading"|"ready"|"error">("loading");
  const layerRef=useMotionRef<HTMLDivElement>(state+"|"+motionKey,"chart",state==="ready"&&className!=="chartjs-ring");
  useEffect(()=>{
    let live=true,chart:Chart<T,(number|null)[],string>|undefined,observer:MutationObserver|undefined;
    async function start(){
      try{
        const {Chart}=await runtime();
        const canvas=ref.current;
        if(!live||!canvas)return;
        const draw=()=>{
          if(!live)return;
          try{
            chart?.destroy();
            const theme=palette(canvas);
            chart=new Chart(canvas,presentChart(factory(theme),theme,labels));
            setState("ready");
          }catch{chart?.destroy();setState("error");}
        };
        draw();
        const shell=canvas.closest("[data-theme]");
        if(shell){observer=new MutationObserver(draw);observer.observe(shell,{attributes:true,attributeFilter:["data-theme"]});}
      }catch{if(live)setState("error");}
    }
    void start();
    return ()=>{live=false;observer?.disconnect();chart?.destroy();};
  },[factory,labels]);
  return <div className={"chartjs-wrap "+className} data-chart-state={state}>
    <div ref={layerRef} className="chartjs-layer" style={{height}}><canvas ref={ref} role="img" aria-label={label}/></div>
    {state!=="ready"&&<div className="chartjs-fallback">{fallback??<div className="chartjs-loading" role="status">{state==="error"?"Chart unavailable. Use the data table.":"Loading chart…"}</div>}</div>}
  </div>;
}
