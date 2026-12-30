import {expect,test} from "@playwright/test";
import {initial} from "../lib/cns-model";

test("desktop shortcuts, report categories and motion preferences",async({page})=>{
  const user={email:"ops@example.test",username:"operator",role:"Operations",expires:Date.now()+300000};
  await page.route("**/api/**",route=>route.fulfill({json:route.request().url().endsWith("/session")
    ?{user,localLogin:true,setup:false}:{state:initial(),rows:[],rights:{role:user.role}}}));
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/");
  const rail=page.getByRole("navigation",{name:"Module shortcuts"});
  await expect(rail.getByRole("button",{name:"Go to Fleet"})).toHaveCount(0);
  const home=rail.getByRole("button",{name:"Go to Home"});
  const icon=home.locator("svg");
  await home.hover();
  await expect.poll(()=>icon.evaluate(el=>getComputedStyle(el).transform)).not.toBe("none");
  await page.emulateMedia({reducedMotion:"reduce"});
  await expect(icon).toHaveCSS("transform","none");
  await rail.getByRole("button",{name:"Go to Reports"}).click();
  const tab=page.getByRole("button",{name:"ERP verification",exact:true});
  await tab.focus();
  await page.keyboard.press("Enter");
  await expect(tab).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".cn-export select").first()).toHaveValue("12");
  if(process.env.TLI_UI_CAPTURE==="1")await page.screenshot({path:"test-results/suite-reports.png"});
  await page.getByRole("button",{name:"Toggle sidebar"}).click();
  await expect(rail).toBeHidden();
  await page.getByRole("button",{name:"Toggle sidebar"}).click();
  await expect(rail).toBeVisible();
  await home.click();
  await expect(page.getByRole("heading",{name:"CNS Productivity Dashboard",level:1,exact:true})).toBeVisible();
});
