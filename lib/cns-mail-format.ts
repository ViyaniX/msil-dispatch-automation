import {expectedConsignor,displayDate,type Job} from "./cns-model.ts";
export const mailSubject="TLI – MSIL | CNS Creation Report";
export function reportSubject(jobs:Job[],today:string){return mailSubject+" | "+displayDate(today)+" | "+jobs.length+" New CNS";}
export function reportScopes(all:Job[],jobs:Job[],today:string){
  const month=today.slice(0,7);
  const year=Number(today.slice(0,4))-(Number(today.slice(5,7))<4?1:0);
  const months=[...new Set([month,...jobs.map(j=>j.created.slice(0,7))])];
  return [
    ...months.map(m=>({name:"MSIL_CNS_"+m+".xlsx",items:all.filter(j=>j.created.startsWith(m))})),
    {name:"MSIL_CNS_FY_"+year+"-"+(year+1)+".xlsx",items:all.filter(j=>j.created>=year+"-04-01"&&j.created<(year+1)+"-04-01")}
  ];
}

export function reportHtml(jobs:Job[],today:string){
  const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]??c));
  const primary=jobs.filter(j=>j.origin==="BID"),secondary=jobs.filter(j=>j.origin==="TVPB");
  const cell=(v:unknown,bg="",fg="#253746",bold=false)=>'<td style="border-bottom:1px solid #E2E8EF;padding:12px 10px;overflow-wrap:break-word;color:'+fg+';'+(bg?'background-color:'+bg+';':'')+(bold?'font-weight:bold;':'')+'">'+esc(v)+'</td>';
  const grid=(rows:string)=>'<table width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;font-size:13px">'+rows+'</table>';
  const table=(items:Job[],sec:boolean)=>{
    if(!items.length)return "";
    const headers=["Trip No.","ERP Code",...(sec?["Consignor Name"]:[]),"CNS Number","CNS Date"];
    return '<h3 style="font-size:16px;margin:26px 0 12px;padding-left:12px;border-left:4px solid '+(sec?"#B2DC23":"#02B1F6")+';color:#253746">'+(sec?"Secondary Movement — TVPB":"Primary Movement — BID")+'</h3>'+grid("<tr>"+headers.map(h=>cell(h,"#203C50","#FFFFFF",true)).join("")+"</tr>"+items.map((j,i)=>"<tr>"+[j.trip,j.code,...(sec?[expectedConsignor(j)]:[]),j.cns,displayDate(j.created)].map((v,k)=>cell(v,i%2?"#F6F8FA":"#ffffff",k===(sec?3:2)?"#007DAF":"#253746",k===(sec?3:2))).join("")+"</tr>").join(""));
  };
  const metrics=[["New CNS",jobs.length,"#102D40","#FFFFFF","#02B1F6"],["Primary",primary.length,"#EEF7FB","#007DAF","#02B1F6"],["Secondary",secondary.length,"#F5F8ED","#4D6714","#B2DC23"]].map(([label,count,bg,fg,accent])=>'<td width="33%" bgcolor="'+bg+'" style="background-color:'+bg+';padding:20px 16px;color:'+fg+';font-size:13px;border:4px solid #FFFFFF">'+label+'<br><b style="font-size:34px;color:'+fg+'">'+String(count).padStart(2,"0")+'</b><table width="30" cellspacing="0" cellpadding="0"><tr><td height="3" bgcolor="'+accent+'" style="font-size:0;line-height:3px">&nbsp;</td></tr></table></td>').join("");
  return '<div style="font-family:Segoe UI,Arial,sans-serif;color:#253746;font-size:14px;line-height:1.6;width:100%"><table width="100%" cellspacing="0" cellpadding="0" style="background-color:#102D40"><tr><td style="padding:24px;color:#FFFFFF;font-size:25px;font-weight:bold"><span style="font-size:11px;letter-spacing:2px;color:#B7D4E3;font-weight:normal">TLI &nbsp; / &nbsp; MSIL OPERATIONS</span><br>CNS Creation Report</td><td align="right" style="padding:18px;color:#D5E4EE;font-size:12px">'+esc(displayDate(today))+'</td></tr></table><table width="100%" cellspacing="0" cellpadding="0"><tr><td width="75%" height="4" bgcolor="#02B1F6" style="font-size:0;line-height:4px">&nbsp;</td><td width="25%" height="4" bgcolor="#B2DC23" style="font-size:0;line-height:4px">&nbsp;</td></tr></table><p style="margin:24px 0 8px">Dear Team,</p><p style="margin:0 0 20px">Please find the newly created and ERP-matched CNS details for billing processing.</p>'+grid("<tr>"+metrics+"</tr>")+table(primary,false)+table(secondary,true)+'<table width="100%" cellspacing="0" cellpadding="0" style="margin:24px 0;background-color:#F4F7FA"><tr><td style="padding:16px 18px;border-left:3px solid #02B1F6"><b style="font-size:12px;color:#183E56">ATTACHED REPORTS</b><br>Please refer to the attached monthly and FY consolidated reports for complete CNS details.</td></tr></table><table width="100%" cellspacing="0" cellpadding="0"><tr><td width="65%" height="4" bgcolor="#102D40" style="font-size:0;line-height:4px">&nbsp;</td><td width="25%" height="4" bgcolor="#02B1F6" style="font-size:0;line-height:4px">&nbsp;</td><td width="10%" height="4" bgcolor="#B2DC23" style="font-size:0;line-height:4px">&nbsp;</td></tr></table></div>';
}


