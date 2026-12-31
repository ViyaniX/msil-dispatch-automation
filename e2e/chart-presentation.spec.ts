import {test,expect} from "@playwright/test";
import {initial,type Job} from "../lib/cns-model";
import type {Snapshot} from "../lib/monthly";

test("enhanced charts paint on desktop and mobile without changing official values",async({page})=>{
  test.setTimeout(90000);
  await page.clock.setFixedTime(new Date("2026-12-31T08:00:00+05:30"));
  const snapshot=(month:string,origin:string,target:number,actual:number):Snapshot=>({
    kind:"sob",id:origin+month,cluster:origin,group:"ALL",from:month+"-01",to:month+"-28",asOf:month+"-28",
    target,actual,file:"synthetic.csv",actor:"test",at:month+"-28T00:00:00Z",version:1,approved:true,scope:"origin"
  });
  const reports=[snapshot("2026-04","BID",300,420),snapshot("2026-04","TVPB",200,180),snapshot("2026-05","BID",250,150),snapshot("2026-05","TVPB",0,50)];
  const job:Job={trip:"TEST1",code:"1068",concern:"Primary",origin:"BID",kind:"Dealer",tvp:"",customer:"TEST",consignor:"Synthetic",consignee:"Synthetic",address:"Synthetic",load:"TEST1",vehicle:"TEST1",quantity:1,dealer:"Synthetic",city:"Synthetic",group:"GUJ",primary:"TLI",secondary:"",invoice:"2026-12-30",dispatch:"2026-12-30",amount:100,freightSource:"test",pod:"",eligible:"2026-12-30",deadline:"2026-12-31",cns:"TEST-CNS",created:"2026-12-30",time:"",updated:"",by:"test",remarks:"",bill:"",leg:"",provisional:false,issues:[],status:"CNS Created",erp:"Matched",erpError:"",active:true,secondLoad:"",secondVehicle:""};
  const state={...initial(),jobs:{"TEST1":job},work:Object.fromEntries(reports.map(r=>[r.id,r]))};
  const user={username:"admin",email:"admin@example.test",role:"Admin",expires:Date.now()+3600000};
  const rights={role:"Admin",actor:"synthetic-chart",create:true,update:true};
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/api/**",async route=>{
    const req=route.request(),path=req.url().split("/").pop(),body=req.postDataJSON()||{};
    if(path==="session")return route.fulfill({json:{user,setup:false,localLogin:true}});
    if(path==="data")return route.fulfill({json:{records:[],audit:[]}});
    if(body.op==="recordedActivity"||body.op==="creationActivity")return route.fulfill({json:[]});
    return route.fulfill({json:{state,rights}});
  });
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"CNS Productivity Dashboard",exact:true})).toBeVisible();
  await expect(page.locator(".chartjs-activity")).toHaveAttribute("data-chart-state","ready");
  await expect(page.locator(".chartjs-movement")).toHaveAttribute("data-chart-state","ready");
  await expect(page.locator(".chartjs-ring")).toHaveAttribute("data-chart-state","ready");
  await expect(page.locator(".chartjs-erp")).toHaveAttribute("data-chart-state","ready");
  await page.getByRole("button",{name:"Target vs Achievement",exact:true}).click();
  await expect(page.locator(".sob-kpis")).toContainText("750");
  await expect(page.locator(".sob-kpis")).toContainText("800");
  await expect(page.locator(".chartjs-sob")).toHaveAttribute("data-chart-state","ready");
  await expect(page.locator(".chartjs-sob-movement")).toHaveAttribute("data-chart-state","ready");
  const chart=page.locator(".chartjs-sob canvas");
  // A successful chart status must correspond to a genuinely painted canvas.
  const painted=async()=>expect.poll(()=>chart.evaluate((el:HTMLCanvasElement)=>{
    const ctx=el.getContext("2d");return !!ctx&&ctx.getImageData(0,0,el.width,el.height).data.some((n,i)=>i%4===3&&n>0);
  })).toBe(true);
  await painted();
  for(const mode of ["Achievement %","Variance","Volume"]){
    await page.getByRole("button",{name:mode,exact:true}).click();
    await expect(page.locator(".chartjs-sob")).toHaveAttribute("data-chart-state","ready");
    await painted();
  }
  await page.getByRole("button",{name:/Apr 2026: target/}).click();
  await expect(page.locator(".sob-kpis")).toContainText("500");
  await expect(page.locator(".sob-kpis")).toContainText("600");
  await page.getByRole("button",{name:"Dark mode",exact:true}).click();
  await expect(page.locator(".shell")).toHaveAttribute("data-theme","dark");
  await painted();
  await page.setViewportSize({width:390,height:850});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await expect(page.locator(".chartjs-sob")).toHaveAttribute("data-chart-state","ready");
  await expect(page.locator(".sob-kpis .sob-metric")).toHaveCount(4);
  await painted();
  expect(errors).toEqual([]);
});
