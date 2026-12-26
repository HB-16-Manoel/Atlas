/** Isolated desktop browser regression: builds against a local mock API; never contacts Supabase. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { setTimeout as pause } from "node:timers/promises";
import { chromium } from "playwright";

const origin = "http://127.0.0.1:3010";
const api = "http://127.0.0.1:3011";
const otherId = "99999999-9999-4999-8999-999999999999";
let activeUserId;
const userId = "11111111-1111-4111-8111-111111111111";
const today = new Intl.DateTimeFormat("sv-SE").format(new Date());
const now = new Date().toISOString();
const user = {
  id: userId,
  aud: "authenticated",
  role: "authenticated",
  email: "desktop-test@example.invalid",
  app_metadata: {},
  user_metadata: {},
  created_at: now,
};
const jwt = `${Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: userId, aud: "authenticated", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.isolated-test`;
const session = {
  access_token: jwt,
  refresh_token: "isolated-test",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user,
};
const tables = {
  tasks: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      user_id: userId,
      title: "Existing task",
      task_date: today,
      position: 0,
      carry_over: false,
      completed_at: null,
      revision: 1,
      created_at: now,
      deleted_at: null,
    },
  ],
  habits: [
    {
      id: "33333333-3333-4333-8333-333333333333",
      user_id: userId,
      name: "Existing habit",
      started_on: today,
      position: 0,
      revision: 1,
      created_at: now,
      deleted_at: null,
    },
  ],
  habit_completions: [],
  events: [],
  journal_entries: [],
  task_activity: [],
  quick_notes: [],
  goals: [],
  goal_categories: [],
  goal_milestones: [],
  goal_task_links: [],
  goal_habit_links: [],
};
let failSave = false;
const requests = [];
const matches = (row, params) =>
  [...params].every(([key, filter]) => {
    if (filter.startsWith("eq.")) return String(row[key]) === filter.slice(3);
    if (filter === "is.null") return row[key] == null;
    return true;
  });
const server = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader(
    "Access-Control-Allow-Headers",
    req.headers["access-control-request-headers"] ||
      "authorization,apikey,content-type,x-client-info,prefer,accept-profile,content-profile,x-supabase-api-version",
  );
  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET,POST,PATCH,DELETE,OPTIONS",
  );
  res.setHeader("Content-Type", "application/json");
  if (req.method === "OPTIONS") {
    res.end();
    return;
  }
  const url = new URL(req.url, api);
  if (url.pathname === "/auth/v1/user") {
    res.end(JSON.stringify({ ...user, id: activeUserId ?? userId }));
    return;
  }
  if (url.pathname === "/auth/v1/token") {
    const id = activeUserId ?? userId;
    const token = jwt.replace(jwt.split(".")[1], Buffer.from(JSON.stringify({ sub: id, aud: "authenticated", exp: session.expires_at })).toString("base64url"));
    res.end(JSON.stringify({ ...session, access_token: token, user: { ...user, id } }));
    return;
  }
  const name = url.pathname.split("/").at(-1);
  if (!(name in tables)) {
    res.statusCode = 404;
    res.end(JSON.stringify({ message: "Unexpected mock endpoint" }));
    return;
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  const input = body ? JSON.parse(body) : null;
  requests.push({
    method: req.method,
    table: name,
    params: Object.fromEntries(url.searchParams),
    input,
  });
  if (failSave && req.method !== "GET") {
    failSave = false;
    res.statusCode = 503;
    res.end(JSON.stringify({ message: "Test save unavailable" }));
    return;
  }
  let rows = tables[name].filter((row) => matches(row, url.searchParams));
  if(name==="habit_completions" && req.method==="GET"){
    const offset=Number(url.searchParams.get("offset") ?? 0);
    const total=rows.length;
    rows=rows.slice(offset,offset+Number(url.searchParams.get("limit") ?? 1000));
    res.setHeader("Access-Control-Expose-Headers","Content-Range");
    res.setHeader("Content-Range",rows.length ? `${offset}-${offset+rows.length-1}/${total}` : "*/0");
  }
  if (req.method === "POST") {
    rows = (Array.isArray(input) ? input : [input]).map((row) => ({
      created_at: now,
      revision: 1,
      deleted_at: null,
      completed_at: null,
      ...row,
    }));
    tables[name].push(...rows);
  } else if (req.method === "PATCH") {
    for (const row of rows)
      Object.assign(row, input, { revision: row.revision + 1 });
  } else if (req.method === "DELETE") {
    if(name==="goal_categories") for(const goal of tables.goals) {
      if(rows.some(c=>goal.category_id===c.id)) {goal.category_id=null;goal.revision++}
    }
    tables[name] = tables[name].filter((row) => !rows.includes(row));
  }
  res.end(JSON.stringify(rows));
});
await new Promise((resolve) => server.listen(3011, "127.0.0.1", resolve));
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: api,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_isolated_test",
};
let app;
let browser;
let page;
try {
  if (!process.env.ATLAS_SKIP_TEST_BUILD) {
    const build = spawnSync(
      process.execPath,
      ["node_modules/next/dist/bin/next", "build"],
      { env, stdio: "inherit" },
    );
    assert.equal(build.status, 0, "test production build failed");
  }
  app = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-p",
      "3010",
      "-H",
      "127.0.0.1",
    ],
    { env, stdio: "pipe" },
  );
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    await pause(100);
  }
  browser = await chromium.launch({
    headless: true,
    ...(process.env.ATLAS_CHROMIUM_EXECUTABLE
      ? {
          executablePath: process.env.ATLAS_CHROMIUM_EXECUTABLE,
          args: [
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--disable-gpu",
            "--disable-software-rasterizer",
            "--no-zygote",
            "--single-process",
          ],
        }
      : {}),
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    hasTouch: true,
  });
  page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("console", (message) => {
    if (message.type() === "error") console.error("Browser:", message.text());
  });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(`${origin}/versions/1.0.0`);
  await page.getByText("Sign in to open saved versions.").waitFor();
  await page.goto(`${origin}/standby`);
  await page.getByRole("heading", { name: "Atlas Standby" }).waitFor();
  assert.equal(await page.getByRole("checkbox").count(), 0);
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.locator('input[type="password"]').fill("Isolated-test-password");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.waitForURL(`${origin}/`);
  assert.equal(
    new URL(page.url()).origin,
    origin,
    "password login stays on the same origin",
  );
  console.log(
    "PASS: email/password login and authenticated data initialization",
  );
  // Ordinary work remains the denominator even with a scored hydration target.
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await page.getByRole("button",{name:"+ Add habit",exact:true}).click();
  const bonusForm=page.getByPlaceholder("Add a habit").locator("..");
  await page.getByPlaceholder("Add a habit").fill("Bonus water");
  await bonusForm.getByText("More options",{exact:true}).click();
  await bonusForm.getByRole("switch",{name:"Hydration tracker"}).click();
  const toggle=bonusForm.getByRole("switch",{name:"Hydration bonus",exact:true});
  assert.equal(await toggle.getAttribute("aria-checked"),"false");
  await toggle.click();
  if(process.env.ATLAS_TEST_SCREENSHOTS) await toggle.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/hydration-bonus-switch.png"});
  await page.getByRole("button",{name:"Add",exact:true}).click();
  const bonusRow=page.getByRole("region",{name:"Bonus water amount tracking"});
  await bonusRow.getByRole("button",{name:"Log",exact:true}).click();
  const logAmount=async amount=>{
    await bonusRow.getByRole("button",{name:"Custom amount",exact:true}).click();
    await bonusRow.getByLabel("Amount (mL)",{exact:true}).fill(String(amount));
    await bonusRow.getByRole("button",{name:"Log amount",exact:true}).click();
  };
  await logAmount(1000);
  assert.equal(await page.getByText("+25 hydration",{exact:true}).count(),0);
  await logAmount(1600);
  await page.getByText("+25 hydration",{exact:true}).waitFor();
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/hydration-bonus-earned.png",fullPage:true});
  for(let i=0;i<30 && !tables.habits.find(h=>h.name==="Bonus water")?.drink_entries?.length;i++)await pause(100);
  await page.reload();
  await page.getByText("+25 hydration",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Progress",exact:true}).click();
  await page.getByRole("button",{name:today+" · Daily Score 25/100",exact:true}).waitFor();
  await page.getByRole("button",{name:"Journal",exact:true}).click();
  await page.getByText("+25 hydration",{exact:true}).filter({visible:true}).waitFor();
  await page.goto(`${origin}/standby`);
  await page.getByText(/\+25 hydration/).waitFor();
  await page.goto(origin);
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await bonusRow.getByRole("button",{name:"Log",exact:true}).click();
  await bonusRow.getByRole("button",{name:"Remove 1.6 L entry",exact:true}).click();
  await page.getByText("+25 hydration",{exact:true}).waitFor({state:"hidden"});
  await bonusRow.getByRole("button",{name:"Delete Bonus water",exact:true}).click();
  const confirmBonus=page.getByText("Delete this habit?",{exact:true}).locator("../..");
  await confirmBonus.getByRole("button",{name:"Delete",exact:true}).click();
  await bonusRow.waitFor({state:"hidden"});
  console.log("PASS: optional hydration bonus across Home, Planning, Progress, Journal and Standby; reload and removal");
  // Hydration uses the real UI and repository against this isolated API.
  const addHabitForm=page.getByPlaceholder("Add a habit").locator("..");
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await page.getByRole("button",{name:"+ Add habit",exact:true}).click();
  await page.getByPlaceholder("Add a habit").fill("Read a page");
  assert.equal(await addHabitForm.getByRole("switch",{name:"Hydration tracker"}).count(),0);
  await page.getByRole("button",{name:"Add",exact:true}).click();
  await page.getByText("Read a page",{exact:true}).filter({visible:true}).waitFor();
  await page.getByRole("button",{name:"+ Add habit",exact:true}).click();
  await page.getByPlaceholder("Add a habit").fill("Water test");
  await addHabitForm.getByText("More options",{exact:true}).click();
  await addHabitForm.getByRole("switch",{name:"Hydration tracker"}).click();
  await addHabitForm.getByLabel("Daily target (mL)").fill("2600");
  await addHabitForm.getByRole("button",{name:"+ Save a quick amount"}).click();
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-create-audit.png",fullPage:true});
  await page.getByRole("button",{name:"Add",exact:true}).click();
  const water=page.getByRole("region",{name:"Water test amount tracking"});
  await water.getByRole("button",{name:"Log 1.2 L · Bottle",exact:true}).click();
  await water.getByText("1.2 / 2.6 L",{exact:true}).waitFor();
  await water.getByText("Water test",{exact:true}).filter({visible:true}).dblclick();
  await water.getByRole("textbox",{name:"Edit habit name"}).fill("Water renamed");
  await water.getByRole("textbox",{name:"Edit habit name"}).press("Escape");
  await water.getByText("Water test",{exact:true}).filter({visible:true}).dblclick();
  await water.getByRole("textbox",{name:"Edit habit name"}).fill("Water renamed");
  await water.getByRole("textbox",{name:"Edit habit name"}).press("Enter");
  const renamed=page.getByRole("region",{name:"Water renamed amount tracking"});
  await renamed.getByText("Water renamed",{exact:true}).filter({visible:true}).dblclick();
  await renamed.getByRole("textbox",{name:"Edit habit name"}).fill("Water test");
  await renamed.getByRole("textbox",{name:"Edit habit name"}).press("Enter");
  await water.getByRole("button",{expanded:false}).click();
  await water.getByRole("button",{name:"Custom amount",exact:true}).click();
  await water.getByLabel("Amount (mL)",{exact:true}).fill("1000");
  await water.getByRole("button",{name:"Log amount",exact:true}).click();
  await water.getByText("2.2 / 2.6 L",{exact:true}).waitFor();
  await water.getByText("Complete",{exact:true}).waitFor();
  await water.getByRole("button",{name:"Custom amount",exact:true}).click();
  await water.getByLabel("Amount (mL)",{exact:true}).fill("250");
  await water.getByRole("button",{name:"Log amount",exact:true}).click();
  await water.getByRole("button",{name:"Custom amount",exact:true}).click();
  await water.getByLabel("Amount (mL)",{exact:true}).fill("250");
  await water.getByRole("button",{name:"Log amount",exact:true}).click();
  await water.getByText("Target reached",{exact:true}).waitFor();
  await water.getByText("2.7 / 2.6 L",{exact:true}).waitFor();
  await water.getByRole("button",{name:"Edit 1 L entry",exact:true}).click();
  await water.getByLabel("Correct amount (mL)",{exact:true}).fill("500");
  await water.getByRole("button",{name:"Save correction",exact:true}).click();
  await water.getByText("2.2 / 2.6 L",{exact:true}).waitFor();
  await water.getByRole("button",{name:"Remove 250 mL entry",exact:true}).first().click();
  await water.getByText("1.95 / 2.6 L",{exact:true}).waitFor();
  assert.equal(await water.getByText("Complete",{exact:true}).count(),0);
  await page.waitForTimeout(1200);
  const savedWater=tables.habits.find(h=>h.name==="Water test");
  assert.equal(savedWater.drink_entries.reduce((n,e)=>n+e.amountMl,0),1950);
  assert.equal(savedWater.tracking_rules[0].targetMl,2600);
  assert.equal(tables.habit_completions.filter(h=>h.habit_id===savedWater.id).length,0,"one calculated completion, never check-ins per drink");
  await page.reload();
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await water.getByText("1.95 / 2.6 L",{exact:true}).waitFor();
  await water.getByRole("button",{name:"Options for Water test",exact:true}).click();
  const options=page.locator("dialog[open]");
  await options.getByLabel("Daily target (mL)").fill("3000");
  await options.getByRole("button",{name:"Sunday",exact:true}).click();
  await options.getByRole("button",{name:"+ Save a quick amount"}).click();
  await options.getByLabel("Quick amount label 2",{exact:true}).fill("Metal cup");
  await options.getByLabel("Quick amount mL 2",{exact:true}).fill("830");
  await options.getByRole("button",{name:"Save options",exact:true}).click();
  const metalCup=water.getByRole("button",{name:"Log 830 mL · Metal cup",exact:true});
  await metalCup.waitFor();

  await water.getByText("1.95 / 2.6 L",{exact:true}).waitFor();
  await page.waitForTimeout(800);
  assert.equal(savedWater.tracking_rules.length,2);
  assert.equal(savedWater.tracking_rules[0].targetMl,2600,"historical rule stays unchanged");
  assert.equal(savedWater.tracking_rules[1].targetMl,3000);
  await page.reload();
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await metalCup.click();
  await water.getByText("2.78 / 2.6 L",{exact:true}).waitFor();
  await water.getByRole("button",{expanded:false}).click();
  await water.getByRole("button",{name:"+830 mL Metal cup",exact:true}).waitFor();
  await water.getByRole("button",{name:"Remove 830 mL entry",exact:true}).click();
  await water.getByText("1.95 / 2.6 L",{exact:true}).waitFor();
  await water.getByRole("button",{expanded:true}).click();
  console.log("PASS: edited quick amount is immediately available, persists after reload, and leaves today's target intact");

  assert(!savedWater.tracking_rules[1].repeatDays.includes(0));
  await water.getByRole("button",{expanded:false}).click();
  for(const size of [{width:1366,height:768},{width:1280,height:650}]) {
    await page.setViewportSize(size);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    if(process.env.ATLAS_TEST_SCREENSHOTS)await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/hydration-"+size.width+".png",fullPage:true});
  }
  await water.getByRole("button",{name:"Options for Water test",exact:true}).click();
  if(process.env.ATLAS_TEST_SCREENSHOTS)await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/hydration-options.png"});
  await page.keyboard.press("Escape");
  await page.setViewportSize({width:1440,height:900});
  console.log("PASS: standard and amount creation, quick/custom logging, over-target, corrections/removal, refresh, future-effective target/schedule edit, desktop alignment");

  // Existing historical habit fixture: corrections stay on the selected calendar date.
  const prior=new Date(today+"T12:00:00"); prior.setDate(prior.getDate()-1);
  const priorKey=[prior.getFullYear(),String(prior.getMonth()+1).padStart(2,"0"),String(prior.getDate()).padStart(2,"0")].join("-");
  savedWater.started_on=priorKey;
  savedWater.tracking_rules[0].effectiveFrom=priorKey;
  savedWater.revision++;
  const priorTasks=tables.tasks.filter(t=>!t.deleted_at&&t.task_date===priorKey);
  const priorHabits=tables.habits.filter(h=>!h.deleted_at&&h.id!==savedWater.id&&h.started_on<=priorKey);
  const priorDone=priorTasks.filter(t=>t.completed_at).length+priorHabits.filter(h=>tables.habit_completions.some(c=>c.habit_id===h.id&&!c.deleted_at&&c.completion_date===priorKey)).length;
  const legacyHydration=priorKey < (process.env.NEXT_PUBLIC_HYDRATION_BONUS_FROM ?? "2026-12-26");
  const priorTotal=priorTasks.length+priorHabits.length+Number(legacyHydration);
  const priorScore=(logged)=>priorTotal ? "Daily Score "+Math.round(100*(priorDone+Number(logged && legacyHydration))/priorTotal)+"/100" : "No plan";

  await page.reload();
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  if(new Date(today+"T12:00:00").getDay()===1)await page.getByRole("button",{name:"Previous week",exact:true}).filter({visible:true}).click();
  const priorLabel=prior.toLocaleDateString("en-US",{weekday:"short"})+" "+prior.getDate();
  await page.getByRole("button",{name:priorLabel,exact:true}).click();
  assert.equal(await page.getByRole("button",{name:"+ Add habit",exact:true}).count(),0);
  await water.getByRole("button",{expanded:false}).click();
  await water.getByRole("button",{name:"Custom amount",exact:true}).click();
  await water.getByLabel("Amount (mL)",{exact:true}).fill("2200");
  await water.getByRole("button",{name:"Log amount",exact:true}).click();
  await water.getByText("Complete",{exact:true}).waitFor();
  await page.waitForTimeout(500);
  assert.equal(savedWater.drink_entries.filter(e=>e.date===priorKey).length,1);
  await page.getByRole("button",{name:"Progress",exact:true}).click();
  await page.getByRole("button",{name:priorKey+" · "+priorScore(true),exact:true}).waitFor();
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  if(new Date(today+"T12:00:00").getDay()===1)await page.getByRole("button",{name:"Previous week",exact:true}).filter({visible:true}).click();
  await page.getByRole("button",{name:priorLabel,exact:true}).click();
  await water.getByRole("button",{expanded:false}).click();
  await water.getByRole("button",{name:"Remove 2.2 L entry",exact:true}).click();
  await page.waitForTimeout(500);
  assert.equal(savedWater.drink_entries.filter(e=>e.date===priorKey).length,0);
  await page.getByRole("button",{name:"Progress",exact:true}).click();
  await page.getByRole("button",{name:priorKey+" · "+priorScore(false),exact:true}).waitFor();
  console.log("PASS: past-date logging/removal, no past creation, Progress immediately recalculates both corrections");


  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await page.getByRole("button",{name:"Next week",exact:true}).filter({visible:true}).click();
  await page.getByRole("button",{name:"+ Schedule habit",exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:"+ Add habit",exact:true}).count(),0);
  await water.getByRole("button",{expanded:false}).click();
  assert.equal(await water.getByRole("button",{name:"Custom amount",exact:true}).count(),0);
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-future-audit.png",fullPage:true});
  await page.reload();
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await page.getByRole("button",{name:"+ Add habit",exact:true}).click();
  await page.getByPlaceholder("Add a habit").fill("Rest-day amount");
  const weekday=new Date(today+"T12:00:00").toLocaleDateString("en-US",{weekday:"long"});
  await addHabitForm.getByRole("button",{name:weekday,exact:true}).click();
  await addHabitForm.getByText("More options",{exact:true}).click();
  await addHabitForm.getByRole("switch",{name:"Hydration tracker"}).click();
  await page.getByRole("button",{name:"Add",exact:true}).click();
  const rest=page.getByRole("region",{name:"Rest-day amount amount tracking"});
  await rest.getByText("Not scheduled",{exact:true}).waitFor();
  await rest.getByRole("button",{expanded:false}).click();
  assert.equal(await rest.getByRole("button",{name:"Custom amount",exact:true}).count(),0);
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-rest-audit.png",fullPage:true});
  console.log("PASS: future and unscheduled dates cannot log amounts");
  const firstDay = page.getByRole("button",{name:/^Mon\s+\d/}).filter({visible:true});
  const lastDay = page.getByRole("button",{name:/^Sun\s+\d/}).filter({visible:true});
  assert((await firstDay.boundingBox()).x < (await lastDay.boundingBox()).x);
  for (const name of ["Existing habit","Water test"]) {
    const rowName=page.getByText(name,{exact:true}).filter({visible:true});
    await rowName.hover();
    const remove=page.getByRole("button",{name:"Delete "+name,exact:true});
    await remove.waitFor();
    assert.equal(await remove.evaluate(button=>getComputedStyle(button).opacity),"1");
  }
  console.log("PASS: Monday-first desktop calendar and shared habit delete affordances");
  // Both habit types use the same confirmation, and cancel leaves data intact.
  for (const [name,kind] of [["Read a page","standard"],["Rest-day amount","hydration"]]) {
    const saved=tables.habits.find(h=>h.name===name);
    assert.ok(saved && !saved.deleted_at);
    const remove=page.getByRole("button",{name:"Delete "+name,exact:true});
    const prompt=page.getByText("Delete this habit?",{exact:true}).locator("../..");
    if (kind==="hydration") {
      const row=page.getByRole("region",{name:name+" amount tracking"});
      const disclosure=row.getByRole("button",{name:"Details",exact:true});
      await disclosure.click();
      assert.equal(await disclosure.getAttribute("aria-expanded"),"false");
    }
    await remove.click();
    await prompt.getByText("Its saved history will be removed.").waitFor();
    if (kind==="hydration") assert.equal(await page.getByText("No check-in scheduled.",{exact:true}).count(),0);
    if(process.env.ATLAS_TEST_SCREENSHOTS) await prompt.locator("..").screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+`/habit-delete-${kind}.png`});
    await prompt.getByRole("button",{name:"Cancel",exact:true}).click();
    await remove.waitFor();
    assert.equal(saved.deleted_at,null);
    if (kind==="hydration") {
      const restored=page.getByRole("region",{name:name+" amount tracking"});
      assert.equal(await restored.getByRole("button",{name:"Details",exact:true}).getAttribute("aria-expanded"),"false");
    }
    await remove.click();
    await prompt.getByRole("button",{name:"Delete",exact:true}).click();
    await page.waitForFunction(name=>!document.body.innerText.includes(name),name);
    for(let i=0;i<30 && !saved.deleted_at;i++) await pause(100);
    assert.ok(saved.deleted_at,"confirmed deletion persisted");
  }
  await page.reload();
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await page.getByText("Existing habit",{exact:true}).filter({visible:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:/^Delete (Read a page|Rest-day amount)$/}).count(),0);
  console.log("PASS: matching confirmations, cancel, delete and reload for standard and hydration habits");
  // Jump across local midnight and simulate returning to the tab.
  await page.clock.setFixedTime(new Date(today+"T23:59:50"));
  await page.reload();
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await page.getByRole("heading",{name:"Today",exact:true}).waitFor();
  const tomorrow=new Date(today+"T12:00:00"); tomorrow.setDate(tomorrow.getDate()+1);
  await page.clock.setFixedTime(tomorrow);
  await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await page.getByRole("heading",{name:"Today",exact:true}).waitFor();
  const tomorrowLabel=tomorrow.toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"});
  await page.getByText(tomorrowLabel,{exact:true}).filter({visible:true}).waitFor();
  console.log("PASS: Planning follows the local date on resume after midnight");
  await context.clearCookies();
  await page.goto(`${origin}/standby`);
  await page.getByRole("link",{name:"Sign in",exact:true}).click();
  activeUserId=otherId;
  await page.getByLabel("Email",{exact:true}).fill("other@example.invalid");
  await page.locator('input[type="password"]').fill("Isolated-test-password");
  await page.getByRole("button",{name:"Log in",exact:true}).click();
  await page.waitForURL(`${origin}/`);
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  assert.equal(await page.getByRole("region",{name:"Water test amount tracking"}).count(),0);
  assert.equal(pageErrors.length,0,pageErrors.join("\n"));
  console.log("PASS: hydration account isolation and no runtime errors");
} catch (error) {
  console.error(
    "UI at failure:",
    page && !page.isClosed()
      ? await page
          .locator("body")
          .innerText()
          .catch(() => "unavailable")
      : "page closed",
  );
  console.error(
    "Mock requests:",
    requests.slice(-20).map(({ method, table }) => ({ method, table })),
  );
  throw error;
} finally {
  await browser?.close();
  app?.kill();
  server.close();
}
