import {expect,test} from "@playwright/test";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {access,provisionLocal} from "../lib/access";

test("local operations menu, dedicated fleet save and persistent daily target",async({page})=>{
  const root=mkdtempSync(join(tmpdir(),"ops-local-")),mode=process.env.TLI_LOCAL_LOGIN;
  try{
    process.env.TLI_LOCAL_LOGIN="password";
    provisionLocal(root);
    const password=readFileSync(join(root,"local-logins.txt"),"utf8").match(/Password: (\S+)/)![1];
    const token=access("password","",{username:"admin",password},"next",root).token!;
    await page.route("**/api/**",route=>{
      const req=route.request(),path=req.url().split("/").pop(),body=req.postDataJSON()||{};
      if(path==="data")return route.fulfill({json:{records:[],audit:[]}});
      if(body.op==="dispatchArchive")return route.fulfill({json:{rows:[]}});
      const response=access(path==="session"?"session":"workspace",token,body,"next",root);
      return route.fulfill({json:response.body,status:response.status});
    });
    await page.setViewportSize({width:1440,height:900});
    await page.goto("/");
    await page.getByRole("button",{name:"Dedicated Fleet",exact:true}).click();
    await page.getByRole("button",{name:"Add dedicated vehicle"}).click();
    const dialog=page.getByRole("dialog",{name:"Dedicated fleet record"});
    await dialog.getByLabel("Carrier registration").fill("KA01ZZ1234");
    await dialog.getByLabel("Capacity (CBUs, optional)").fill("8");
    await dialog.getByRole("button",{name:"Save record"}).click();
    await expect(page.getByRole("table",{name:"Fleet register"})).toContainText("KA01ZZ1234");
    await page.getByRole("button",{name:"Daily Target vs Achievement",exact:true}).click();
    await page.getByRole("button",{name:"Set BID target"}).click();
    const target=page.getByRole("dialog",{name:"Internal daily target"});
    await target.getByLabel("Internal target (CBUs)").fill("15");
    await target.getByLabel("Approved plan reference").fill("Synthetic plan");
    await target.getByRole("button",{name:"Save record"}).click();
    await expect(page.getByRole("table",{name:"Internal daily plan and achievement"})).toContainText("Synthetic plan");
    await page.reload();
    await page.getByRole("button",{name:"Dedicated Fleet",exact:true}).click();
    await expect(page.getByRole("table",{name:"Fleet register"})).toContainText("KA01ZZ1234");
    for(const name of ["Pending POD","On-Time Delivery","Freight & Billing","Operations Overview"]){
      await page.getByRole("button",{name,exact:true}).click();
      await expect(page.getByRole("heading",{name,level:1})).toBeVisible();
    }
    await page.setViewportSize({width:390,height:850});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  }finally{
    if(mode===undefined)delete process.env.TLI_LOCAL_LOGIN;else process.env.TLI_LOCAL_LOGIN=mode;
    rmSync(root,{recursive:true,force:true});
  }
});
