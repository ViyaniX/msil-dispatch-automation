// This is a local UI guard, not a substitute for token expiry or server-side membership checks.
export function createSessionLock(storage:()=>Pick<Storage,"getItem"|"setItem"|"removeItem">,key="tli-session-ended"){
  let locked=false;
  return {
    set(value:boolean){locked=value;try{const s=storage();if(value)s.setItem(key,"1");else s.removeItem(key);}catch{/* In-memory guard still applies. */}},
    isLocked(){try{return locked||storage().getItem(key)==="1";}catch{return locked;}}
  };
}
