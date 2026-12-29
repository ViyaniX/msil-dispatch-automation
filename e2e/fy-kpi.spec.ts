import {expect,test} from "@playwright/test";
import {initial} from "../lib/cns-model";

test("Dashboard matches the reference for monthly and FY achievement and explains missing data separately",async({page})=>{
  const now=Date.parse("2026-12-29T05:30:00Z");
  await page.clock.setFixedTime(now);
  const user={email:"ops@example.test",username:"operator",role:"Operations",expires:now+120000};
  const state=initial();
  state.work={month:{kind:"sob",id:"month",cluster:"BID",group:"A",from:"2026-12-01",to:"2026-12-31",
    asOf:"2026-12-29",target:5000,actual:6961,approved:true,version:1,file:"test",actor:"test",at:""},fy:{kind:"sob",id:"fy",cluster:"BID",group:"A",from:"2026-04-01",to:"2026-11-30",
    asOf:"2026-11-30",target:300,actual:1387,approved:true,version:1,file:"test",actor:"test",at:""}};
  await page.route("**/api/**",route=>route.fulfill({json:route.request().url().endsWith("/session")
    ?{user,localLogin:true,setup:false}:{state,rows:[],rights:{role:user.role}}}));
  await page.goto("/");
  const cards=page.locator(".dashboard-stat");
  await expect(cards.first().locator("strong")).toHaveText("139.22%");
  await expect(cards.first().locator("small")).toHaveText("SOB Achievement % for Current Month");
  await expect(page.locator(".dashboard-summary")).toContainText("Operating Cluster Total : 2");
  await expect(page.locator(".pod-values small")).toHaveText(["BID PODs","TVPB PODs"]);
  await expect(cards.nth(4)).toContainText("No. of Delayed Trips: —");
  if(process.env.TLI_UI_CAPTURE==="1")await page.locator(".dashboard-panel").screenshot({path:"test-results/dashboard-kpis.png"});
  const tile=page.locator(".dashboard-stat").nth(1);
  const caption="Achievement % for Selected FY (till last month)";
  await expect(tile.locator("span")).toHaveText("Target vs Achievement");
  await expect(tile.locator("strong")).toHaveText("462.33%");
  await expect(tile.locator("small")).toHaveText(caption);
  if(process.env.TLI_UI_CAPTURE==="1")await tile.screenshot({path:"test-results/fy-kpi.png"});
  await page.getByRole("button",{name:"TVPB",exact:true}).click();
  await expect(page.locator(".dashboard-summary")).toContainText("Operating Cluster Total : 1");
  await expect(page.locator(".pod-values small")).toHaveText(["TVPB PODs"]);
  await expect(tile.locator("strong")).toHaveText("—");
  await expect(tile.locator("small")).toHaveText(caption);
  await tile.getByRole("button").click();
  await expect(page.getByText("Missing approved SOB for 2026-04")).toBeVisible();
});
