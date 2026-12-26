import {join} from "node:path";
import {existsSync,statSync,readFileSync,writeFileSync,renameSync,unlinkSync} from "node:fs";
import {randomUUID} from "node:crypto";

export const cloudFolders=["Scheduled","Processing","Pending","Sent","Failed"] as const;
export function cloudReady(root:string|undefined){
  return !!root&&process.env.TLI_MAIL_CLOUD_SCHEDULER==="1"&&cloudFolders.every(name=>{
    try{return statSync(join(root,name)).isDirectory();}catch{return false;}
  });
}
export const cloudName=(batch:string)=>"MSIL_CNS_"+batch+".json";
export const deliveryClaimName=(batch:string)=>"Delivery_"+batch+".json";
export const draftName="Current.json";
export function dueDay(now:number){
  const ist=new Date(now+19800000);
  if(ist.getUTCHours()*60+ist.getUTCMinutes()>=1050)ist.setUTCDate(ist.getUTCDate()+1);
  return ist.toISOString().slice(0,10);
}
export function publishDraft(root:string,payload:unknown){
  const temp=join(root,".cns-draft-"+randomUUID()+".tmp");
  try{
    writeFileSync(temp,JSON.stringify(payload),{flag:"wx"});
    renameSync(temp,join(root,"Scheduled",draftName));
  }finally{
    if(existsSync(temp))unlinkSync(temp);
  }
}
// A manual request is a new file, not an update to Current.json. The local claim
// also blocks the scheduler as soon as synced. The serialized cloud sender uses
// its own independent Delivery_ claim to handle out-of-order OneDrive sync.
export function publishManual(root:string,payload:{batchId:string;itemKeys:string[]}){
  const batch=payload.batchId;
  if(!/^[a-zA-Z0-9-]+$/.test(batch)||!payload.itemKeys.length)throw new Error("Invalid manual mail batch");
  if(cloudReceipt(root,batch))return false;
  const name=cloudName(batch),claim=join(root,"Processing",name),content=JSON.stringify(payload);
  try{writeFileSync(claim,JSON.stringify({claimed:true,manual:true}),{flag:"wx"});}
  catch(e){if((e as NodeJS.ErrnoException).code==="EEXIST")return false;throw e;}
  // Create directly (no synced file move). A partial/uncertain write is held
  // for review by the claim, and cannot be mailed as valid JSON.
  try{writeFileSync(join(root,"Pending",name),content,{flag:"wx"});}
  catch(e){if((e as NodeJS.ErrnoException).code==="EEXIST")return false;throw e;}
  return true;
}
export type CloudReceipt={status:"Sent"|"Review required";itemKeys:string[]};
export function cloudReceipt(root:string,batch:string):CloudReceipt|"Processing"|undefined{
  const name=cloudName(batch);
  for(const folder of ["Sent","Failed"] as const){
    const path=join(root,folder,name);
    if(!existsSync(path))continue;
    const p=JSON.parse(readFileSync(path,"utf8"));
    if(p.batchId!==batch||!Array.isArray(p.itemKeys)||!p.itemKeys.length||
       !p.itemKeys.every((key:unknown)=>typeof key==="string"&&key.length<=1000))
      throw new Error("Invalid cloud delivery receipt. Review the OneDrive files.");
    return {status:folder==="Sent"?"Sent":"Review required",itemKeys:[...new Set<string>(p.itemKeys)]};
  }
  if(existsSync(join(root,"Processing",name))||existsSync(join(root,"Pending",name))||existsSync(join(root,"Processing",deliveryClaimName(batch))))return "Processing";
}

