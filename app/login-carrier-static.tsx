import Image from "next/image";
import carrier from "./carrier.png";
import highway from "./login-highway.webp";
import type { CSSProperties } from "react";

// Decorative scene: still photograph, no timing loop, rotating overlays or controls.
export function LoginCarrierStatic() {
  return <div className="login-static-scene" style={{"--highway-photo": `url("${highway.src}")`} as CSSProperties}>
    <div className="static-landscape" aria-hidden="true"/>
    <div className="static-truck-frame">
      <div className="static-contact-shadow" aria-hidden="true"/>
      <Image className="static-truck-art" src={carrier} alt="Car carrier with the Transystem logo on the cab and Maruti Suzuki on the trailer" unoptimized loading="eager" fetchPriority="high"/>
    </div>
    <div className="static-vignette" aria-hidden="true"/>
  </div>;
}
