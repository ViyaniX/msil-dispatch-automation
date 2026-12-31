import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Pause, Play } from "lucide-react";
import carrier from "./carrier.png";
import highway from "./login-highway.webp";
import { startCarrierMotion } from "./login-motion";

// The source photograph already carries the Maruti Suzuki and Transystem decals.
const wheels = [
  { x: 115, y: 728, diameter: 48, width: 27, height: 48 },
  { x: 162, y: 735, diameter: 48, width: 28, height: 48 },
  { x: 730, y: 761, diameter: 74, width: 58, height: 74 },
];

function Wheel({x,y,diameter,width,height}: typeof wheels[number]) {
  const style = {
    left: `${(x-35)/945*100}%`, top: `${(y-355)/470*100}%`,
    width: `${width/945*100}%`, height: `${height/470*100}%`,
    "--rotor-size": `${diameter/width*100}%`,
    "--rotor-bg-size": `${1672/diameter*100}% ${941/diameter*100}%`,
    "--rotor-bg-position": `${(x-diameter/2)/(1672-diameter)*100}% ${(y-diameter/2)/(941-diameter)*100}%`,
  } as CSSProperties;
  return <span className="motion-wheel" style={style}><span className="motion-wheel-rotor"/></span>;
}

export function LoginCarrierMotion() {
  const scene = useRef<HTMLDivElement>(null);
  const controller = useRef<ReturnType<typeof startCarrierMotion> | null>(null);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (!scene.current) return;
    const pref = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setReduced(pref.matches);
    updatePreference();
    pref.addEventListener("change", updatePreference);
    const motion = startCarrierMotion(scene.current);
    controller.current = motion;
    return () => {
      pref.removeEventListener("change", updatePreference);
      motion.dispose();
      controller.current = null;
    };
  }, []);
  useEffect(() => { controller.current?.setPaused(paused); }, [paused]);
  const assets = {"--carrier-photo": `url("${carrier.src}")`, "--highway-photo": `url("${highway.src}")`} as CSSProperties;
  return <>
    <div className="login-motion-scene" ref={scene} style={assets} role="img" aria-label="Maruti Suzuki and Transystem branded automotive carrier travelling along a highway at dusk">
      <div className="motion-land-track" aria-hidden="true"><i/><i/><i/><i/></div>
      <div className="motion-road" aria-hidden="true"><div className="motion-road-track"><i/><i/><i/><i/></div></div>
      <div className="motion-truck-frame" aria-hidden="true">
        <div className="motion-contact-shadow"/>
        <div className="motion-truck-art"/>
        {wheels.map(wheel => <Wheel key={wheel.x} {...wheel}/>)}
        <div className="motion-reflection"/>
      </div>
      <div className="motion-vignette" aria-hidden="true"/>
    </div>
    {!reduced && <button type="button" className="login-motion-toggle" aria-label={paused ? "Resume truck animation" : "Pause truck animation"} onClick={() => setPaused(value => !value)}>
      {paused ? <Play size={16}/> : <Pause size={16}/>}
    </button>}
  </>;
}
