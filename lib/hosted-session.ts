// The browser never grants access based on cached identity or an error.
export const sessionMessages={
  expired:"Your session ended. Sign in to continue.",
  denied:"Your account does not have active access to this organization. Contact your administrator.",
  unconfirmed:"Your work email is not verified. Contact your administrator.",
  changed:"Your session changed. Sign in again.",
  unavailable:"The sign-in service is temporarily unavailable. Check your connection and try again.",
  invalid:"Invalid username or password. Contact your administrator if needed."
} as const;
export type SessionIssue=keyof typeof sessionMessages;
type Failure={status?:number;code?:string;name?:string};
export function authIssue(error:unknown,status?:number):SessionIssue{
  const f=(typeof error==="object"&&error!==null?error:{}) as Failure;
  const code=f.code??"",http=f.status??status;
  if(code==="email_not_confirmed")return "unconfirmed";
  if(code==="user_banned")return "denied";
  if(f.name==="AuthSessionMissingError"||http===401||
      ["user_not_found","session_not_found","session_expired","refresh_token_not_found","refresh_token_already_used","bad_jwt","PGRST301","PGRST302","PGRST303"].includes(code))return "expired";
  return "unavailable";
}
export function loginIssue(error:unknown):SessionIssue{
  const f=(typeof error==="object"&&error!==null?error:{}) as Failure;
  if(f.code==="email_not_confirmed")return "unconfirmed";
  if(f.code==="user_banned")return "denied";
  if(f.code==="invalid_credentials"||f.status===400||f.status===401)return "invalid";
  return authIssue(error);
}
type Identity={id:string;email?:string|null;email_confirmed_at?:string|null};
type Membership={actor?:string;role?:string};
export function membershipIssue(actor:string,user:Identity|null,authError:unknown,rights:Membership|null,rpcError:unknown,status?:number):SessionIssue|undefined{
  // A failed identity check is not proof of inactive membership.
  if(authError)return authIssue(authError);
  if(!user)return "expired";
  if(user.id!==actor)return "changed";
  if(!user.email||!user.email_confirmed_at)return "unconfirmed";
  if(rpcError){
    if((rpcError as Failure).code==="42501")return "denied";
    return authIssue(rpcError,status);
  }
  if(!rights)return "unavailable"; // Unexpected/malformed response, not a confirmed denial.
  if(rights.actor!==actor)return "changed";
  if(!["Admin","Operations"].includes(rights.role??""))return "denied";
}
export function sessionIsExpired(expiresAt:number|undefined,now=Date.now()){
  return !Number.isFinite(expiresAt)||Number(expiresAt)*1000<=now;
}
// Retry verification only; never retry password submission or protected writes.
export async function verifyWithRetry<T>(check:()=>Promise<{value:T;issue?:SessionIssue}>,pause=()=>new Promise<void>(resolve=>setTimeout(resolve,300))){
  let result=await check();
  if(result.issue==="unavailable"){await pause();result=await check();}
  return result;
}
// Serialize explicit sign-in/sign-out with any existing access check; coalesce
// simultaneous passive checks and invalidate results from superseded attempts.
export function createSessionCoordinator<T>(execute:(input:Record<string,unknown>,current:()=>boolean)=>Promise<T>,lock:()=>void){
  let tail=Promise.resolve();
  let passive:Promise<T>|undefined;
  let generation=0;
  return (input:Record<string,unknown>):Promise<T>=>{
    if(input.action==="password"||input.action==="logout"){
      generation++;passive=undefined;lock();
    }
    if(!input.action&&passive)return passive;
    const epoch=generation;
    const result=tail.then(()=>execute(input,()=>epoch===generation));
    tail=result.then(()=>{},()=>{});
    if(!input.action){
      passive=result;
      const clear=()=>{if(passive===result)passive=undefined;};
      void result.then(clear,clear);
    }
    return result;
  };
}
