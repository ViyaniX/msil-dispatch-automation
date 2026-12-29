import {expect,test} from "@playwright/test";
import {initial} from "../lib/cns-model";

test("second Dashboard KPI matches the FY reference and explains missing data separately",async({page})=>{
  const now=Date.parse("2026-12-29T05:30:00Z");
  await page.clock.setFixedTime(now);
  const user={email:"ops@example.test",username:"operator",role:"Operations",expires:now+120000};
  const state=initial();
  state.work={fy:{kind:"sob",id:"fy",cluster:"BID",group:"A",from:"2026-04-01",to:"2026-11-30",
    asOf:"2026-11-30",target:300,actual:1387,approved:true,version:1,file:"test",actor:"test",at:""}};
  await page.route("**/api/**",route=>route.fulfill({json:route.request().url().endsWith("/session")
    ?{user,localLogin:true,setup:false}:{state,rows:[],rights:{role:user.role}}}));
  await page.goto("/");
  const tile=page.locator(".dashboard-stat").nth(1);
  const caption="Achievement % for Selected FY (till last month)";
  await expect(tile.locator("span")).toHaveText("Target vs Achievement");
  await expect(tile.locator("strong")).toHaveText("462.33%");
  await expect(tile.locator("small")).toHaveText(caption);
  if(process.env.TLI_UI_CAPTURE==="1")await tile.screenshot({path:"test-results/fy-kpi.png"});
  await page.getByRole("button",{name:"TVPB",exact:true}).click();
  await expect(tile.locator("strong")).toHaveText("—");
  await expect(tile.locator("small")).toHaveText(caption);
  await tile.getByRole("button").click();
  await expect(page.getByText("Missing approved SOB for 2026-04")).toBeVisible();
});
