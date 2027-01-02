import {describe,expect,it,vi} from "vitest";
import {authIssue,loginIssue,membershipIssue,sessionIsExpired,verifyWithRetry,createSessionCoordinator} from "./hosted-session";
const user={id:"admin",email:"sample@example.test",email_confirmed_at:"2027-01-01"};
const rights={actor:user.id,role:"Admin"};
describe("hosted authorization recovery",()=>{
  it("differentiates connection failures, expired tokens, actual denial and unexpected identity",()=>{
    expect(membershipIssue(user.id,user,null,rights,null)).toBeUndefined();
    expect(membershipIssue(user.id,user,null,{...rights,role:"Operations"},null)).toBeUndefined();
    expect(membershipIssue(user.id,user,null,null,{code:"42501"},403)).toBe("denied");
    expect(membershipIssue(user.id,user,null,null,{code:"PGRST301"},401)).toBe("expired");
    expect(membershipIssue(user.id,user,{name:"AuthRetryableFetchError",status:503},null,{code:"42501"})).toBe("unavailable");
    expect(membershipIssue(user.id,user,null,null,{code:"PGRST002"},503)).toBe("unavailable");
    expect(membershipIssue(user.id,user,null,null,null)).toBe("unavailable");
    expect(membershipIssue(user.id,user,null,{...rights,actor:"other"},null)).toBe("changed");
    expect(membershipIssue(user.id,{...user,email_confirmed_at:null},null,rights,null)).toBe("unconfirmed");
    expect(membershipIssue(user.id,user,null,{...rights,role:"Management"},null)).toBe("denied");
    expect(authIssue({name:"AuthSessionMissingError"})).toBe("expired");
    expect(loginIssue({status:503})).toBe("unavailable");
    expect(loginIssue({status:400,code:"invalid_credentials"})).toBe("invalid");
    expect(sessionIsExpired(1,1000)).toBe(true);
    expect(sessionIsExpired(undefined,1000)).toBe(true);
    expect(sessionIsExpired(2,1000)).toBe(false);
  });
  it("retries a transient check once but never retries denial or expiry",async()=>{
    const pause=vi.fn(async()=>{});
    const check=vi.fn<()=>Promise<{value:boolean;issue?:"unavailable"}>>().mockResolvedValueOnce({value:false,issue:"unavailable"}).mockResolvedValueOnce({value:true});
    expect(await verifyWithRetry(check,pause)).toEqual({value:true});
    expect(check).toHaveBeenCalledTimes(2);expect(pause).toHaveBeenCalledOnce();
    const denied=vi.fn(async()=>({value:false,issue:"denied" as const}));
    expect(await verifyWithRetry(denied,pause)).toMatchObject({issue:"denied"});
    expect(denied).toHaveBeenCalledOnce();
    const down=vi.fn(async()=>({value:false,issue:"unavailable" as const}));
    expect(await verifyWithRetry(down,pause)).toMatchObject({issue:"unavailable"});
    expect(down).toHaveBeenCalledTimes(2);
  });
  it("coalesces parallel checks and supersedes stale responses on explicit sign-out",async()=>{
    let release!:()=>void;
    const gate=new Promise<void>(resolve=>{release=resolve;});
    const execute=vi.fn(async(input:Record<string,unknown>,current:()=>boolean)=>{
      if(!input.action)await gate;
      return current()?String(input.action??"authorized"):"superseded";
    });
    const lock=vi.fn(),run=createSessionCoordinator(execute,lock);
    const first=run({}),second=run({});
    expect(first).toBe(second);
    await Promise.resolve();
    const logout=run({action:"logout"});
    expect(lock).toHaveBeenCalledOnce();
    release();
    expect(await first).toBe("superseded");
    expect(await logout).toBe("logout");
    expect(execute).toHaveBeenCalledTimes(2);
  });
});
