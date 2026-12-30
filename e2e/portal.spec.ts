import { expect, test } from "@playwright/test";
import { initial } from "../lib/cns-model";

const signedOut={user:null,setup:false,localLogin:true};
const account={email:"operator@example.test",username:"operator",role:"Operations"};

test("sign-in retries the service, protects failed passwords and respects the chosen theme",async({page})=>{
  let checking=true;
  await page.route("**/api/session",route=>{
    if(checking)return route.fulfill({status:503,json:{error:"Sign-in is temporarily unavailable."}});
    return route.request().method()==="GET"?route.fulfill({json:signedOut}):
      route.fulfill({status:401,json:{error:"Check your username and password."}});
  });
  await page.goto("/");
  await expect(page.locator(".login").getByRole("alert")).toContainText("unavailable");
  await expect(page.getByLabel("Mobile number")).toHaveCount(0);
  checking=false;
  await page.getByRole("button",{name:"Retry"}).click();
  await page.getByLabel("Username").fill("example");
  await page.getByRole("button",{name:"Sign-in help"}).click();
  await expect(page.getByRole("dialog")).toContainText("administrator");
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Dark mode"}).click();
  await page.reload();
  await expect(page.locator(".entrance")).toHaveAttribute("data-theme","dark");
  await page.getByLabel("Username").fill("example");
  const password=page.getByLabel("Password",{exact:true});
  await password.fill("synthetic test input");
  await page.getByRole("button",{name:"Show password"}).click();
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.locator(".login").getByRole("alert")).toContainText("Check your username");
  await expect(password).toHaveValue("");
  await expect(password).toHaveAttribute("type","password");
  await expect(password).toBeFocused();
  await expect(page.getByLabel("Username")).toHaveValue("example");
  expect(page.url()).not.toContain("?");
});

test("signing out clears the shared local workspace across tabs",async({page,context})=>{
  const user={...account,expires:Date.now()+120000};
  let signedIn=true;
  await context.route("**/api/**",route=>{
    if(route.request().postDataJSON()?.action==="logout")signedIn=false;
    return route.fulfill({json:route.request().url().endsWith("/session")?
      {...signedOut,user:signedIn?user:null}:{state:initial(),rows:[],rights:{role:user.role}}});
  });
  const other=await context.newPage();
  for(const tab of [page,other]){
    await tab.goto("/");
    await expect(tab.getByRole("heading",{name:"CNS Productivity Dashboard",level:1,exact:true})).toBeVisible();
  }
  await page.getByTitle("Sign out").click();
  for(const tab of [page,other]){
    await expect(tab.getByLabel("Username")).toBeVisible();
    await expect(tab.locator("#portal-content")).toHaveCount(0);
  }
});

test("a rejected workspace request ends the session even for a non-JSON response",async({page})=>{
  const user={...account,expires:Date.now()+120000};
  await page.route("**/api/session",route=>route.fulfill({json:{...signedOut,user}}));
  await page.route("**/api/workspace",route=>route.fulfill({status:401,body:"Unauthorized"}));
  await page.goto("/");
  await expect(page.locator(".login").getByRole("alert")).toContainText("session ended");
  await expect(page.getByLabel("Username")).toBeVisible();
  await expect(page.locator("#portal-content")).toHaveCount(0);
});

test("module navigation, tables and filters fit small and large viewports",async({page})=>{
  test.setTimeout(90000);
  const user={...account,role:"Admin",expires:Date.now()+120000};
  const workspace={state:initial(),rights:{role:user.role,create:true,update:true},rows:[]};
  await page.route("**/api/**",route=>{
    const body=route.request().postDataJSON()??{};
    if(body.op==="outlookRead")return route.fulfill({json:{enabled:false,ready:false,to:"",cc:"",subject:"Synthetic subject",status:""}});
    return route.fulfill({json:route.request().url().endsWith("/session")?{...signedOut,user}:workspace});
  });
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"CNS Productivity Dashboard",level:1,exact:true})).toBeVisible();
  const menu=page.getByRole("navigation",{name:"Main navigation"});
  const modules=await menu.locator("button[title]:not([aria-expanded])").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("title")!));
  expect(modules).toEqual(["CNS Productivity Dashboard","CNS Created Data Update","Mismatch Report",
    "Reports & Export","CNS Email Reporting","CNS Data Import","Dispatch Data"]);
  await expect(menu.getByRole("group")).toHaveCount(1);
  for(const name of modules){
    await page.setViewportSize({width:1440,height:900});
    await menu.getByRole("button",{name,exact:true}).click();
    await expect(page.getByRole("heading",{level:1,name,exact:true})).toBeVisible();
    for(const width of [1440,1024,768,390,320]){
      await page.setViewportSize({width,height:900});
      if(process.env.TLI_UI_CAPTURE==="1" && [1440,390].includes(width)){
        await page.screenshot({path:"test-results/ui-"+modules.indexOf(name)+"-"+width+".png"});
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),name+" at "+width).toBeLessThanOrEqual(width+1);
    }
  }
  expect(errors).toEqual([]);
});
