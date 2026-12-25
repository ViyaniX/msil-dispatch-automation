import {dateHeader,fields,requiredErpFields,type Input,type Source} from "./cns-model.ts";
import {limits,rowLimitMessage} from "./cns-limits.ts";

type Grid=string[][] & {shared?:Map<number,Map<number,string>>};
type Progress=(rows:number)=>void;

function checkCell(value:string,line:number,column:number){
  if(value.length>limits.cellChars)throw new Error("Row "+line+", column "+column+" exceeds "+limits.cellChars+" characters.");
  return value;
}

function checkWidth(width:number){
  if(width>limits.columns)throw new Error("Use a report with up to "+limits.columns+" columns.");
}
function checkCells(count:number){
  if(count>limits.cells)throw new Error("More than 2,500,000 cells. Remove unused columns or split the report by complete trips.");
}
async function tick(rows:number,progress?:Progress){
  progress?.(rows);
  if(typeof window!=="undefined")await new Promise(resolve=>setTimeout(resolve,0));
}

// HTML-as-XLS is file input. Only the paste control is subject to the clipboard cap.
async function htmlGrid(text:string,progress?:Progress):Promise<Grid>{
  const safe=text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,"");
  const tables=safe.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi);
  const first=tables.next();
  if(first.done||!tables.next().done)throw new Error("Choose a single report table including its column headings.");
  const grid:Grid=[];
  let count=0;
  for(const row of first.value[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
    const cells:string[]=[];
    for(const cell of row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)){
      checkWidth(cells.length+1);
      checkCells(++count);
      // Extract text only. Never mount markup or fetch linked resources.
      const value=cell[1].replace(/<[^>]*>/g,"").replace(/&nbsp;|&#160;|&#xa0;/gi," ").replace(/&amp;/gi,"&").trim();
      cells.push(checkCell(value,grid.length+1,cells.length+1));
    }
    grid.push(cells);
    if(grid.length>limits.rows+1)throw new Error(rowLimitMessage);
    if(grid.length%1000===0)await tick(grid.length,progress);
  }
  return grid;
}

async function textGrid(text:string,progress?:Progress):Promise<Grid>{
  if(/<table\b/i.test(text))return htmlGrid(text,progress);
  const raw=text.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
  if(!raw.includes("\t")&&!raw.includes(",")&&!raw.includes(";"))throw new Error("Include the table headings and at least two columns.");
  const head=raw.split("\n",1)[0];
  const sep=head.includes("\t")?"\t":head.includes(";")?";":",";
  const grid:Grid=[];
  let cells:string[]=[],quoted=false,from=0,total=0;
  for(let i=0;i<=raw.length;i++){
    const c=raw[i];
    if(c==='"'&&quoted&&raw[i+1]==='"'){i++;continue;}
    if(c==='"'){quoted=!quoted;continue;}
    if(quoted||i<raw.length&&c!==sep&&c!=="\n")continue;
    if(i===raw.length&&from===i&&!cells.length)break;
    checkWidth(cells.length+1);
    checkCells(++total);
    const v=raw.slice(from,i);
    const value=v.startsWith('"')&&v.endsWith('"')?v.slice(1,-1).replace(/""/g,'"'):v;
    cells.push(checkCell(value,grid.length+1,cells.length+1));
    from=i+1;
    if(c!==sep){
      grid.push(cells);cells=[];
      if(grid.length>limits.rows+1)throw new Error(rowLimitMessage);
      if(grid.length%1000===0)await tick(grid.length,progress);
    }
  }
  if(quoted)throw new Error("Unclosed quote in the report.");
  return grid;
}

async function excelGrid(bytes:Uint8Array,progress?:Progress):Promise<Grid>{
  const XLSX=await import("xlsx");
  const book=XLSX.read(bytes,{type:"array",sheets:0,sheetRows:limits.rows+2,cellFormula:true,cellHTML:false,cellNF:true});
  const sheet=book.Sheets[book.SheetNames[0]];
  if(!sheet?.["!ref"])throw new Error("The first sheet is empty.");
  const macDates=!!book.Workbook?.WBProps?.date1904;
  const dateColumns=new Set<number>();
  const range=XLSX.utils.decode_range(sheet["!fullref"]??sheet["!ref"]);
  if(range.e.r>limits.rows)throw new Error(rowLimitMessage);
  checkWidth(range.e.c+1);
  checkCells((range.e.r+1)*(range.e.c+1));
  const grid:Grid=[];
  for(let r=0;r<=range.e.r;r++){
    const row:string[]=[];
    for(let c=0;c<=range.e.c;c++){
      const cell=sheet[XLSX.utils.encode_cell({r,c})];
      if(cell?.t==="n"&&Math.abs(cell.v)>=1e15)throw new Error("Save long identifiers as text before importing.");
      if(cell?.f)throw new Error("Use a values-only export without spreadsheet formulas.");
      let value=String(cell?.v??"");
      if(cell?.t==="n"&&/%\s*$/.test(cell.w??""))value=String(Number((cell.v*100).toFixed(9)))+"%";
      if(cell?.t==="n"&&/^0\d+$/.test(cell.w??""))value=cell.w!;
      if(macDates){
        if(cell?.t==="s"&&dateHeader(value))dateColumns.add(c);
        // Convert only calendar serials. Leave times, amounts and numeric IDs alone.
        if(cell?.t==="n"&&cell.v>=1&&(dateColumns.has(c)||XLSX.SSF.is_date(String(cell.z||""))))
          value=String(Number(cell.v)+1462);
      }
      row.push(checkCell(value,r+1,c+1));
    }
    grid.push(row);
    if(grid.length%1000===0)await tick(grid.length,progress);
  }
  grid.shared=new Map();
  let sharedCells=0;
  for(const {s,e} of sheet["!merges"]||[]){
    if(e.c!==s.c||s.r===e.r||e.r>=grid.length)continue;
    for(let i=s.r+1;i<=e.r;i++){
      checkCells(++sharedCells);
      if(!grid[i].some(Boolean)||grid[i][s.c])continue;
      if(!grid.shared.has(i))grid.shared.set(i,new Map());
      grid.shared.get(i)!.set(s.c,grid[s.r][s.c]);
    }
  }
  return grid;
}

