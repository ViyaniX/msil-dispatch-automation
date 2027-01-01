import {expect,test} from "@playwright/test";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {access,provisionLocal} from "../lib/access";

test("responsive workspace, mobile shortcuts and accessible drawer",async({page})=>{
  const root=mkdtempSync(join(tmpdir(),"responsive-cns-")),mode=process.env.TLI_LOCAL_LOGIN;
  try{
    process.env.TLI_LOCAL_LOGIN="password";
    provisionLocal(root);
    const password=readFileSync(join(root,"local-logins.txt"),"utf8").match(/Password: (\S+)/)![1];
    const token=access("password","",{username:"admin",password},"next",root).token!;
    await page.route("**/api/**",route=>{
      const req=route.request(),path=req.url().split("/").pop();
      if(req.postDataJSON()?.op==="dispatchArchive")return route.fulfill({json:{rows:[]}});
      if(path==="data")return route.fulfill({json:{records:[],audit:[]}});
      const response=access(path==="session"?"session":"workspace",token,req.postDataJSON()||{},"next",root);
      return route.fulfill({json:response.body,status:response.status});
    });
    await page.setViewportSize({width:390,height:850});
    await page.goto("/");
    await expect(page.getByRole("heading",{name:"CNS Productivity Dashboard",level:1,exact:true})).toBeVisible();
    await expect(page.getByLabel("Dashboard month")).toBeVisible();
    await page.getByRole("button",{name:"My account"}).click();
    const account=page.getByRole("dialog",{name:"My account"});
    await expect(account).toBeVisible();
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:600});
      const box=await account.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x+box!.width).toBeLessThanOrEqual(width+1);
      expect(box!.height).toBeLessThanOrEqual(600);
      await expect(account.getByRole("button",{name:"Close",exact:true})).toBeVisible();
      const body=account.locator(".dialog-body");
      expect(await body.evaluate(el=>getComputedStyle(el).overflowY)).toBe("auto");
      await body.evaluate(el=>{el.scrollTop=el.scrollHeight;});
      await expect(account.getByRole("button",{name:"Close",exact:true})).toBeInViewport();
    }
    await page.setViewportSize({width:390,height:850});
    const density=page.getByRole("switch",{name:"Compact tables"});
    await density.click();
    await expect(page.locator(".shell")).toHaveAttribute("data-density","compact");
    await density.click();
    await account.getByText("User Management",{exact:true}).click();
    const accessPanel=account.getByRole("region",{name:"Feature access"});
    await expect(accessPanel.getByRole("switch")).toHaveCount(5);
    const exportSwitch=accessPanel.getByRole("switch",{name:"Download and print reports"});
    await expect(exportSwitch).not.toBeChecked();
    await exportSwitch.check();
    await accessPanel.getByRole("button",{name:"Save feature access"}).click();
    await expect(accessPanel.getByRole("status")).toHaveText("Feature permissions saved.");
    await expect(exportSwitch).toBeChecked();
    await exportSwitch.uncheck();
    await accessPanel.getByRole("button",{name:"Save feature access"}).click();
    await expect(accessPanel.getByRole("status")).toHaveText("Feature permissions saved.");
    await expect(exportSwitch).not.toBeChecked();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+k");
    const finder=page.getByLabel("Search pages");
    await expect(page.getByRole("listbox",{name:"Pages"}).getByRole("option")).toHaveCount(6);
    await expect(page.getByRole("option",{name:"Dispatch Data"})).toHaveCount(0);
    await expect(page.getByRole("option",{name:"Target vs Achievement"})).toHaveCount(0);
    await finder.fill("fleet");
    await expect(page.getByRole("listbox",{name:"Pages"}).getByRole("option")).toHaveCount(0);
    await finder.fill("CNS");
    await finder.press("ArrowDown");
    await expect(finder).toHaveAttribute("aria-activedescendant","finder-2");
    await finder.fill("data created");
    await expect(page.getByRole("option",{name:"CNS Created Data Update"})).toHaveCount(1);
    await finder.press("Escape");
    const quick=page.getByRole("navigation",{name:"Quick navigation"});
    await expect(quick).toBeVisible();
    await expect(quick.getByRole("button",{name:"Dashboard",exact:true})).toHaveAttribute("aria-current","page");
    await quick.getByRole("button",{name:"CNS Update",exact:true}).click();
    await expect(page.getByRole("heading",{name:"CNS Created Data Update",level:1})).toBeVisible();
    await quick.getByRole("button",{name:"Reports",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Reports & Export",level:1})).toBeVisible();
    await page.getByRole("button",{name:"Columns",exact:true}).click();
    const picker=page.locator("#cn-column-fields");
    await picker.getByLabel("Find a column").fill("Trip No");
    await expect(picker.locator(".cn-fields").first().getByText("Trip No",{exact:true})).toBeVisible();
    await picker.getByRole("button",{name:"Done"}).click();
    await expect(picker).toHaveCount(0);
    const opener=quick.getByRole("button",{name:"Open CNS menu"});
    await opener.click();
    await expect(page.getByRole("dialog",{name:"Workspace navigation"})).toBeVisible();
    await expect(page.locator(".stage")).toHaveAttribute("inert","");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog",{name:"Workspace navigation"})).toHaveCount(0);
    await expect(opener).toBeFocused();
    await quick.getByRole("button",{name:"Dashboard",exact:true}).click();
    for(const width of [320,360,390,740,768,1000,1024,1440,1920]){
      await page.setViewportSize({width,height:850});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      if(width<=740)await expect(quick).toBeVisible();
      else await expect(quick).toBeHidden();
    }
    await page.setViewportSize({width:390,height:850});
    await opener.click();
    await expect(page.getByRole("dialog",{name:"Workspace navigation"})).toBeVisible();
    await page.setViewportSize({width:1280,height:850});
    await expect(page.locator(".stage")).not.toHaveAttribute("inert","");
    await expect(page.getByRole("navigation",{name:"Main navigation"})).toBeVisible();
  }finally{
    if(mode===undefined)delete process.env.TLI_LOCAL_LOGIN;else process.env.TLI_LOCAL_LOGIN=mode;
    rmSync(root,{recursive:true,force:true});
  }
});

test("password access fits phones and desktops without sending credentials",async({page})=>{
  await page.route("**/api/session",route=>route.fulfill({json:{user:null,localLogin:true,setup:false}}));
  await page.goto("/");
  const password=page.getByLabel("Password",{exact:true});
  await expect(password).toHaveAttribute("type","password");
  await page.getByRole("button",{name:"Show password"}).click();
  await expect(password).toHaveAttribute("type","text");
  await page.getByRole("button",{name:"Hide password"}).click();
  await expect(password).toHaveAttribute("type","password");
  const help=page.getByRole("button",{name:"Sign-in help"});
  for(const width of [320,390,768,900,901,1280,1920]){
    await page.setViewportSize({width,height:800});
    await expect(page.getByRole("button",{name:"Sign in",exact:true})).toBeEnabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    if([320,390,1280].includes(width)){
      await help.click();
      const dialog=page.getByRole("dialog",{name:"Sign-in help"});
      await expect(dialog).toBeVisible();
      const box=await dialog.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x+box!.width).toBeLessThanOrEqual(width+1);
      await expect(dialog.getByRole("heading",{name:"Sign-in help"})).toBeInViewport();
      await expect(dialog.getByRole("button",{name:"Back to sign in"})).toBeInViewport();
      await dialog.getByRole("button",{name:"Close",exact:true}).click();
      await expect(dialog).toHaveCount(0);
    }
  }
});

