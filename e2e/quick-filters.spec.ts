import {expect,test} from "@playwright/test";
import {initial,type Job} from "../lib/cns-model";

// Exercise the Indian calendar boundary while Chrome is still on 31 March UTC.
test("operations and CNS shortcuts keep the selected cohort and show custom dates on mobile",async({page})=>{
  const now=Date.parse("2027-03-31T20:30:00Z");
  await page.clock.setFixedTime(now);
  const user={email:"ops@example.test",username:"operator",role:"Operations",expires:now+120000};
  const state=initial();
  const example:Job={
    trip:"TEST-A",code:"1068",concern:"Primary",origin:"BID",kind:"Dealer",tvp:"",
    customer:"",consignor:"",consignee:"",address:"",load:"01",vehicle:"XX01",quantity:1,
    dealer:"Sample A",city:"",group:"",primary:"",secondary:"",invoice:"2027-03-31",
    dispatch:"2027-04-01",amount:null,freightSource:"",pod:"",eligible:"",deadline:"",
    cns:"",created:"",time:"",updated:"",by:"",remarks:"",bill:"",leg:"",provisional:false,
    issues:[],status:"Pending",erp:"",erpError:"",active:true,secondLoad:"",secondVehicle:"",
  };
  state.jobs={
    first:example,
    second:{...example,trip:"TEST-B",dealer:"Sample B",origin:"TVPB",concern:"Secondary",code:"TVPB",dispatch:"2027-03-26"},
    third:{...example,trip:"TEST-C",dealer:"Sample C",invoice:"2027-03-25",dispatch:"2027-03-25"},
  };
  await page.route("**/api/**",route=>route.fulfill({json:route.request().url().endsWith("/session")
    ?{user,localLogin:true,setup:false}:{state,rows:[],rights:{role:user.role}}}));
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/");
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const from=page.getByLabel("From",{exact:true});
  const to=page.getByLabel("To",{exact:true});
  await expect(from).toHaveValue("2027-04-01");
  await expect(page.locator(".periods [aria-pressed=true]")).toHaveCount(1);
  const year=page.getByLabel("Dashboard financial year");
  await expect(year).toHaveValue("2027");
  await expect(page.locator(".dashboard-stat")).toHaveCount(9);
  await expect(page.locator(".overview")).not.toContainText(/Freight|Immediate Action|GPS|Driver Trainings|Invoice to Exit|50 km/i);
  await year.selectOption("2026");
  await expect(from).toHaveValue("2026-04-01");
  await expect(to).toHaveValue("2027-03-31");
  await expect(page.locator(".ops-completion")).toContainText("Required2");
  await year.selectOption("2027");
  await button("Last 7 days").click();
  await expect(year).toHaveValue("");
  await expect(from).toHaveValue("2027-03-26");
  await expect(to).toHaveValue("2027-04-01");
  await expect(page.locator(".ops-completion")).toContainText("Required2");
  await button("TVPB").click();
  await expect(page.locator(".ops-completion")).toContainText("Required1");
  await button("CNS dashboard").click();
  await expect(button("TVPB")).toHaveAttribute("aria-pressed","true");
  await expect(button("Total CNS Requirements 1")).toBeVisible();
  await expect(button("On hold 1")).toHaveAttribute("aria-pressed","true");
  await button("ERP 0").click();
  await expect(page.getByText("No work in this queue")).toBeVisible();
  await button("On hold 1").click();
  await expect(button("Pending eligibility")).toBeVisible();
  await page.setViewportSize({width:1280,height:800});
  const hintFits=await page.getByLabel("Search CNS",{exact:true}).evaluate((input:HTMLInputElement)=>{
    const style=getComputedStyle(input);
    const ctx=document.createElement("canvas").getContext("2d")!;
    ctx.font=style.font;
    return ctx.measureText(input.placeholder).width<=input.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
  });
  expect(hintFits).toBe(true);
  if(process.env.TLI_UI_CAPTURE==="1")await page.screenshot({path:"test-results/filtered-dashboard.png"});
  await button("All origins").click();
  await expect(button("Total CNS Requirements 2")).toBeVisible();
  await button("Clear filters").click();
  await expect(button("Total CNS Requirements 3")).toBeVisible();
  await button("Filters").click();
  await page.getByLabel("Filter field").selectOption("Dealer Name");
  await page.getByLabel("Find values").fill("Sample B");
  await expect(page.getByRole("button",{name:/Select visible/})).toHaveCount(0);
  await page.getByRole("checkbox",{name:"Sample B",exact:true}).check();
  await button("Done").click();
  await expect(button("Total CNS Requirements 1")).toBeVisible();
  await button("Remove Dealer Name Sample B").click();
  await button("This month").click();
  await expect(to).toHaveValue("2027-04-30");
  await page.setViewportSize({width:360,height:800});
  await expect(from).toBeHidden();
  await page.locator(".range-toggle").click();
  await expect(from).toBeVisible();
  await from.fill("2027-03-25");
  await expect(button("Total CNS Requirements 3")).toBeVisible();
  await button("Dark mode").click();
  await expect(page.locator(".shell")).toHaveAttribute("data-theme","dark");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(361);
  await page.setViewportSize({width:1440,height:900});
  await button("Pending POD").click();
  await expect(page.getByText(/POD ageing covers all dispatch periods/)).toBeVisible();
  await expect(from).toHaveCount(0);
});

test("Admin can save Bcc and see it again without submitting mail",async({page})=>{
  const user={email:"admin@example.test",role:"Admin",expires:Date.now()+120000};
  const config={enabled:false,ready:false,version:0,to:"billing@example.test",cc:"",bcc:"",subject:"Test",status:""};
  let sends=0;
  await page.route("**/api/**",route=>{
    const command=route.request().postDataJSON()??{};
    if(command.op==="outlookSend")sends++;
    if(command.op==="outlookSave"){config.bcc=command.bcc;config.version++;}
    return route.fulfill({json:route.request().url().endsWith("/session")?{user,localLogin:true,setup:false}:
      command.op?.startsWith("outlook")?config:{state:initial(),rows:[],rights:{role:user.role}}});
  });
  page.on("dialog",dialog=>dialog.accept());
  await page.goto("/");
  const mail=page.getByRole("button",{name:"CNS Email Reporting",exact:true});
  await mail.click();
  await page.getByLabel("Bcc",{exact:true}).fill("audit@example.test");
  await page.getByRole("button",{name:"Save Outlook settings"}).click();
  await expect(page.getByText(/Outlook settings saved/)).toBeVisible();
  await page.reload();
  await mail.click();
  await expect(page.getByLabel("Bcc",{exact:true})).toHaveValue("audit@example.test");
  expect(sends).toBe(0);
});