export async function readPortalFile(input:File|string,progress?:Progress):Promise<Grid>{
  let grid:Grid;
  if(typeof input==="string"){
    if(input.length>limits.pasteChars)throw new Error("Paste up to 5,000,000 characters, or select a report file up to 25 MB.");
    grid=await textGrid(input,progress);
  }else{
    if(input.size>limits.fileBytes)throw new Error("This file exceeds 25 MB. Split it by complete trips or remove unused columns.");
    const bytes=new Uint8Array(await input.arrayBuffer());
    if((bytes[0]===80&&bytes[1]===75)||(bytes[0]===208&&bytes[1]===207)){
      grid=await excelGrid(bytes,progress);
    }else{
      let text:string;
      try{
        const encoding=bytes[0]===255&&bytes[1]===254?"utf-16le":bytes[0]===254&&bytes[1]===255?"utf-16be":"utf-8";
        text=new TextDecoder(encoding,{fatal:true}).decode(bytes);
      }catch{throw new Error("Cannot read this report. Export it as UTF-8 CSV or an Excel workbook.");}
      if(text.includes("\0"))throw new Error("Unsupported export. Use UTF-8 CSV or Excel.");
      grid=await textGrid(text,progress);
    }
  }
  if(!grid.some(r=>r.length>=2))throw new Error("Include the complete table and column headings.");
  return grid;
}

export function dataRows(grid:Grid,index:number,map:Record<string,number>,source:Source){
  if(source==="IMP-06"){
    const missing=requiredErpFields.filter(k=>!Number.isInteger(map[k])||map[k]<0||map[k]>=grid[index].length);
    if(missing.length)throw new Error("Map the required ERP columns before importing — "+missing.map(k=>fields[source][k]).join(", "));
    if(new Set(requiredErpFields.map(k=>map[k])).size!==requiredErpFields.length)throw new Error("Use a separate source column for each required ERP field.");
  }
  if(source==="IMP-02"&&grid[index].some(h=>["SEC_FRET_AMT","NET_SEC_FRET_AMT"].includes(h.trim().toUpperCase()))&&map.vin<0)
    throw new Error("This is a TVPFret Secondary report. Choose IMP-05. Monthly Trip Details needs VIN Number.");
  if(map.trip<0||(["IMP-01","IMP-02"].includes(source)&&map.vin<0)||
    (source==="BULK"&&(map.cns<0||map.code<0))||
    (source==="IMP-06"&&(map.cns<0||map.branch<0||map.created<0))||
    (["IMP-03","IMP-04"].includes(source)&&map.primaryGrossFreight<0&&map.secondFreight<0)||source==="IMP-05"&&map.trans<0&&map.secondaryGrossFreight<0)
    throw new Error("Map Trip and the source identifiers. Monthly needs VIN, ERP needs branch, CNS number and date, TVPFret needs its freight or transporter columns.");
  const rows:Input[]=[];
  const entries=Object.entries(map).filter(([,n])=>n>=0);
  grid.forEach((row,i)=>{
    if(i<=index||!row.some(Boolean)||source==="BULK"&&row[0]==="Total"&&!row[map.trip])return;
    if(row.length>grid[index].length&&row.slice(grid[index].length).some(Boolean))throw new Error("Row "+(i+1)+" has values beyond the header. Check the header row.");
    const fields=Object.fromEntries(entries.filter(([,n])=>row[n]).map(([k,n])=>[k,row[n]]));
    const merged:string[]=[];
    if(source==="IMP-01"||source==="IMP-02")for(const [k,n] of entries){
      const shared=grid.shared?.get(i)?.get(n);
      if(shared&&k!=="vin"){fields[k]=shared;merged.push(k);}
    }
    rows.push({line:i+1,cells:row.slice(0,grid[index].length),fields,...(merged.length?{merged}:{})});
  });
  return rows;
}
