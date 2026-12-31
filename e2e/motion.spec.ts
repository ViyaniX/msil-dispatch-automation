import {test,expect} from "@playwright/test";
import {initial} from "../lib/cns-model";

test("Motion cues are responsive, preserve navigation and honor reduced motion",async({page})=>{
  test.setTimeout(90000);
  await page.emulateMedia({reducedMotion:"no-preference"});
  const user={username:"admin",email:"admin@example.test",role:"Admin",expires:Date.now()+3600000};
  const rights={role:"Admin",actor:"synthetic-motion",create:true,update:true};
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/api/**",route=>{
    const request=route.request(),path=request.url().split("/").pop(),body=request.postDataJSON()||{};
    if(path==="session")return route.fulfill({json:{user,setup:false,localLogin:true}});
    if(path==="data")return route.fulfill({json:{records:[],audit:[]}});
    if(body.op==="recordedActivity"||body.op==="creationActivity")return route.fulfill({json:[]});
    return route.fulfill({json:{state:{...initial(),work:{}},rights}});
  });
  await page.addInitScript(()=>{
    const cues:string[]=[];
    Object.defineProperty(window,"__motionTestCues",{value:cues});
    new MutationObserver(records=>{
      for(const record of records){
        const el=record.target as HTMLElement;
        if(el.dataset.motionCue)cues.push(el.dataset.motionCue);
      }
    }).observe(document,{subtree:true,attributes:true,attributeFilter:["data-motion-cue"]});
  });
  const cues=()=>page.evaluate(()=>(window as unknown as {__motionTestCues:string[]}).__motionTestCues);
  await page.setViewportSize({width:1440,height:850});
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"CNS Productivity Dashboard",exact:true})).toBeVisible();
  // The runtime is lazy; give it a chance to load without delaying first paint.
  await expect(page.locator(".chartjs-activity")).toHaveAttribute("data-chart-state","ready");
  await page.getByRole("button",{name:"Target vs Achievement",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Monthly performance trend"})).toBeVisible();
  await expect(page.locator(".chartjs-sob")).toHaveAttribute("data-chart-state","ready");
  await page.getByRole("button",{name:"Achievement %",exact:true}).click();
  await expect.poll(cues).toContain("chart");
  await expect(page.getByRole("button",{name:"Achievement %",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"My account",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"My account"})).toBeVisible();
  await expect.poll(cues).toContain("dialog");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog",{name:"My account"})).toHaveCount(0);
  await page.setViewportSize({width:390,height:850});
  const opener=page.getByRole("button",{name:"Open CNS menu"});
  await opener.click();
  await expect(page.getByRole("dialog",{name:"Workspace navigation"})).toBeVisible();
  await expect.poll(cues).toContain("drawer");
  await expect(page.locator(".stage")).toHaveAttribute("inert","");
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await expect(page.locator(".stage")).not.toHaveAttribute("inert","");
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  // Enabling reduced motion also terminates in-flight cues. No subsequent cue
  // should start when changing a page, opening a dialog or changing chart mode.
  await page.emulateMedia({reducedMotion:"reduce"});
  await expect(page.locator("[data-motion-cue]")).toHaveCount(0);
  const before=(await cues()).length;
  await opener.click();await expect(page.getByRole("dialog",{name:"Workspace navigation"})).toBeVisible();
  await page.getByRole("button",{name:"CNS Productivity Dashboard",exact:true}).click();
  await expect(page.getByRole("heading",{name:"CNS Productivity Dashboard",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"My account",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"My account"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-motion-cue]")).toHaveCount(0);
  expect((await cues()).length).toBe(before);
  expect(errors).toEqual([]);
});
