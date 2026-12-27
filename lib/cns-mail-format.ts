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
  const grid=(rows:string)=>'<table width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;font-family:Segoe UI,Arial,sans-serif;font-size:13px">'+rows+'</table>';
  const table=(items:Job[],sec:boolean)=>{
    if(!items.length)return "";
    const headers=["Trip No.","ERP Code",...(sec?["Consignor Name"]:[]),"CNS Number","CNS Date"];
    return '<h3 style="font-size:15px;margin:24px 0 8px;color:#334155">'+(sec?"Secondary Movement — TVPB":"Primary Movement — BID")+'</h3>'+grid("<tr>"+headers.map(h=>'<th scope="col" align="left" style="padding:9px 6px;border-bottom:1px solid #CBD5E1;color:#64748B;font-weight:bold">'+esc(h)+'</th>').join("")+"</tr>"+items.map(j=>"<tr>"+[j.trip,j.code,...(sec?[expectedConsignor(j)]:[]),j.cns,displayDate(j.created)].map(v=>'<td valign="top" style="padding:9px 6px;border-bottom:1px solid #E2E8F0;color:#334155;overflow-wrap:break-word">'+esc(v)+'</td>').join("")+"</tr>").join(""));
  };
  const metrics=[["Total CNS",jobs.length],["Primary",primary.length],["Secondary",secondary.length]].map(([label,count])=>'<td width="33%" bgcolor="#F6F8FA" style="padding:12px 10px;color:#64748B;font-size:13px">'+label+'<br><b style="font-size:26px;color:#243447">'+String(count).padStart(2,"0")+'</b></td>').join("");
  return '<div style="font-family:Segoe UI,Arial,sans-serif;color:#334155;font-size:14px;line-height:1.5;width:100%;background-color:#FFFFFF"><h2 style="font-size:23px;color:#243447;margin:0 0 4px">CNS Creation Report</h2><p style="font-size:12px;color:#64748B;margin:0 0 12px">MSIL Operations | '+esc(displayDate(today))+'</p><table width="100%" cellspacing="0" cellpadding="0"><tr><td height="2" bgcolor="#64748B" style="font-size:0;line-height:2px">&nbsp;</td></tr></table><p style="margin:20px 0 8px">Dear Team,</p><p style="margin:0 0 18px">Please find the newly created and ERP-matched CNS details for billing processing.</p>'+grid("<tr>"+metrics+"</tr>")+table(primary,false)+table(secondary,true)+'<p style="margin:24px 0 12px">Please refer to the attached monthly and FY consolidated reports for complete CNS details.</p><p style="border-top:1px solid #E2E8F0;padding-top:10px;font-size:12px;color:#64748B">Excel attachments: Monthly and FY CNS reports</p></div>';
}
