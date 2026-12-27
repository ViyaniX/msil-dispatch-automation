import type {NextRequest} from "next/server";
import {check,localJson,rejectLocalRequest} from "../../../lib/local";
import {readWorkspaceBody,requestTooLarge} from "../../../lib/cns-limits";

export async function POST(req:NextRequest){
  const denied=rejectLocalRequest(req,true);
  if(denied)return denied;
  const body=await readWorkspaceBody(req);
  if(body===null)return localJson({error:requestTooLarge},413);
  let input:unknown;
  try{input=JSON.parse(body);}
  catch{return localJson({error:"Invalid or incomplete request. Reopen the file and retry."},400);}
  return check(req,"workspace",input);
}
