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
  await button("Last 7 days").click();
  await expect(from).toHaveValue("2027-03-26");
  await expect(to).toHaveValue("2027-04-01");
  await expect(page.locator(".ops-completion")).toContainText("Required2");
  await button("TVPB").click();
  await expect(page.locator(".ops-completion")).toContainText("Required1");
  await button("CNS dashboard").click();
  await expect(button("TVPB")).toHaveAttribute("aria-pressed","true");
  await expect(button("Total CNS Requirements 1")).toBeVisible();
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
  await button("Select visible (1)").click();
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
