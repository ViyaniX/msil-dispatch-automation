import {expect,test} from "@playwright/test";

test("login Motion, password feedback, mobile layout and reduced motion preserve sign-in",async({page})=>{
  test.setTimeout(90000);
  await page.emulateMedia({reducedMotion:"no-preference"});
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  let attempts=0;
  const user={username:"admin",email:"admin@example.test",role:"Admin",expires:Date.now()+3600000};
  // Only synthetic credentials are passed to the intercepted test route.
  await page.route("**/api/**",route=>{
    const req=route.request(),path=req.url().split("/").pop(),body=req.postDataJSON()||{};
    if(path==="session"){
      if(body.action==="password"){attempts++;return route.fulfill({status:401,json:{error:"Invalid username or password."}});}
      return route.fulfill({json:{user:null,setup:false,localLogin:true}});
    }
    return route.fulfill({json:{user,setup:false,localLogin:true}});
  });
  await page.addInitScript(()=>{
    const cues:string[]=[];
    Object.defineProperty(window,"__loginMotionCues",{value:cues});
    new MutationObserver(records=>{
      for(const record of records){const el=record.target as HTMLElement;if(el.dataset.motionCue)cues.push(el.dataset.motionCue);}
    }).observe(document,{subtree:true,attributes:true,attributeFilter:["data-motion-cue"]});
  });
  const cues=()=>page.evaluate(()=>(window as unknown as {__loginMotionCues:string[]}).__loginMotionCues);
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Welcome back",exact:true})).toBeVisible();
  const welcome=page.getByRole("region",{name:"TLI MSIL Digital"});
  const truck=page.locator(".carrier-vehicle");
  await expect(welcome).toHaveAttribute("data-carrier-motion","running");
  await expect.poll(()=>truck.evaluate(el=>el.getAnimations().length)).toBeGreaterThan(0);
  await expect.poll(()=>page.locator(".carrier-photo").evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const position=await truck.evaluate(el=>getComputedStyle(el).transform);
  await expect.poll(()=>truck.evaluate(el=>getComputedStyle(el).transform)).not.toBe(position);
  await expect.poll(()=>page.locator(".carrier-wheel i").evaluateAll(els=>els.every(el=>el.getAnimations().length>0))).toBe(true);
  await expect.poll(()=>page.locator(".carrier-lane span").evaluate(el=>el.getAnimations().length)).toBeGreaterThan(0);
  await page.getByRole("button",{name:"Pause truck animation"}).click();
  await expect(welcome).not.toHaveAttribute("data-carrier-motion","running");
  await expect.poll(()=>truck.evaluate(el=>el.getAnimations().length)).toBe(0);
  await expect.poll(()=>page.locator(".carrier-wheel i").evaluateAll(els=>els.every(el=>el.getAnimations().length===0))).toBe(true);
  await page.getByRole("button",{name:"Play truck animation"}).click();
  await expect(welcome).toHaveAttribute("data-carrier-motion","running");
  const password=page.getByLabel("Password",{exact:true});
  await expect(password).toHaveAttribute("type","password");
  await page.getByRole("button",{name:"Show password"}).click();
  await expect(password).toHaveAttribute("type","text");
  await page.getByRole("button",{name:"Hide password"}).click();
  await expect(password).toHaveAttribute("type","password");
  await page.getByLabel("Username").fill("synthetic-test");
  await password.fill("synthetic-password");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.getByRole("alert").getByText("Invalid username or password.")).toBeVisible();
  await expect(password).toHaveValue("");
  await expect(password).toBeFocused();
  expect(attempts).toBe(1);
  await expect.poll(cues).toContain("notice");
  await page.getByRole("button",{name:"Sign-in help"}).click();
  await expect(page.getByRole("dialog",{name:"Sign-in help"})).toContainText("assigned username");
  await expect.poll(cues).toContain("dialog");
  await page.getByRole("button",{name:"Back to sign in"}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button",{name:"Dark mode",exact:true}).click();
  await expect(page.locator(".entrance")).toHaveAttribute("data-theme","dark");
  for(const width of [320,390,768,901,1440]){
    await page.setViewportSize({width,height:850});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    await expect(page.getByRole("button",{name:"Sign in",exact:true})).toBeEnabled();
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  await expect(welcome).not.toHaveAttribute("data-carrier-motion","running");
  await expect(page.getByRole("button",{name:"Pause truck animation"})).toBeHidden();
  await expect.poll(()=>truck.evaluate(el=>el.getAnimations().length)).toBe(0);
  await expect.poll(()=>page.locator(".carrier-wheel i").evaluateAll(els=>els.every(el=>el.getAnimations().length===0))).toBe(true);
  await expect(page.locator("[data-motion-cue]")).toHaveCount(0);
  const before=(await cues()).length;
  await page.getByRole("button",{name:"Sign-in help"}).click();
  await expect(page.getByRole("dialog",{name:"Sign-in help"})).toBeVisible();
  await page.getByRole("button",{name:"Back to sign in"}).click();
  await expect(page.locator("[data-motion-cue]")).toHaveCount(0);
  expect((await cues()).length).toBe(before);
  expect(attempts).toBe(1);
  expect(errors).toEqual([]);
});

