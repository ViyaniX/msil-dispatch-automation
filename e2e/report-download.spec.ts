import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
import * as XLSX from "xlsx";
import {initial,type Job} from "../lib/cns-model";
import {reportNames} from "../lib/cns-reports";

test("report picker, KPI routing, filters and real Excel downloads agree",async({page})=>{
  test.setTimeout(180000);
  const now=Date.parse("2026-12-29T06:00:00Z");
  await page.clock.setFixedTime(now);
  const user={email:"ops@example.test",role:"Operations",expires:now+900000};
  const state=initial();
  const base:Job={
    trip:"0001",code:"1068",concern:"Primary",origin:"BID",kind:"Dealer",tvp:"",
    customer:"",consignor:"",consignee:"Demo",address:"City",load:"01",vehicle:"XX01",quantity:1,
    dealer:"Sample",city:"",group:"",primary:"",secondary:"",invoice:"2026-12-02",
    dispatch:"2026-12-02",amount:null,freightSource:"",pod:"",eligible:"",deadline:"",
    cns:"",created:"",time:"",updated:"",by:"",remarks:"",bill:"",leg:"",provisional:false,
    issues:["Missing invoice"],status:"Pending",erp:"",erpError:"",active:true,secondLoad:"",secondVehicle:"",
  };
  const done={...base,cns:"C2",created:base.dispatch,issues:[],eligible:"2026-12-02T00:00:00Z",status:"CNS Created"};
  state.jobs={a:base,b:{...done,trip:"0002",erp:"Matched",code:"1069",tvp:"TVPN"},
    c:{...done,trip:"0003",erp:"Mismatch Found",cns:"C3",code:"1070",differences:[{field:"Address",system:"A",erp:"B"}]},
    d:{...done,trip:"0004",erp:"Verification Pending",cns:"C4",origin:"TVPB",concern:"Secondary",code:"0091"},
    e:{...base,trip:"0005",dispatch:"2026-11-05"}};
  await page.route("**/api/**",route=>route.fulfill({json:route.request().url().endsWith("/session")
    ?{user,localLogin:true,setup:false}:{state:{...state,logs:[{at:new Date(now).toISOString()}]},rows:[],rights:{role:user.role}}}));
  await page.goto("/");
  const report=page.getByRole("combobox",{name:"Report",exact:true});
  const scope=page.getByRole("combobox",{name:"Scope",exact:true});
  const menu=page.getByRole("navigation",{name:"Main navigation"});
  const check=async(id:number,n:number)=>{
    await expect(report).toHaveValue(String(id));
    await expect(page.locator(".cn-register tbody tr")).toHaveCount(n);
    const download=page.waitForEvent("download");
    await page.getByRole("button",{name:"Download Excel",exact:true}).click();
    const file=await download;
    expect(file.suggestedFilename()).toBe(reportNames[id]+".xlsx");
    const book=XLSX.read(readFileSync((await file.path())!),{type:"buffer"});
    const detail=book.Sheets[book.SheetNames[id===6||id===15?1:0]];
    const rows=XLSX.utils.sheet_to_json<string[]>(detail,{header:1,defval:""});
    // Excel adds an optional totals footer outside the filterable record range.
    expect(rows.length-1-Number(rows.at(-1)?.[0]==="Total")).toBe(n);
    expect(XLSX.utils.decode_range(detail["!autofilter"]!.ref).e.r).toBe(n);
    if(id===5)expect(rows[0]).toContain("SEC_TPT_CODE");
    expect(rows[0].join(" ")).not.toMatch(/TCS/i);
    if(id!==5)expect(rows[0].join(" ")).not.toMatch(/SEC_TPT/);
    if(id===7&&n===1)expect(rows[1][rows[0].indexOf("Trip No")]).toBe("0001");
  };
  await menu.getByRole("button",{name:"CNS Productivity Dashboard"}).click();
  await page.getByRole("button",{name:"Pending CNS 1",exact:true}).click();
  await check(7,1);
  await scope.selectOption("All");await check(7,2);
  await scope.selectOption("Filtered");await check(7,1);
  for(const [id,n] of [[9,3],[12,1],[13,1],[20,1],[5,1],[3,1],[4,1],[6,1],[2,4],[15,4],[18,1],[21,3],[22,2]]){
    await report.selectOption(String(id));await check(id,n);
  }
  await menu.getByRole("button",{name:"CNS Created Data Update"}).click();
  await page.getByLabel("Search CNS",{exact:true}).fill("0001");
  await page.getByRole("button",{name:"Export",exact:true}).click();
  await expect(page.getByLabel("Search CNS",{exact:true})).toHaveValue("0001");
  await check(7,1);
  await menu.getByRole("button",{name:"CNS Email Reporting"}).click();
  for(const period of ["Monthly","Financial Year"]){
    const download=page.waitForEvent("download");
    await page.getByRole("button",{name:"Download "+period+" Excel"}).click();
    const file=await download;
    expect(file.suggestedFilename()).toBe(period==="Monthly"?"MSIL_CNS_2026-12.xlsx":"MSIL_CNS_FY_2026-2027.xlsx");
    const book=XLSX.read(readFileSync((await file.path())!),{type:"buffer"});
    for(const name of book.SheetNames.slice(1)){
      const [header]=XLSX.utils.sheet_to_json<string[]>(book.Sheets[name],{header:1});
      expect(header.slice(3,6)).toEqual(["Consignor Name","Consignee Name","Consignee Address"]);
      if(name!=="1069")expect(header.join(" ")).not.toMatch(/SEC_TPT/);
      expect(header.join(" ")).not.toMatch(/freight|amount|TCS/i);
      if(name==="1069")expect(header).toEqual(expect.arrayContaining(["SEC_TPT_CODE","SEC_TPTR_NAME"]));
    }
  }
});
