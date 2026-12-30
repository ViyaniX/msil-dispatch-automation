import { test, expect } from "@playwright/test";
import { mkdtempSync,readFileSync,rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { access, provisionLocal, smsAccess } from "../lib/access";

test("SMS verification, role assignment, sign out and restricted sign in",async ({page}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(10000);
  const root=mkdtempSync(join(tmpdir(),"digital-browser-"));
  const admin={email:"admin@example.test",phone:"+15555550100"};
  const provider={send:async()=>"test",verify:async (_:string,value:string)=>value==="012345"};
  let token="";
  let reads=0;
  try {
    await page.route("**/api/**",async route=>{
      const req=route.request();
      const payload=req.postDataJSON() || {};
      const {action,...input}=payload;
      const path=req.url().split("/").pop();
      if(path==="data") {
        reads++;
        return route.fulfill({json:{records:[],sob:[],audit:[]}});
      }
      const result=path==="session" && (action==="request" || action==="verify") ?
        await smsAccess(action,input,"next",{root,admin,provider}) : path==="session" ? access(action || "session",token,input,"next",root) :
        access("workspace",token,payload,"next",root);
      if(path==="session") result.body.smsReady=true;
      if(result.token!==undefined) token=result.token;
      return route.fulfill({json:result.body,status:result.status});
    });
    await page.goto("/");
    await expect(page.getByText("Send OTP")).toBeVisible();
    await expect(page.getByRole("img",{name:"Transystem",exact:true})).toHaveJSProperty("naturalWidth",1448);
    await expect(page.locator('link[rel="icon"][href="/transystem.png"]')).toHaveCount(1);
    expect(reads).toBe(0);
    await page.screenshot({path:"test-results/sign-in.png",animations:"disabled"});
    const login=async (phone:string) => {
      await page.getByLabel("Mobile number").fill(phone);
      await page.getByText("Send OTP").click();
      await page.getByLabel("One-time password").fill("012345");
      await page.getByText("Verify and sign in").click();
    };
    await login(admin.phone);
    await expect(page.getByRole("heading",{name:"CNS Productivity Dashboard",level:1,exact:true})).toBeVisible();
    expect(reads).toBe(0);
    await page.getByLabel("My account").click();
    await page.getByText("User Management").click();
    await page.getByLabel("Work email").fill("accounts@example.test");
    await page.getByLabel("Team member mobile").fill("+15555550101");
    await page.getByRole("dialog").getByRole("combobox").selectOption("Accounting");
    await page.getByRole("button",{name:"Create user"}).click();
    await expect(page.getByText("Role saved.")).toBeVisible();
    await page.getByRole("button",{name:"Edit",exact:true}).click();
    await expect(page.getByRole("dialog").getByRole("combobox")).toHaveValue("Accounting");
    await page.keyboard.press("Escape");
    await page.getByTitle("Sign out").click();
    await expect(page.getByText("Send OTP")).toBeVisible();
    const priorReads=reads;
    await login("+15555550101");
    await expect(page.getByRole("heading",{name:"CNS Productivity Dashboard",level:1,exact:true})).toBeVisible();
    await expect(page.getByTitle("Driver Training")).toHaveCount(0);
    await page.getByLabel("My account").click();
    await expect(page.getByText("User Management")).toHaveCount(0);
    expect(reads).toBe(priorReads);
  } finally { rmSync(root,{recursive:true,force:true}); }
});

test("local admin and operations user sign in with separate credentials",async ({page})=>{
  test.setTimeout(60000);
  const root=mkdtempSync(join(tmpdir(),"tli-local-"));
  const mode=process.env.TLI_LOCAL_LOGIN;
  let token="";
  try {
    process.env.TLI_LOCAL_LOGIN="password";
    provisionLocal(root);
    const passwords=Array.from(readFileSync(join(root,"local-logins.txt"),"utf8").matchAll(/Password: (\S+)/g),m=>m[1]);
    await page.route("**/api/**",async route=>{
      const req=route.request();
      const payload=req.postDataJSON() || {};
      const {action,...input}=payload;
      const path=req.url().split("/").pop();
      if(path==="data") return route.fulfill({json:{records:[],audit:[]}});
      const result=path==="session" ? access(action || "session",token,input,"next",root) :
        access("workspace",token,payload,"next",root);
      if(result.token!==undefined) token=result.token;
      return route.fulfill({json:result.body,status:result.status});
    });
    await page.goto("/");
    await expect(page.getByRole("heading",{name:"TLI MSIL Digital",exact:true})).toBeVisible();
    await expect(page.getByRole("img",{name:/Car carrier/})).toHaveJSProperty("naturalWidth",1672);
    await expect(page.getByLabel("Username")).toBeVisible();
    for(const [width,height] of [[1920,945],[1280,720],[390,844]]){
      await page.setViewportSize({width,height});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({path:"test-results/portal-"+width+".png",fullPage:true});
    }
    await page.setViewportSize({width:1280,height:720});
    for(const [i,name] of ["admin","user"].entries()) {
      await page.getByLabel("Username").fill(name);
      await page.locator('input[name="password"]').fill(passwords[i]);
      await page.getByRole("button",{name:"Sign in",exact:true}).click();
      await page.getByLabel("My account").click();
      await expect(page.getByText("User Management")).toHaveCount(i===0?1:0);
      await expect(page.getByText("Change password")).toBeVisible();
      await page.getByRole("dialog").getByText("Sign out",{exact:true}).click();
      await expect(page.getByLabel("Username")).toBeVisible();
    }
  } finally {
    if(mode===undefined) delete process.env.TLI_LOCAL_LOGIN;
    else process.env.TLI_LOCAL_LOGIN=mode;
    rmSync(root,{recursive:true,force:true});
  }
});
