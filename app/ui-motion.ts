"use client";
import {useEffect,useRef,type RefObject} from "react";
import {canPlayMotion,motionCues,type MotionCue} from "../lib/ui-motion";

type Runtime=typeof import("motion/mini");
let ready:Runtime|undefined,flight:Promise<Runtime>|undefined;
function loadRuntime(){
  return flight??=import("motion/mini").then(value=>(ready=value)).catch(error=>{flight=undefined;throw error;});
}
type Playback=ReturnType<Runtime["animate"]>;
function play(api:Runtime,element:HTMLElement,cue:MotionCue,onEnd?:()=>void):()=>void{
  const spec=motionCues[cue];
  let control:Playback|undefined;
  let ended=false;
  const finish=()=>{
    if(ended)return;
    ended=true;
    // Motion may leave the final values inline. Restore the original styles so
    // CSS hover, responsive layout, theme and focus styles continue to own them.
    for(const [property,value,priority] of previous){
      if(value)element.style.setProperty(property,value,priority);
      else element.style.removeProperty(property);
    }
    if(element.dataset.motionCue===cue)delete element.dataset.motionCue;
    onEnd?.();
  };
  const previous=Object.keys(spec.keyframes).map(key=>[key,element.style.getPropertyValue(key),element.style.getPropertyPriority(key)] as const);
  try{
    element.dataset.motionCue=cue;
    control=api.animate(element,spec.keyframes,{duration:spec.duration,ease:[.22,.8,.22,1],onComplete:finish});
    // The animation may be cancelled, interrupted or unsupported by the browser.
    // Never prevent the DOM UI from working.
    void Promise.resolve(control).then(finish,finish);
  }catch{finish();}
  return ()=>{if(!ended){control?.cancel();finish();}};
}
export function useMotionCue<T extends HTMLElement>(ref:RefObject<T|null>,signal:string|number|boolean|undefined,cue:MotionCue,enabled=true){
  useEffect(()=>{
    if(!enabled)return;
    const el=ref.current;
    if(!el)return;
    const media=window.matchMedia("(prefers-reduced-motion: reduce)");
    const started=performance.now();
    let active=true,stop:(()=>void)|undefined;
    const eligible=()=>active&&canPlayMotion({reduced:media.matches,hidden:document.hidden,connected:el.isConnected,elapsed:performance.now()-started});
    if(!eligible())return;
    const start=(api:Runtime)=>{if(eligible())stop=play(api,el,cue);};
    if(ready)start(ready);
    else void loadRuntime().then(start).catch(()=>{});
    const cancel=()=>{if(media.matches||document.hidden){active=false;stop?.();}};
    media.addEventListener("change",cancel);
    document.addEventListener("visibilitychange",cancel);
    return ()=>{active=false;stop?.();media.removeEventListener("change",cancel);document.removeEventListener("visibilitychange",cancel);};
  },[ref,signal,cue,enabled]);
}
export function useMotionRef<T extends HTMLElement>(signal:string|number|boolean|undefined,cue:MotionCue,enabled=true){
  const ref=useRef<T>(null);
  useMotionCue(ref,signal,cue,enabled);
  return ref;
}

// One delegated listener for the whole workspace; no new handlers per record.
export function useMotionPress(ref:RefObject<HTMLElement|null>,enabled=true){
  useEffect(()=>{
    const root=ref.current;if(!enabled||!root)return;
    const media=window.matchMedia("(prefers-reduced-motion: reduce)");
    const active=new Map<HTMLElement,()=>void>();
    const cancelAll=()=>{for(const cancel of active.values())cancel();active.clear();};
    const press=(event:PointerEvent)=>{
      if(!ready||event.button!==0||media.matches||document.hidden||!(event.target instanceof Element))return;
      const button=event.target.closest<HTMLElement>("button.primary,button.outline,.sob-segment button,.ci-segment button,.chartjs-sob-months button,.mobile-dock button,.module-rail button,#cns-options button,.entrance .access-help,.entrance .theme-button,.entrance .login-field button,.entrance .link");
      if(!button||!root.contains(button)||button.matches(":disabled,[aria-disabled=true]"))return;
      active.get(button)?.();
      if(active.size>=4)cancelAll();
      const cancel=play(ready,button,"press",()=>active.delete(button));
      active.set(button,cancel);
    };
    const preference=()=>{if(media.matches||document.hidden)cancelAll();};
    root.addEventListener("pointerdown",press,{passive:true});
    media.addEventListener("change",preference);document.addEventListener("visibilitychange",preference);
    return ()=>{cancelAll();root.removeEventListener("pointerdown",press);media.removeEventListener("change",preference);document.removeEventListener("visibilitychange",preference);};
  },[ref,enabled]);
}


// Login-only ambient motion: native transform animations, no frame loop or
// network requests. Stop immediately when the tab is hidden or motion is reduced.
export function useCarrierMotion(ref:RefObject<HTMLElement|null>,enabled:boolean){
  useEffect(()=>{
    const root=ref.current;
    if(!root||!enabled)return;
    const photo=root.querySelector<HTMLElement>(".carrier-scene");
    const truck=root.querySelector<HTMLElement>(".carrier-drive-truck");
    const road=root.querySelector<HTMLElement>(".carrier-drive-road");
    if(!photo||!truck||!road)return;
    const media=window.matchMedia("(prefers-reduced-motion: reduce)");
    let generation=0;
    let controls:Playback[]=[];
    const stop=()=>{
      generation++;
      for(const control of controls)control.cancel();
      controls=[];
      delete root.dataset.carrierMotion;
    };
    const sync=()=>{
      stop();
      if(media.matches||document.hidden||!root.isConnected)return;
      const current=generation;
      const start=(api:Runtime)=>{
        if(current!==generation||media.matches||document.hidden||!root.isConnected)return;
        try{
          controls.push(api.animate(photo,{transform:["scale(1.045) translateX(-1%)","scale(1.075) translateX(1%)"]},{duration:8,ease:"easeInOut",repeat:Infinity,repeatType:"reverse"}));
          controls.push(api.animate(truck,{transform:["translateX(0px)","translateX(92px)"],opacity:[0,1,1,0]},{duration:3.8,ease:"linear",repeat:Infinity}));
          controls.push(api.animate(road,{transform:["translateX(0px)","translateX(-24px)"]},{duration:.65,ease:"linear",repeat:Infinity}));
          root.dataset.carrierMotion="running";
        }catch{stop();}
      };
      if(ready)start(ready);
      else void loadRuntime().then(start).catch(()=>{});
    };
    sync();
    media.addEventListener("change",sync);
    document.addEventListener("visibilitychange",sync);
    return ()=>{stop();media.removeEventListener("change",sync);document.removeEventListener("visibilitychange",sync);};
  },[ref,enabled]);
}
