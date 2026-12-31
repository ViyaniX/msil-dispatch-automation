import {expect,it} from "vitest";
import {canPlayMotion,motionCues} from "./ui-motion";
it("skips animation for reduced motion, invisible tabs, stale async loads and detached UI",()=>{
  const normal={reduced:false,hidden:false,connected:true,elapsed:25};
  expect(canPlayMotion(normal)).toBe(true);
  expect(canPlayMotion({...normal,reduced:true})).toBe(false);
  expect(canPlayMotion({...normal,hidden:true})).toBe(false);
  expect(canPlayMotion({...normal,connected:false})).toBe(false);
  expect(canPlayMotion({...normal,elapsed:251})).toBe(false);
});
it("keeps all cues short and limited to compositor properties, never rolling data values",()=>{
  for(const cue of Object.values(motionCues)){
    expect(cue.duration).toBeGreaterThan(0);
    expect(cue.duration).toBeLessThanOrEqual(.25);
    expect(Object.keys(cue.keyframes).every(key=>["opacity","translate","scale"].includes(key))).toBe(true);
  }
});
