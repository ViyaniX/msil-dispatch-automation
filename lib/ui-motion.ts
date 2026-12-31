// Restrained, finite UI cues. The business data always appears at its true value.
export type MotionCue="page"|"heading"|"drawer"|"scrim"|"dialog"|"metric"|"chart"|"press";
export const motionCues:Record<MotionCue,{duration:number;keyframes:Record<string,(string|number)[]>}>={
  page:{duration:.16,keyframes:{opacity:[.94,1]}},
  heading:{duration:.18,keyframes:{opacity:[.86,1],translate:["0 3px","0 0"]}},
  drawer:{duration:.22,keyframes:{opacity:[.94,1],translate:["-14px 0","0 0"]}},
  scrim:{duration:.18,keyframes:{opacity:[0,1]}},
  dialog:{duration:.18,keyframes:{opacity:[.9,1],translate:["0 5px","0 0"]}},
  metric:{duration:.18,keyframes:{opacity:[.76,1],translate:["0 2px","0 0"]}},
  chart:{duration:.18,keyframes:{opacity:[.84,1]}},
  press:{duration:.18,keyframes:{scale:[1,.975,1]}},
};
export function canPlayMotion({reduced,hidden,connected,elapsed}:{reduced:boolean;hidden:boolean;connected:boolean;elapsed:number}){
  return !reduced&&!hidden&&connected&&elapsed<=250;
}
