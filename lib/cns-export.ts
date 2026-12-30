import {dateHeader,dateOnly,dateValid,displayCell,displayTime} from "./cns-model.ts";
import type {Sheet,Cell} from "./cns-reports.ts";

export function csv(sheet:Sheet){
  return "\uFEFF"+[sheet.header,...sheet.rows].map(row=>row.map((v,i)=>{
    let value=displayCell(sheet.header[i],String(v));
    if(typeof v==="string"&&/^\s*[=+\-@\t\r]/.test(v))value="'"+v;
    return '"'+value.replace(/"/g,'""')+'"';
  }).join(",")).join("\r\n");
}
export async function workbook(sheets:Sheet[],time:number,branded=false){
  const Excel=await import("exceljs");
  const Workbook=Excel.Workbook??Excel.default?.Workbook;
  const book=new Workbook();
  book.created=new Date(time);
  const stamp="Generated "+displayTime(new Date(time).toISOString())+" IST";
  const totalHeaders=new Set(["Freight Amount","Freight Amt","CBU Quantity","Pending Freight","Required","Created","Pending","Eligible","ERP Matched","ERP Mismatch","ERP Verification Pending"]);
  // Reuse the same style descriptor and column classification for large reports.
  const bandFill={type:"pattern" as const,pattern:"solid" as const,fgColor:{argb:branded?"FFF1F8F9":"FFF0F6FC"}};
  for(const {name,header,rows,raw} of sheets){
    const ws=book.addWorksheet(name.slice(0,31),{views:[{state:"frozen",xSplit:1,ySplit:1}],pageSetup:{orientation:"landscape",paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0}});
    ws.headerFooter.oddFooter="&L"+stamp+"&R&P / &N";
    ws.columns=header.map((h,i)=>({header:h,width:Math.min(48,Math.max(15,h.length+6,...rows.slice(0,150).map(row=>String(row[i]).length+3)))}));
    const head=ws.getRow(1);
    head.height=26;head.font={bold:true,color:{argb:"FFFFFFFF"}};
    head.eachCell(c=>{c.fill={type:"pattern",pattern:"solid",fgColor:{argb:branded?(name==="Secondary"?"FFA6CE39":"FF0086AE"):"FF173B71"}};c.alignment={vertical:"middle"};});
    ws.getCell("A1").note=stamp;
    const totals:Cell[]=header.map(()=>"");
    const sumColumn=header.map(h=>totalHeaders.has(h));
    const rawDate=header.map(dateHeader);
    const dateColumn=header.map(h=>/Date/.test(h));
    for(const row of rows){
      const r=ws.addRow(row.map((v,i)=>{
        if(typeof v==="number"&&sumColumn[i])
          totals[i]=Math.round((Number(totals[i])+v)*100)/100;
        if(raw&&typeof v==="string"&&rawDate[i]){
          const date=dateOnly(v);
          if(dateValid(date))return new Date(date+"T00:00:00Z");
        }
        if(!raw&&typeof v==="string"&&/^\d{4}-\d\d-\d\d( \d\d:\d\d:\d\d)?$/.test(v)&&dateColumn[i])
          return new Date(v.replace(" ","T")+(v.length===10?"T00:00:00":"")+"Z");
        return v;
      }));
      r.eachCell((cell,i)=>{
        if(cell.value instanceof Date)cell.numFmt=!raw&&String(row[i-1]).length>10?"dd-mmm-yyyy hh:mm:ss":"dd-mmm-yyyy";
        else if(typeof cell.value==="string")cell.numFmt="@";
        if(r.number%2===0)cell.fill=bandFill;
      });
    }
    if(branded)ws.properties.tabColor={argb:name==="Secondary"?"FFA6CE39":"FF00ACD8"};
    ws.autoFilter={from:{row:1,column:1},to:{row:rows.length+1,column:header.length}};
    if(!header.includes("Freight Amt")&&totals.some(x=>typeof x==="number")){
      totals[0]="Total";
      const total=ws.addRow(totals);total.font={bold:true};total.getCell(1).note="CBUs count requirements. A second leg may cover the same VIN.";
    }
    header.forEach((h,i)=>{
      if(!raw&&["Pending Freight","Freight Amount","Freight Amt"].includes(h))ws.getColumn(i+1).numFmt="0.00";
    });
  }
  return book;
}
export function download(blob:Blob,name:string){
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
}

