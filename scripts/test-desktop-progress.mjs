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
      updated_at: new Date().toISOString(),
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
      updated_at: new Date().toISOString(),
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
let holdHabitRefresh;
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
  if((name==="habit_completions" || name==="quick_notes") && req.method==="GET"){
    const offset=Number(url.searchParams.get("offset") ?? 0);
    const total=rows.length;
    rows=rows.slice(offset,offset+Number(url.searchParams.get("limit") ?? 1000));
    res.setHeader("Access-Control-Expose-Headers","Content-Range");
    res.setHeader("Content-Range",rows.length ? `${offset}-${offset+rows.length-1}/${total}` : "*/0");
  }
  if (req.method === "POST") {
    rows = (Array.isArray(input) ? input : [input]).map((row) => ({
      created_at: now,
      updated_at: new Date().toISOString(),
      revision: 1,
      deleted_at: null,
      completed_at: null,
      ...row,
      ...(name==="quick_notes" ? {pinned_at:row.pinned_at ? new Date().toISOString() : null} : {}),
    }));
    tables[name].push(...rows);
  } else if (req.method === "PATCH") {
    for (const row of rows) {
      const now = new Date().toISOString();
      const updated_at = name==="quick_notes" && row.body===input.body ? row.updated_at : now;
      const pin = name==="quick_notes" && input.pinned_at ? {pinned_at:now} : {};
      Object.assign(row, input, pin, { revision: row.revision + 1, updated_at });
    }
  } else if (req.method === "DELETE") {
    if(name==="goal_categories") for(const goal of tables.goals) {
      if(rows.some(c=>goal.category_id===c.id)) {goal.category_id=null;goal.revision++}
    }
    tables[name] = tables[name].filter((row) => !rows.includes(row));
  }
  const payload=JSON.stringify(rows);
  if(name==="habits" && req.method==="GET" && holdHabitRefresh) {
    const hold=holdHabitRefresh;
    holdHabitRefresh=undefined;
    hold.started();
    await hold.release;
  }
  res.end(payload);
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
  // Quick Notes use their own cloud table and retain edits through reload.
  await page.emulateMedia({reducedMotion:"no-preference"});
  const quick=page.getByRole("region",{name:"Quick Notes",exact:true});
  const emptyAction=quick.getByRole("button",{name:"Add a note",exact:true});
  await emptyAction.waitFor();
  assert.equal(await quick.getByRole("button").count(),1,"The empty card offers a single action");
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/quick-notes-empty.png"});
  await emptyAction.click();
  const notesDialog=page.getByRole("dialog",{name:"Quick Notes",exact:true});
  const noteText=notesDialog.getByRole("textbox",{name:"Note text",exact:true});
  await notesDialog.waitFor();
  await noteText.fill("Ask coach about Saturday");
  for(let i=0;i<30 && !tables.quick_notes.length;i++) await pause(100);
  assert.equal(tables.quick_notes[0]?.body,"Ask coach about Saturday");
  await notesDialog.getByRole("button",{name:"Add note",exact:true}).click();
  await noteText.fill("Book to bring tomorrow");
  for(let i=0;i<30 && tables.quick_notes.length!==2;i++) await pause(100);
  assert.equal(tables.quick_notes.length,2);
  await notesDialog.getByRole("button",{name:"Ask coach about Saturday",exact:true}).click();
  failSave=true;
  await noteText.fill("Ask coach about Sunday");
  await notesDialog.getByRole("alert").getByText(/Could not sync/).waitFor();
  await notesDialog.getByRole("button",{name:"Retry",exact:true}).click();
  for(let i=0;i<30 && tables.quick_notes[0]?.body!=="Ask coach about Sunday";i++) await pause(100);
  assert.equal(tables.quick_notes[0].body,"Ask coach about Sunday");
  await notesDialog.getByRole("button",{name:"Ask coach about Sunday",exact:true}).click();
  await noteText.fill("Ask coach about next Sunday");
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/quick-notes-inline.png"});
  await notesDialog.getByRole("heading",{name:"Quick Notes"}).click();
  assert.equal(await noteText.count(),0,"clicking off exits inline editing");
  for(let i=0;i<30 && tables.quick_notes[0]?.body!=="Ask coach about next Sunday";i++) await pause(100);
  assert.equal(tables.quick_notes[0].body,"Ask coach about next Sunday");
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/quick-notes-overlay.png"});
  await notesDialog.getByRole("button",{name:"Close quick notes"}).click();
  // The dialog stays open briefly while the reverse motion runs.
  assert(await notesDialog.isVisible());
  await notesDialog.waitFor({state:"hidden"});
  await quick.getByRole("button",{name:"Ask coach about next Sunday",exact:true}).waitFor();
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/quick-notes-home.png"});
  await page.reload();
  await quick.getByRole("button",{name:"Ask coach about next Sunday",exact:true}).waitFor();
  const previews=quick.getByRole("button",{name:/^Ask coach about next Sunday$|^Book to bring tomorrow$/});
  assert.deepEqual(await previews.allTextContents(),["Ask coach about next Sunday","Book to bring tomorrow"]);
  await quick.getByRole("button",{name:"View all notes",exact:true}).click();
  assert.equal(await notesDialog.getByRole("textbox").count(),0,"View all opens a list before a note is selected");
  await notesDialog.getByRole("button",{name:"Book to bring tomorrow",exact:true}).click();
  assert.equal(await noteText.inputValue(),"Book to bring tomorrow");
  await page.keyboard.press("Escape");
  await notesDialog.waitFor({state:"hidden"});
  const second=await context.newPage();
  await second.goto(origin);
  const remoteQuick=second.getByRole("region",{name:"Quick Notes",exact:true});
  await remoteQuick.getByRole("button",{name:"Ask coach about next Sunday",exact:true}).waitFor();
  const homeNote=quick.getByRole("button",{name:"Book to bring tomorrow",exact:true});
  await page.bringToFront();
  await quick.getByRole("heading",{name:"Quick Notes"}).hover();
  const color=await homeNote.evaluate(button=>getComputedStyle(button).color);
  await homeNote.hover();
  assert.equal(await homeNote.evaluate(button=>getComputedStyle(button).color),color);
  const oldEdited=tables.quick_notes[1].updated_at;
  await quick.getByRole("button",{name:"Pin note: Book to bring tomorrow",exact:true}).click();
  assert.deepEqual(await previews.allTextContents(),["Book to bring tomorrow","Ask coach about next Sunday"]);
  await page.waitForFunction(()=>!document.querySelector('[role="alert"]'));
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/quick-notes-pinned-home.png"});
  for(let i=0;i<30 && !tables.quick_notes[1].pinned_at;i++) await pause(100);
  assert(tables.quick_notes[1].pinned_at);
  assert.equal(tables.quick_notes[1].updated_at,oldEdited);
  await second.bringToFront();
  await second.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await remoteQuick.getByRole("button",{name:"Unpin note: Book to bring tomorrow",exact:true}).waitFor();
  await page.bringToFront();
  await page.reload();
  await quick.getByRole("button",{name:"Unpin note: Book to bring tomorrow",exact:true}).waitFor();
  await quick.getByRole("button",{name:"View all notes",exact:true}).click();
  const pin = notesDialog.getByRole("button",{name:"Pin note: Ask coach about next Sunday",exact:true});
  await pin.focus();
  assert.equal(await pin.evaluate(button=>getComputedStyle(button).opacity),"1");
  await pin.press("Enter");
  const dialogNotes=notesDialog.getByRole("button",{name:/^Ask coach about next Sunday$|^Book to bring tomorrow$/});
  assert.deepEqual(await dialogNotes.allTextContents(),["Ask coach about next Sunday","Book to bring tomorrow"]);
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/quick-notes-pinned-overlay.png"});
  await notesDialog.getByRole("button",{name:"Unpin note: Book to bring tomorrow",exact:true}).click();
  for(let i=0;i<30 && tables.quick_notes[1].pinned_at;i++) await pause(100);
  assert.equal(tables.quick_notes[1].pinned_at,null);
  assert.equal(tables.quick_notes[1].updated_at,oldEdited);
  const touchContext = await browser.newContext({
    storageState:await context.storageState(),
    viewport:{width:1024,height:768},
    hasTouch:true,
    isMobile:true,
  });
  const touch = await touchContext.newPage();
  await touch.goto(origin);
  const touchCards=touch.getByRole("region",{name:"Quick Notes",exact:true});
  const touchPin=touchCards.getByRole("button",{name:"Pin note: Book to bring tomorrow",exact:true});
  await touchPin.waitFor();
  assert.equal(await touchPin.evaluate(button=>getComputedStyle(button).opacity),"1");
  const preTouchRevision=tables.quick_notes[1].revision;
  await touchPin.tap();
  await touchCards.getByRole("button",{name:"Unpin note: Book to bring tomorrow",exact:true}).tap();
  for(let i=0;i<30 && tables.quick_notes[1].revision<preTouchRevision+2;i++) await pause(100);
  assert.equal(tables.quick_notes[1].revision,preTouchRevision+2);
  assert.equal(tables.quick_notes[1].pinned_at,null);
  await touchCards.getByRole("button",{name:"Delete note: Book to bring tomorrow",exact:true}).tap();
  await touchCards.getByRole("button",{name:"Cancel deletion",exact:true}).tap();
  assert.equal(tables.quick_notes.length,2);
  await touchContext.close();
  await page.bringToFront();
  await page.keyboard.press("Escape");
  await notesDialog.waitFor({state:"hidden"});
  await page.reload();

  await quick.getByRole("button",{name:"Book to bring tomorrow",exact:true}).click();
  await notesDialog.getByRole("button",{name:"Delete note: Book to bring tomorrow",exact:true}).click();
  await notesDialog.getByRole("button",{name:"Cancel deletion",exact:true}).click();
  assert.equal(tables.quick_notes.length,2);
  await notesDialog.getByRole("button",{name:"Delete note: Book to bring tomorrow",exact:true}).click();
  await notesDialog.getByRole("button",{name:"Confirm delete note",exact:true}).click();
  for(let i=0;i<30 && tables.quick_notes.length!==1;i++) await pause(100);
  assert.equal(tables.quick_notes.length,1);
  await second.bringToFront();
  await second.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await remoteQuick.getByRole("button",{name:"Book to bring tomorrow",exact:true}).waitFor({state:"hidden"});
  await second.close();
  await page.bringToFront();
  await page.keyboard.press("Escape");
  await notesDialog.waitFor({state:"hidden"});
  await page.emulateMedia({reducedMotion:"reduce"});
  assert(requests.filter(r=>r.table==="quick_notes" && r.method==="PATCH").every(r=>r.params.revision && r.params.user_id));
  console.log("PASS: notes create, edit, recent order, retry, reload, delete, two-tab sync and reverse animation");
  const badge = page.getByRole("button",{name:/^Atlas (v|Early V2)/});
  const versions = page.getByRole("dialog",{name:"Atlas versions"});
  await badge.click();
  const choices = await versions.getByRole("link").evaluateAll(links=>links.map(a=>a.getAttribute("href")));
  assert.equal(choices[0],"/");
  assert.equal(new Set(choices).size,choices.length);
  assert(choices.includes("/versions/1.0.0"));
  if(process.env.ATLAS_TEST_SCREENSHOTS)
    await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/versions.png"});
  await page.keyboard.press("Escape");
  assert(await badge.evaluate(el=>document.activeElement===el));
  const openRelease = async path => {
    await badge.click();
    await versions.locator('a[href="'+path+'"]').click();
    await page.waitForURL(origin+path);
    await badge.waitFor();
  };
  await openRelease("/versions/2.2.5");
  await page.getByRole("button",{name:"Progress",exact:true}).click();
  await page.getByText("Analytics",{exact:true}).first().waitFor();
  await page.reload();
  await page.getByText("Existing task",{exact:true}).first().waitFor();
  await page.getByRole("button",{name:"Settings",exact:true}).click();
  await page.getByRole("switch",{name:"Standby mode"}).click();
  await page.waitForURL(origin+"/versions/2.2.5/standby");
  await page.getByRole("button",{name:"Dashboard",exact:true}).click();
  const archivedTask=page.getByRole("checkbox",{name:"Existing task"});
  await archivedTask.check();
  for(let i=0;i<40 && !tables.tasks[0].completed_at;i++) await pause(100);
  assert.ok(tables.tasks[0].completed_at,"V2 edits use the cloud repository");
  await archivedTask.uncheck();
  for(let i=0;i<40 && tables.tasks[0].completed_at;i++) await pause(100);
  assert.equal(tables.tasks[0].completed_at,null);
  await page.getByRole("navigation",{name:"Standby"}).getByRole("button",{name:"Settings"}).click();
  await page.getByRole("switch",{name:"Standby mode"}).click();
  await page.waitForURL(origin+"/versions/2.2.5");
  await page.evaluate(id=>localStorage.setItem("atlas-v1:"+id+":tasks","[]"),userId);
  await openRelease("/versions/1.0.0");
  await page.getByText(/On this device only/).waitFor();
  assert.equal(await page.getByText("Existing task",{exact:true}).count(),0);
  const v1Key = "atlas-v1:"+userId+":tasks";
  await page.getByText("Includes sample data").waitFor();
  await page.getByText("Finish the last three problems",{exact:true}).first().waitFor();
  const examples=await page.evaluate(id=>["tasks","habits","journal","task-history"].map(k=>
    JSON.parse(localStorage.getItem("atlas-v1:"+id+":"+k)).length),userId);
  assert.deepEqual(examples.slice(0,3),[61,4,9]);
  assert.ok(examples[3]>61);
  await page.getByRole("button",{name:"Progress",exact:true}).click();
  if(process.env.ATLAS_TEST_SCREENSHOTS)
    await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/v1-progress.png"});
  await page.evaluate(id=>["tasks","habits","journal","task-history"].forEach(k=>
    localStorage.setItem("atlas-v1:"+id+":"+k,"[]")),userId);
  await page.reload();
  await badge.waitFor();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),v1Key),"[]");
  await page.evaluate(id=>localStorage.removeItem("atlas-v1:"+id+":samples"),userId);
  await page.evaluate(([k,date])=>localStorage.setItem(k,JSON.stringify([{id:4,text:"V1 local task",date,completed:false,order:0}])),[v1Key,today]);
  await page.reload();
  await page.getByText("V1 local task",{exact:true}).first().waitFor();
  assert.equal(tables.tasks.length,1);
  assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).length,v1Key),1);
  await openRelease("/");
  await page.getByText("Existing task",{exact:true}).first().waitFor();
  assert.equal(await page.getByText("V1 local task",{exact:true}).count(),0);
  for(const path of choices.slice(1)) {
    await page.goto(origin+path);
    await badge.waitFor();
    if(!path.endsWith("/1.0.0")) await page.getByText("Existing task",{exact:true}).first().waitFor();
    await badge.click();
    assert.equal(await versions.locator('a[aria-current="page"]').getAttribute("href"),path);
    await page.keyboard.press("Escape");
  }
  await page.goto(origin+"/versions/no-such-version");
  await page.getByText("This version is unavailable.").waitFor();
  await page.goto(origin+"/");
  await page.setViewportSize({width:390,height:720});
  await page.getByRole("button",{name:"Open Settings"}).tap();
  await badge.tap();
  await versions.getByRole("link",{name:/Latest/}).waitFor();
  await page.keyboard.press("Escape");
  await page.setViewportSize({width:1440,height:900});
  assert.deepEqual(pageErrors,[]);
  console.log("PASS: all",choices.length,"versions, local V1 isolation, V2 accounts, archived Standby, refresh, mobile and return to latest");
  const annualDate = new Date();
  annualDate.setDate(annualDate.getDate() + 3);
  const oldEventDate = `2020-${String(annualDate.getMonth() + 1).padStart(2, "0")}-${String(annualDate.getDate()).padStart(2, "0")}`;
  tables.events.push({ id: "88888888-8888-4888-8888-888888888888", user_id: userId,
    title: "Annual Standby test", event_date: oldEventDate, repeat_yearly: true, revision: 1, deleted_at: null });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(`${origin}/standby`);
  const task = page.getByRole("checkbox", { name: "Existing task" });
  const habit = page.getByRole("checkbox", { name: "Existing habit" });
  const score = page.getByRole("progressbar", { name: "Daily Score" });
  await task.waitFor();
  await page.getByText("Annual Standby test", { exact: true }).waitFor();
  assert.equal(await score.getAttribute("value"), "0");
  await task.check();
  assert.equal(await score.getAttribute("value"), "50");
  await habit.check();
  assert.equal(await score.getAttribute("value"), "100");
  await page.waitForFunction(() => document.querySelector('progress')?.value === 100);
  for (let attempt = 0; attempt < 50 && (!tables.tasks[0].completed_at || tables.habit_completions.length === 0); attempt++) await pause(100);
  assert.ok(tables.tasks[0].completed_at, "Standby task persisted through cloud repository");
  assert.ok(tables.habit_completions.length, "Standby habit persisted through cloud repository");
  await task.uncheck();
  await habit.uncheck();
  for (let attempt = 0; attempt < 50 && (tables.tasks[0].completed_at || tables.habit_completions.some((row) => !row.deleted_at)); attempt++) await pause(100);
  assert.equal(tables.tasks[0].completed_at, null);
  assert.ok(!tables.habit_completions.some((row) => !row.deleted_at));
  const clock = page.locator('main time').first();
  assert.ok(Number.isFinite(Date.parse(await clock.getAttribute("datetime"))));
  if (process.env.ATLAS_TEST_SCREENSHOTS)
    await page.screenshot({ path: `${process.env.ATLAS_TEST_SCREENSHOTS}/standby-dashboard.png` });
  await page.evaluate((id) => localStorage.setItem(`atlas-standby-v1:${id}:notes`, JSON.stringify("Standby draft")), userId);
  await page.route("**/standby/commit**", (route) => route.fulfill({ json: {
    sha: "b".repeat(40), message: "Isolated commit fixture", date: now, branch: "main",
  } }));
  const station = page.getByRole("navigation", { name: "Standby" });
  const project = page.getByRole("button",{name:"Monte",exact:true});
  const notes = page.getByRole("textbox", { name: /Development notes/ });
  await station.getByRole("button", { name: "Studio" }).tap();
  await page.getByText("Isolated commit fixture", { exact: true }).waitFor();
  assert.equal(await notes.inputValue(), "Standby draft");
  await notes.fill("Atlas follow-up");
  await project.tap();
  assert.equal(await notes.inputValue(), "");
  await notes.fill("Monte follow-up");
  await page.getByRole("button",{name:"Atlas",exact:true}).tap();
  assert.equal(await notes.inputValue(), "Atlas follow-up");
  if (process.env.ATLAS_TEST_SCREENSHOTS)
    await page.screenshot({ path: `${process.env.ATLAS_TEST_SCREENSHOTS}/standby-studio.png` });
  await station.getByRole("button", { name: "Dashboard" }).click();
  await page.getByRole("button", { name: "Open Focus" }).press("Enter");
  await page.getByText("Timer setup", { exact: true }).waitFor();
  await page.getByRole("combobox", { name: "Linked task" }).selectOption(tables.tasks[0].id);
  await page.getByRole("button", { name: "Stopwatch", exact: true }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.reload();
  await station.getByRole("button", { name: "Studio" }).click();
  assert.equal(await notes.inputValue(), "Atlas follow-up");
  await project.tap();
  assert.equal(await notes.inputValue(), "Monte follow-up");
  await station.getByRole("button", { name: "Dashboard" }).click();
  const dashboardTimer = await page.getByRole("timer").innerText();
  await page.getByRole("button", { name: "Open Focus" }).click();
  await page.getByRole("button", { name: "Pause", exact: true }).waitFor();
  const toSeconds = (value) => value.split(":").map(Number).reduce((total, part) => total * 60 + part, 0);
  assert.ok(Math.abs(toSeconds(await page.getByRole("timer").innerText()) - toSeconds(dashboardTimer)) <= 2);
  if (process.env.ATLAS_TEST_SCREENSHOTS)
    await page.screenshot({ path: `${process.env.ATLAS_TEST_SCREENSHOTS}/standby-focus.png` });
  await page.getByText("Timer setup", { exact: true }).waitFor();
  assert.equal(await page.getByRole("combobox", { name: "Linked task" }).inputValue(), tables.tasks[0].id);
  await page.setViewportSize({ width: 1366, height: 520 });
  await page.getByRole("button", { name: "Immersive", exact: true }).click();
  const immersive = page.getByRole("dialog", { name: /Immersive focus timer/ });
  assert.equal(await immersive.getByRole("button").count(), 0);
  await immersive.getByRole("timer").tap();
  await page.getByRole("button", { name: "Pause", exact: true }).press("Enter");
  await immersive.getByText(/Paused/).waitFor();
  const stopped = await immersive.getByRole("timer").innerText();
  await immersive.getByRole("button", { name: "Reset", exact: true }).tap();
  await immersive.getByRole("button", { name: "Undo", exact: true }).tap();
  assert.equal(await immersive.getByRole("timer").innerText(), stopped);
  await page.getByRole("button", { name: "Exit immersive", exact: true }).click();
  await page.getByRole("navigation", { name: "Standby" }).getByRole("button", { name: "Settings" }).click();
  const standbySwitch = page.getByRole("switch", { name: "Standby mode" });
  assert.equal(await standbySwitch.getAttribute("aria-checked"), "true");
  await page.route("**/rest/v1/tasks?**", async route => {
    await pause(1200);
    await route.continue();
  });
  await page.evaluate(() => {
    window.settingsFrames = [];
    function checkFrame() {
      if (!window.settingsFrames) return;
      if (!document.querySelector("#standby-setting")) window.settingsFrames.push(document.body.innerText.slice(0,100));
      requestAnimationFrame(checkFrame);
    }
    checkFrame();
  });
  const switchPosition = await standbySwitch.boundingBox();
  await standbySwitch.press("Space");
  await page.locator('[role="switch"][aria-checked="false"]').first().waitFor();
  assert.deepEqual(await standbySwitch.boundingBox(), switchPosition);
  await standbySwitch.press("Space");
  await page.locator('[role="switch"][aria-checked="true"]').first().waitFor();
  assert.deepEqual(await standbySwitch.boundingBox(), switchPosition);
  await page.getByRole("heading", { name: "Settings", exact: true }).waitFor();
  await standbySwitch.press("Space");
  await page.waitForURL(`${origin}/`);
  await page.waitForTimeout(1400);
  assert.deepEqual(await page.evaluate(() => {
    const frames = window.settingsFrames;
    delete window.settingsFrames;
    return frames;
  }), []);
  await page.unroute("**/rest/v1/tasks?**");
  await page.setViewportSize({ width: 1440, height: 900 });
  console.log("PASS: Standby route, task/habit writes, score, timer recovery and notes");
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await page.getByRole("button", { name: "New goal", exact: true }).waitFor();
  const scroller = page.locator("[data-progress-scroll]");
  await page.getByText(/No goals yet/).filter({visible:true}).first().waitFor();
  const chart=page.getByRole("region",{name:"Daily Score chart"});
  await chart.getByRole("button",{name:today+" · Daily Score 0/100"}).waitFor();
  assert.equal(await chart.getByRole("button",{name:/No plan/}).count(),6);
  const browse=page.getByRole("button",{name:/ · Browse goals$/});
  const chooser=page.getByRole("dialog",{name:"Goal browser"});
  await page.getByRole("button",{name:"Categories",exact:true}).click();
  const categoryName=chooser.getByLabel("Category name");
  await categoryName.fill("Library");
  await chooser.getByText("Add category").click();
  await chooser.getByRole("button",{name:"Rename Library"}).click();
  await categoryName.fill("Reading");
  await chooser.getByText("Save name").click();
  await chooser.getByText("Reading",{exact:true}).waitFor();
  await page.keyboard.press("Escape");
  const openGoal = async () => {
    await page.getByRole("button", { name: "New goal", exact: true }).click();
    await page.getByRole("dialog").waitFor();
  };
  const dialog = page.getByRole("dialog");

  await openGoal();
  assert.equal(
    await dialog.getByRole("radio", { name: /Milestone-based/ }).isChecked(),
    true,
  );
  assert.equal(await dialog.getByLabel("Target", { exact: true }).count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement.name), "title");
  await dialog.getByRole("button", { name: "Save goal", exact: true }).click();
  assert.equal(await dialog.getByText("Enter a goal title.").isVisible(), true);
  await dialog.getByLabel("Title", { exact: true }).fill("Milestone outcome");
  await dialog.getByRole("button", { name: "Save goal", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  const milestoneCard = page.getByRole("article", {
    name: "Milestone outcome",
    exact: true,
  });
  await milestoneCard.waitFor();
  await milestoneCard.getByText("Uncategorized",{exact:true}).filter({visible:true}).waitFor();
  assert.equal(tables.goals[0].horizon,null);
  assert.equal(
    await milestoneCard
      .getByRole("button", { name: "Delete goal", exact: true })
      .isVisible(),
    false,
  );
  await milestoneCard.locator("summary").filter({ hasText: "Details" }).click();
  await milestoneCard
    .getByLabel("New milestone for Milestone outcome")
    .fill("First step");
  await milestoneCard.getByRole("button", { name: "Add", exact: true }).click();
  await milestoneCard
    .getByRole("checkbox", { name: "Complete First step", exact: true })
    .click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[aria-label="Milestone outcome progress"]')
        .getAttribute("aria-valuenow") === "100",
  );
  await milestoneCard.locator("summary").filter({ hasText: "Link task" }).click();
  await milestoneCard.getByLabel("Search tasks to link to Milestone outcome").fill("Existing");
  await milestoneCard.getByRole("button", { name: /Existing task/ }).click();
  await milestoneCard.locator("summary").filter({ hasText: "Link habit" }).click();
  await milestoneCard.getByLabel("Search habits to link to Milestone outcome").fill("Existing");
  await milestoneCard.getByRole("button", { name: /Existing habit/ }).click();
  await milestoneCard
    .getByRole("button", { name: "Unlink Existing habit", exact: true })
    .waitFor();
  assert.equal(tables.goal_task_links.length, 1);
  assert.equal(tables.goal_habit_links.length, 1);
  assert.equal(
    tables.tasks[0].completed_at,
    null,
    "linking must not complete a task",
  );
  await milestoneCard
    .getByRole("button", { name: "Edit goal", exact: true })
    .click();
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Edited milestone outcome");
  await dialog.getByLabel("Category",{exact:true}).selectOption({label:"Reading"});
  await dialog.getByLabel("Horizon").selectOption("long");
  await dialog.locator('input[type=date]').fill("2028-03-12");
  await dialog.getByLabel("Status", { exact: true }).selectOption("paused");
  assert.equal(
    await dialog.getByText("Milestone-based goal", { exact: true }).isVisible(),
    true,
  );
  await dialog.getByRole("button", { name: "Save goal", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(tables.goals[0].status, "paused");
  console.log("PASS: milestone editor, completion, status, and activity links");

  await openGoal();
  await dialog.getByRole("radio", { name: /Measurable/ }).check();
  await dialog.getByRole("button", { name: "Save goal", exact: true }).click();
  assert.equal(
    await dialog.getByText(/Enter a target greater than zero/).isVisible(),
    true,
  );
  await dialog.getByLabel("Title", { exact: true }).fill("Read books");
  await dialog.getByLabel("Horizon").selectOption("short");
  await dialog.getByLabel("Target", { exact: true }).fill("12");
  await dialog.getByLabel("Current value", { exact: true }).fill("3");
  await dialog.getByLabel("Unit", { exact: true }).fill("books");
  failSave = true;
  await dialog.getByRole("button", { name: "Save goal", exact: true }).click();
  await dialog.getByRole("alert").waitFor();
  assert.equal(
    await dialog.getByLabel("Title", { exact: true }).inputValue(),
    "Read books",
  );
  await dialog.getByRole("button", { name: "Save goal", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  const measurable = page.getByRole("article", {
    name: "Read books",
    exact: true,
  });
  await measurable.waitFor();
  assert.equal(
    await measurable.getByRole("progressbar").getAttribute("aria-valuenow"),
    "25",
  );
  await measurable
    .locator("summary")
    .filter({ hasText: "Update value" })
    .click();
  await measurable.getByLabel("Current value", { exact: true }).fill("6");
  await measurable.getByRole("button", { name: "Update", exact: true }).click();
  await page.waitForFunction(
    () =>
      document
        .querySelector('[aria-label="Read books progress"]')
        .getAttribute("aria-valuenow") === "50",
  );
  await measurable.locator("summary").filter({ hasText: "Details" }).click();
  await measurable
    .getByRole("button", { name: "Edit goal", exact: true })
    .click();
  await dialog.getByLabel("Target", { exact: true }).fill("20");
  await dialog.getByLabel("Status", { exact: true }).selectOption("completed");
  await dialog.getByRole("button", { name: "Save goal", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(tables.goals[1].target_value, 20);
  assert.equal(tables.goals[1].status, "completed");
  console.log(
    "PASS: measurable editor, value updates, and save error recovery",
  );

  // A background refresh must not silently upgrade the revision of an open edit.
  await measurable
    .getByRole("button", { name: "Edit goal", exact: true })
    .click();
  const editingRevision = tables.goals[1].revision;
  tables.goals[1].revision++;
  const refreshed = page.waitForResponse(
    (response) =>
      response.url().includes("/rest/v1/goals?") &&
      response.request().method() === "GET",
  );
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await refreshed;
  await dialog
    .getByLabel("Title", { exact: true })
    .fill("Unsaved conflicting title");
  await dialog.getByRole("button", { name: "Save goal", exact: true }).click();
  await dialog
    .getByRole("alert")
    .filter({ hasText: "changed on another device" })
    .waitFor();
  assert.equal(tables.goals[1].title, "Read books");
  assert.equal(
    requests
      .filter(
        (request) => request.method === "PATCH" && request.table === "goals",
      )
      .at(-1).params.revision,
    `eq.${editingRevision}`,
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });

  await openGoal();
  await page.keyboard.press("Shift+Tab");
  assert.equal(
    await dialog
      .getByRole("button", { name: "Save goal", exact: true })
      .evaluate((element) => element === document.activeElement),
    true,
  );
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    assert.equal(
      await page.evaluate(() =>
        document.querySelector("dialog[open]").contains(document.activeElement),
      ),
      true,
      "focus must remain in modal",
    );
  }
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(
    await page
      .getByRole("button", { name: "New goal", exact: true })
      .evaluate((element) => element === document.activeElement),
    true,
  );
  await openGoal();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });

  // Populate the isolated cloud fixture after verifying that linking did not
  // change task completion. Analytics now exercises a scored multi-day trend.
  const secondHabit = "77777777-1234-4777-8777-777777777777";
  tables.habits.push({...tables.habits[0],id:secondHabit,name:"Second routine",position:1});
  tables.goal_habit_links.push({id:crypto.randomUUID(), user_id:userId, goal_id:tables.goals[0].id,habit_id:secondHabit});
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  tables.tasks[0].completed_at = now;
  tables.tasks.push(
    { ...tables.tasks[0], id: "44444444-4444-4444-8444-444444444444", title: "Yesterday's completed task", task_date: yesterday, completed_at: now },
    { ...tables.tasks[0], id: "55555555-5555-4555-8555-555555555555", title: "Yesterday's unfinished task", task_date: yesterday, completed_at: null, position: 1 },
  );
  tables.habits[0].started_on = yesterday;
  tables.habit_completions.push(
    { id: "66666666-6666-4666-8666-666666666666", user_id: userId, habit_id: tables.habits[0].id, completion_date: today, revision: 1, deleted_at: null },
    { id: "77777777-7777-4777-8777-777777777777", user_id: userId, habit_id: tables.habits[0].id, completion_date: yesterday, revision: 1, deleted_at: null },
  );

  if (process.env.ATLAS_TEST_SCREENSHOTS)
    await page.screenshot({
      path: `${process.env.ATLAS_TEST_SCREENSHOTS}/goals-desktop.png`,
    });
  await page.reload();
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await page
    .getByRole("article", { name: "Edited milestone outcome", exact: true })
    .waitFor();
  assert.equal(tables.goal_task_links.length, 1, "reload retains links");
  const calendar=page.getByRole("region",{name:"Habit history"});
  assert.equal(tables.goals[0].target_date,"2028-03-12");
  assert.equal(tables.goals[1].target_date,null);
  assert.equal(tables.goals[1].horizon,"short");
  const selectHabit=async (target,name)=>{
    await target.getByRole("button",{name:/ · Browse habits$/}).click();
    await target.getByRole("dialog",{name:"Habit browser"}).getByRole("button",{name,exact:true}).click();
  };
  await selectHabit(page,"Second routine");
  assert.equal(await calendar.locator("[data-weeks='26'] [data-state]").count(),182);
  if(process.env.ATLAS_TEST_SCREENSHOTS) await calendar.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-history-recent.png"});
  const article = page.getByRole("article", {name:"Edited milestone outcome"});
  await calendar.getByRole("button",{name:today+" · Missed",exact:true}).waitFor();
  // Compare both exempt states in the real Progress grid without changing the
  // main chart fixture or leaving the temporary data in the test store.
  const secondIndex=tables.habits.findIndex(row=>row.id===secondHabit);
  const originalRoutine=tables.habits[secondIndex];
  const gridTab=await context.newPage();
  try {
    tables.habits[secondIndex]={...originalRoutine,started_on:yesterday,
      exemptions:{skipped:[today],pauses:[{from:yesterday,until:today}]}};
    await gridTab.goto(origin);
    await gridTab.getByRole("button",{name:"Progress",exact:true}).click();
    await selectHabit(gridTab,"Second routine");
    const exemptHistory=gridTab.getByRole("region",{name:"Habit history"});
    const skippedCell=exemptHistory.getByRole("button",{name:today+" · Skipped",exact:true});
    const pausedCell=exemptHistory.getByRole("button",{name:yesterday+" · Paused",exact:true});
    assert.equal(await skippedCell.getAttribute("data-state"),"Exempt");
    assert.equal(await pausedCell.getAttribute("data-state"),"Exempt");
    await skippedCell.focus();
    await gridTab.getByRole("tooltip").getByText(/Skipped/).waitFor();
    await exemptHistory.getByRole("button",{name:"Calendar legend"}).click();
    await skippedCell.focus();
    if(process.env.ATLAS_TEST_SCREENSHOTS) await exemptHistory.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-exempt-history.png"});
  } finally {
    tables.habits[secondIndex]=originalRoutine;
    await gridTab.close();
    await page.bringToFront();
  }

  const percent = await article.getByRole("progressbar").getAttribute("aria-valuenow");
  await article.getByRole("checkbox",{name:/Second routine/}).check();
  await calendar.getByRole("button",{name:today+" · Completed",exact:true}).waitFor();
  assert.equal(await article.getByRole("progressbar").getAttribute("aria-valuenow"),percent);
  await article.getByRole("checkbox",{name:/Existing task/}).uncheck();
  assert.equal(await article.getByRole("progressbar").getAttribute("aria-valuenow"),percent);
  await selectHabit(page,"Existing habit");
  await calendar.getByRole("button",{name:yesterday+" · Completed",exact:true}).waitFor();
  await browse.tap();
  await chooser.getByText("Reading",{exact:true}).waitFor();
  await chooser.getByText("Uncategorized",{exact:true}).filter({visible:true}).waitFor();
  assert.match(await chooser.innerText(),/Long term/);
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/browser.png"});
  await chooser.getByLabel("Search goals").fill("books");
  await chooser.getByRole("button",{name:/Read books/}).press("Enter");
  await measurable.waitFor();
  assert.equal(await calendar.count(),1);
  await browse.click();
  await chooser.getByText("Manage categories").click();
  page.once("dialog",d=>d.accept());
  await chooser.getByRole("button",{name:"Remove Reading"}).click();
  await chooser.getByRole("button",{name:"Remove Reading"}).waitFor({state:"hidden"});
  await chooser.getByText("Browse goals").click();
  await chooser.getByRole("button",{name:/Edited milestone outcome/}).tap();
  await article.getByText(/Uncategorized · Long term/).waitFor();
  assert.equal(tables.goals[0].category_id,null);
  const grid = calendar.getByRole("button",{name:/^\d{4}-\d{2}-\d{2} · (Completed|Before creation|Missed)$/});
  assert.equal(await calendar.locator("[data-weeks='26'] [data-state]").count(),182);
  assert.equal(await page.getByRole("tooltip").count(),0);
  await grid.last().focus();
  await page.keyboard.press("ArrowUp");
  assert(await grid.nth(-2).evaluate(el=>document.activeElement===el));
  assert.match(await page.getByRole("tooltip").innerText(),/Completed/);
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("tooltip").count(),0);
  const completion=page.getByRole("region",{name:"Weekly completion"});
  assert.equal(await completion.getByRole("progressbar").count(),2);
  assert.equal(await completion.getByRole("progressbar",{name:"Habits"}).getAttribute("aria-valuenow"),"100");
  for (const [width,height] of [[1920,1080],[1535,825],[1366,768],[1280,720],[1024,640],[960,540],[768,1024],[640,760],[390,720],[320,640]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>window.scrollTo(0,0));
    await pause(120);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,"page width "+width);
    assert.equal(await scroller.evaluate(el=>getComputedStyle(el).scrollSnapType),"none");
    if(width<=390) {
      await chart.getByRole("button",{name:today+" · Daily Score 67/100"}).tap();
      assert.match(await chart.locator("output").innerText(),/67\/100/);
      await grid.last().tap();
      assert.match(await page.getByRole("tooltip").innerText(),/Completed/);
      assert.equal(await calendar.locator("[data-weeks='10'] [data-state]").count(),70);
      if(width===390 && process.env.ATLAS_TEST_SCREENSHOTS) await calendar.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-history-mobile.png"});
      await page.keyboard.press("Escape");
      await page.evaluate(()=>window.scrollTo(0,0));
    }
    await page.mouse.move(width-80,280);
    await page.mouse.wheel(0,300);
    await pause(200);
    assert.ok(await page.evaluate(()=>scrollY>0 || document.documentElement.scrollHeight<=innerHeight),"document scroll "+width);
    await page.getByText("Atlas Insight",{exact:true}).scrollIntoViewIfNeeded();
    if(process.env.ATLAS_TEST_SCREENSHOTS && [1366,390].includes(width))
      await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/progress-"+width+".png",fullPage:true});
    await openGoal();
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
  }
  await page.setViewportSize({width:1366,height:768});
  await page.evaluate(()=>window.scrollTo(0,0));
  for (const [name, text] of [
    ["Week", "Last 7 days"],
    ["Month", "Last 30 days"],
    ["12 weeks", "Last 12 weeks"],
    ["Year", "Calendar year"],
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(
      await chart.getByText(text, { exact: true }).isVisible(),
      true,
      `${name}: graph period changes`,
    );
    const points=chart.locator("button[tabindex]");
    assert.equal(await points.count(),name==="Week"?7:name==="Month"?30:name==="Year"?Number(today.slice(5,7)):12);
    await points.last().hover();
    assert.match(await chart.locator("output").innerText(),/67\/100/);
    await points.first().press("Enter");
    if(await points.count()>1) assert.match(await chart.locator("output").innerText(),/No plan/);
    await points.first().focus();
    await page.keyboard.press("ArrowRight");
    if(await points.count()>1) assert(await points.nth(1).evaluate(el=>document.activeElement===el));
    await page.keyboard.press("Escape");
    assert.equal(await chart.locator("output").count(),0);
  }

  // Include old tombstones so the most recent 200 days span several server pages.
  const oldRows=Array.from({length:1001},(_,i)=>({id:crypto.randomUUID(),user_id:userId,habit_id:secondHabit,
    completion_date:new Date(Date.now()-(i+300)*86400000).toISOString().slice(0,10),revision:1,deleted_at:now}));
  tables.habit_completions.unshift(...oldRows);
  const start = new Date(Date.now()-199*86400000).toISOString().slice(0,10);
  tables.habits[0].started_on=start;
  for(let n=2;n<200;n++) tables.habit_completions.push({id:crypto.randomUUID(),user_id:userId,habit_id:tables.habits[0].id,
    completion_date:new Date(Date.now()-n*86400000).toISOString().slice(0,10),revision:1,deleted_at:null});
  tables.tasks.push({...tables.tasks[0],id:crypto.randomUUID(),title:"Historical score fixture",
    task_date:`${Number(today.slice(0,4))-1}-02-01`,completed_at:now});
  await page.reload();
  await page.getByRole("button",{name:"Progress",exact:true}).click();
  await calendar.getByText("200 days",{exact:true}).first().waitFor();
  assert(requests.some(r=>r.table==="habit_completions" && r.params.offset==="1000"));
  if(process.env.ATLAS_TEST_SCREENSHOTS) {
    await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-history-desktop.png",fullPage:true});
    await calendar.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-history-long.png"});
    await calendar.getByRole("button",{name:/ · Browse habits$/}).click();
    await page.getByRole("dialog",{name:"Habit browser"}).screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-history-picker.png"});
    await page.keyboard.press("Escape");
  }
  await calendar.getByRole("button",{name:"Earlier weeks"}).click();
  await calendar.getByRole("button",{name:start+" · Completed"}).waitFor();
  const dates=await calendar.locator("[data-date]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-date")));
  await selectHabit(page,"Second routine");
  assert.deepEqual(await calendar.locator("[data-date]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-date"))),dates);
  await selectHabit(page,"Existing habit");
  await calendar.getByRole("button",{name:"Latest",exact:true}).tap();
  await calendar.getByRole("button",{name:today+" · Completed"}).waitFor();
  const nav=chart.getByRole("group",{name:"Score history navigation"});
  const chartHeader=nav.locator("../../..");
  assert(await chartHeader.getByRole("button",{name:"Week",exact:true}).isVisible());
  assert.equal(await nav.locator("[data-score-range]").evaluate(el=>el.getBoundingClientRect().width),1);
  const previousRange=nav.getByRole("button",{name:"Previous range"});
  const nextRange=nav.getByRole("button",{name:"Next range"});
  for(const name of ["Week","Month","12 weeks","Year"]) {
    await chart.getByRole("button",{name,exact:true}).click();
    const latest=await nav.locator("[data-score-range]").innerText();
    assert(await nextRange.isDisabled());
    await previousRange.click();
    assert.notEqual(await nav.locator("[data-score-range]").innerText(),latest);
    await chart.getByText("Range average",{exact:true}).waitFor();
    if(name==="Year") {
      assert.equal(await chart.locator("button[tabindex]").count(),12);
      await chart.getByRole("button",{name:/02-01.*Average 100/}).waitFor();
      assert(await previousRange.isDisabled());
    }
    await nextRange.click();
    assert.equal(await nav.locator("[data-score-range]").innerText(),latest);
    await previousRange.click();
    await chart.getByRole("button",{name:"Latest",exact:true}).click();
    assert.equal(await nav.locator("[data-score-range]").innerText(),latest);
    assert(await nextRange.isDisabled());
  }
  console.log("PASS: all four ranges page backward, forward and Latest, with historical scores and navigation bounds");
  const editedMilestoneCard = page.getByRole("article", { name: "Edited milestone outcome", exact: true });
  await editedMilestoneCard.locator("summary").filter({ hasText: "Details" }).click();
  await editedMilestoneCard.getByRole("button",{name:"Unlink Second routine"}).click();
  await calendar.getByRole("button",{name:/ · Browse habits$/}).waitFor();
  await editedMilestoneCard.getByRole("button",{name:"Unlink Existing task"}).click();
  await editedMilestoneCard.getByRole("button",{name:"Unlink Existing task"}).waitFor({state:"hidden"});
  assert.equal(tables.goal_task_links.length,0);
  assert.equal(tables.goal_habit_links.length,1);
  page.once("dialog", (dialog) => dialog.dismiss());
  await editedMilestoneCard.getByRole("button", { name: "Delete", exact: true }).last().click();
  assert.equal(tables.goals[0].deleted_at, null, "cancel keeps the goal");
  page.once("dialog", (dialog) => dialog.accept());
  await editedMilestoneCard.getByRole("button", { name: "Delete", exact: true }).last().click();
  await editedMilestoneCard.waitFor({ state: "hidden" });
  assert.ok(tables.goals[0].deleted_at, "confirmed deletion persists");
  console.log("PASS: visible deletion control, cancel and confirmed delete");

  // Hydration uses the real UI and repository against this isolated API.
  const addHabitForm=page.getByPlaceholder("Add a habit").locator("..");
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await page.getByRole("button",{name:"+ Add habit",exact:true}).click();
  await page.getByPlaceholder("Add a habit").fill("Read a page");
  assert.equal(await addHabitForm.getByRole("switch",{name:"Counter habit"}).count(),0);
  if(process.env.ATLAS_TEST_SCREENSHOTS) await addHabitForm.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/counter271-standard-create.png"});
  await page.getByRole("button",{name:"Add",exact:true}).click();
  await page.getByText("Read a page",{exact:true}).filter({visible:true}).waitFor();
  await page.getByRole("button",{name:"+ Add habit",exact:true}).click();
  await page.getByPlaceholder("Add a habit").fill("Water test");
  await addHabitForm.getByText("More options",{exact:true}).click();
  if(process.env.ATLAS_TEST_SCREENSHOTS) await addHabitForm.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/counter271-expanded-disabled.png"});
  await addHabitForm.getByRole("switch",{name:"Counter habit"}).click();
  await addHabitForm.getByRole("button",{name:"Hydration",exact:true}).click();
  await addHabitForm.getByLabel("Daily target (mL)").fill("2600");
  await addHabitForm.getByRole("button",{name:"+ Save a quick amount"}).click();
  if(process.env.ATLAS_TEST_SCREENSHOTS) await addHabitForm.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/counter271-hydration-create.png"});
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
  assert.equal(await options.getByRole("button",{name:"More options"}).getAttribute("aria-expanded"),"false");
  assert.equal(await options.getByRole("group",{name:"Repeat days"}).count(),0);
  await options.getByRole("button",{name:"More options"}).click();
  await options.getByLabel("Daily target (mL)").fill("3000");
  await options.getByRole("button",{name:"Sunday",exact:true}).click();
  await options.getByRole("button",{name:"Save options",exact:true}).click();
  await water.getByText("1.95 / 2.6 L",{exact:true}).waitFor();
  await page.waitForTimeout(800);
  assert.equal(savedWater.tracking_rules.length,2);
  assert.equal(savedWater.tracking_rules[0].targetMl,2600,"historical rule stays unchanged");
  assert.equal(savedWater.tracking_rules[1].targetMl,3000);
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

  const rootHabit=tables.habits.find(h=>h.name==="Existing habit");
  const waitForChange=async predicate=>{
    for(let i=0;i<60 && !predicate();i++) await pause(100);
    assert(predicate(),"Habit action persisted through the API");
  };
  const existingOptions=page.getByRole("button",{name:"Options for Existing habit",exact:true});
  const optionsFor=async name=>{
    await page.getByRole("button",{name:"Options for "+name,exact:true}).click();
    await options.waitFor();
  };
  const skip=options.getByRole("button",{name:"Skip today",exact:true});
  const existingCompletion=()=>tables.habit_completions.some(row=>
    row.habit_id===rootHabit.id && row.completion_date===today && !row.deleted_at);
  const originallyComplete=existingCompletion();
  if(!originallyComplete) await page.getByRole("button",{name:"Mark Existing habit complete for "+today}).click();
  await waitForChange(existingCompletion);
  await optionsFor("Existing habit");
  await options.getByRole("button",{name:"Pause habit",exact:true}).waitFor();
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-exemption-options.png"});
  let releaseRefresh;
  let startRefresh;
  const refreshStarted=new Promise(resolve=>{startRefresh=resolve});
  const refreshReleased=new Promise(resolve=>{releaseRefresh=resolve});
  holdHabitRefresh={started:startRefresh,release:refreshReleased};
  const oldResponse=page.waitForResponse(response=>response.url().includes("/rest/v1/habits?") &&
    response.request().method()==="GET");
  try {
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await Promise.race([refreshStarted,pause(5000).then(()=>{throw Error("The delayed habit refresh did not start")})]);
    await skip.click();
    await options.waitFor({state:"hidden"});
    await waitForChange(()=>rootHabit.exemptions?.skipped.includes(today));
  } finally {
    holdHabitRefresh=undefined;
    releaseRefresh();
  }
  await oldResponse;
  await page.waitForTimeout(300);
  await page.getByRole("button",{name:"Undo Existing habit",exact:true}).waitFor();
  assert(existingCompletion());
  assert.deepEqual(await page.getByRole("button",{name:/^Options for (Existing habit|Read a page|Water test)$/}).evaluateAll(nodes=>nodes.map(node=>node.getAttribute("aria-label"))),
    ["Options for Read a page","Options for Water test","Options for Existing habit"]);
  const otherTab=await context.newPage();
  await otherTab.goto(origin);
  await otherTab.getByRole("button",{name:"Planning",exact:true}).click();
  await otherTab.getByRole("button",{name:"Undo Existing habit",exact:true}).waitFor();
  await page.bringToFront();
  await page.reload();
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await page.getByRole("button",{name:"Undo Existing habit",exact:true}).click();
  await waitForChange(()=>rootHabit.exemptions?.skipped.length===0);
  await page.getByRole("button",{name:"Mark Existing habit incomplete for "+today}).waitFor();
  assert.deepEqual(await page.getByRole("button",{name:/^Options for (Existing habit|Read a page|Water test)$/}).evaluateAll(nodes=>nodes.map(node=>node.getAttribute("aria-label"))),
    ["Options for Existing habit","Options for Read a page","Options for Water test"]);
  await otherTab.bringToFront();
  await otherTab.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await otherTab.getByRole("button",{name:"Mark Existing habit incomplete for "+today}).waitFor();
  await otherTab.close();
  await page.bringToFront();

  await optionsFor("Water test");
  await options.getByRole("button",{name:"Pause habit",exact:true}).click();
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-pause-date.png"});
  await options.getByRole("button",{name:"Pause indefinitely"}).click();
  await waitForChange(()=>savedWater.exemptions?.pauses.some(pause=>pause.until===null));
  const resume=page.getByRole("button",{name:"Resume Water test",exact:true});
  await resume.waitFor();
  assert.equal(await water.count(),0);
  assert.equal(savedWater.drink_entries.reduce((total,entry)=>total+entry.amountMl,0),1950);
  await optionsFor("Existing habit");
  await skip.click();
  await waitForChange(()=>rootHabit.exemptions?.skipped.includes(today));
  const row=page.locator('[data-exemption="Skipped"]');
  const radius=await row.getByText("Skipped",{exact:true}).evaluate(element=>getComputedStyle(element).borderRadius);
  assert.equal(radius,"999px");
  const regularDots=page.getByRole("button",{name:"Options for Read a page",exact:true});
  const exemptDots=page.getByRole("button",{name:"Options for Existing habit",exact:true});
  assert(Math.abs((await regularDots.boundingBox()).x-(await exemptDots.boundingBox()).x)<=1);
  assert(Math.abs((await row.boundingBox()).height-(await regularDots.locator("..").boundingBox()).height)<=1);
  await page.waitForTimeout(550);
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-exempt-list.png",fullPage:true});
  const dueTasks=tables.tasks.filter(task=>!task.deleted_at && task.task_date===today);
  const dueHabits=tables.habits.filter(habit=>!habit.deleted_at && habit.started_on<=today &&
    habit.id!==rootHabit.id && habit.id!==savedWater.id);
  const done=dueTasks.filter(task=>task.completed_at).length+dueHabits.filter(habit=>
    tables.habit_completions.some(entry=>entry.habit_id===habit.id && !entry.deleted_at && entry.completion_date===today)).length;
  const planned=dueTasks.length+dueHabits.length;
  const expectedScore=Math.round(100*done/planned);
  const remaining=planned-done;
  await page.getByText("Day Overview",{exact:true}).locator("..").getByText(String(expectedScore),{exact:true}).first().waitFor();
  await page.getByRole("button",{name:"Home",exact:true}).click();
  await page.getByRole("heading",{name:remaining===1?"1 item remaining":remaining+" items remaining",exact:true}).waitFor();
  await page.getByRole("button",{name:"Progress",exact:true}).click();
  await page.getByRole("button",{name:today+" · Daily Score "+expectedScore+"/100",exact:true}).waitFor();
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await resume.click();
  await waitForChange(()=>savedWater.exemptions.pauses.length===0);
  await water.getByText("1.95 / 2.6 L",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Undo Existing habit",exact:true}).click();
  await waitForChange(()=>rootHabit.exemptions?.skipped.length===0);

  const future=new Date(today+"T12:00:00Z");
  future.setUTCDate(future.getUTCDate()+2);
  const resumeDate=future.toISOString().slice(0,10);
  await optionsFor("Existing habit");
  await options.getByRole("button",{name:"Pause habit",exact:true}).click();
  await options.getByLabel("Resume on",{exact:true}).fill(resumeDate);
  await options.getByLabel("Resume on",{exact:true}).press("Enter");
  await waitForChange(()=>rootHabit.exemptions.pauses[0]?.until===resumeDate);
  await page.getByRole("button",{name:"Resume Existing habit",exact:true}).waitFor();
  const pausedDate=page.locator('time[datetime="'+resumeDate+'"]');
  await pausedDate.waitFor();
  const expectedDate=new Date(resumeDate+"T12:00:00").toLocaleDateString(undefined,{
    month:"short",day:"numeric",year:resumeDate.slice(0,4)===today.slice(0,4)?undefined:"numeric",
  });
  assert.equal(await pausedDate.innerText(),"Resumes "+expectedDate);
  const futureContext=await browser.newContext({storageState:await context.storageState()});
  const futureTab=await futureContext.newPage();
  await futureTab.clock.setFixedTime(new Date(resumeDate+"T12:00:00"));
  await futureTab.goto(origin);
  await futureTab.getByRole("button",{name:"Planning",exact:true}).click();
  await futureTab.getByRole("button",{name:"Mark Existing habit complete for "+resumeDate}).waitFor();
  await futureContext.close();
  await page.bringToFront();
  await page.getByRole("button",{name:"Resume Existing habit",exact:true}).click();
  await waitForChange(()=>rootHabit.exemptions.pauses.length===0);
  await existingOptions.waitFor();
  if(!originallyComplete) {
    await page.getByRole("button",{name:"Mark Existing habit incomplete for "+today}).click();
    await waitForChange(()=>!existingCompletion());
  }
  await page.getByRole("button",{name:"Delete Read a page",exact:true}).click();
  await page.getByRole("button",{name:"Cancel",exact:true}).filter({visible:true}).click();
  await page.getByRole("button",{name:"Options for Read a page",exact:true}).waitFor();
  await page.getByRole("button",{name:"Delete Read a page",exact:true}).click();
  await page.getByRole("button",{name:"Delete",exact:true}).filter({visible:true}).click();
  await waitForChange(()=>tables.habits.find(h=>h.name==="Read a page").deleted_at);
  await page.getByRole("button",{name:"Options for Read a page",exact:true}).waitFor({state:"hidden"});
  const longName="A deliberate habit name with enough words to exercise the paused row in a narrow Planning column";
  await optionsFor("Existing habit");
  await options.getByRole("textbox",{name:"Habit name",exact:true}).fill(longName);
  await options.getByRole("button",{name:"Save options",exact:true}).click();
  await waitForChange(()=>rootHabit.name===longName);
  await optionsFor(longName);
  await options.getByRole("button",{name:"Pause habit",exact:true}).click();
  const nextYear=(Number(today.slice(0,4))+1)+"-01-03";
  await options.getByLabel("Resume on",{exact:true}).fill(nextYear);
  await options.getByRole("button",{name:"Pause until date"}).click();
  await waitForChange(()=>rootHabit.exemptions.pauses[0]?.until===nextYear);
  await page.setViewportSize({width:1024,height:690});
  const longRow=page.locator('[data-exemption="Paused"]').filter({hasText:longName});
  assert.equal(await longRow.locator("time").getAttribute("datetime"),nextYear);
  assert.match(await longRow.locator("time").innerText(),new RegExp(nextYear.slice(0,4)));
  assert(await longRow.evaluate(element=>element.scrollWidth<=element.clientWidth));
  if(process.env.ATLAS_TEST_SCREENSHOTS) await longRow.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/habit-exempt-long-name.png"});
  await page.getByRole("button",{name:"Resume "+longName,exact:true}).click();
  await waitForChange(()=>rootHabit.exemptions.pauses.length===0);
  await optionsFor(longName);
  await options.getByRole("textbox",{name:"Habit name",exact:true}).fill("Existing habit");
  await options.getByRole("button",{name:"Save options",exact:true}).click();
  await waitForChange(()=>rootHabit.name==="Existing habit");
  await page.setViewportSize({width:1440,height:900});
  console.log("PASS: habit skip/undo, completion preservation, ordering, two-tab sync, hydration pause/manual resume, future automatic resume, and delete confirmation/cancellation");

  // Generic counters use the same amount rows, with fractional quantities and their own target.
  await page.getByRole("button",{name:"+ Add habit",exact:true}).click();
  await page.getByPlaceholder("Add a habit").fill("Read a book");
  await addHabitForm.getByRole("button",{name:"More options"}).click();
  await addHabitForm.getByRole("switch",{name:"Counter habit"}).click();
  await addHabitForm.getByLabel("Daily target",{exact:true}).fill("10.5");
  await addHabitForm.getByLabel(/Unit/).fill("pages");
  await addHabitForm.getByRole("button",{name:"+ Save a quick amount"}).click();
  await addHabitForm.getByLabel("Quick amount 1",{exact:true}).fill("5.25");
  await addHabitForm.getByRole("button",{name:"+ Save a quick amount"}).click();
  await addHabitForm.getByLabel("Quick amount label 2",{exact:true}).fill("Half a page");
  await addHabitForm.getByLabel("Quick amount 2",{exact:true}).fill("0.5");
  assert.equal(await addHabitForm.getByLabel("Daily target",{exact:true}).getAttribute("step"),"any");
  const amountColumn=await addHabitForm.getByText("Amount",{exact:true}).boundingBox();
  const amountField=await addHabitForm.getByLabel("Quick amount 1",{exact:true}).boundingBox();
  assert(Math.abs(amountColumn.x-amountField.x)<=1,"Saved amount heading aligns with its fields");
  if(process.env.ATLAS_TEST_SCREENSHOTS) await addHabitForm.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/counter-create.png"});
  await page.getByRole("button",{name:"Add",exact:true}).click();
  const book=page.getByRole("region",{name:"Read a book amount tracking"});
  const bookQuick=book.getByRole("button",{name:"Log 5.25 pages",exact:true});
  await bookQuick.click();
  await book.getByText("5.25 / 10.5 pages",{exact:true}).waitFor();
  await bookQuick.click();
  await book.getByText("Target reached",{exact:true}).waitFor();
  await waitForChange(()=>tables.habits.find(h=>h.name==="Read a book")?.drink_entries?.length===2);
  assert.equal(tables.habit_completions.filter(h=>h.habit_id===tables.habits.find(h=>h.name==="Read a book").id).length,0);
  await book.getByRole("button",{name:"Log",exact:true}).click();
  await book.getByRole("button",{name:"Edit 5.25 pages entry",exact:true}).first().click();
  await book.getByLabel("Correct amount (pages)",{exact:true}).fill("3.75");
  if(process.env.ATLAS_TEST_SCREENSHOTS) await book.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/counter271-correction.png"});
  await book.getByRole("button",{name:"Save correction"}).click();
  await book.getByText("9 / 10.5 pages",{exact:true}).waitFor();
  await book.getByRole("button",{name:"Custom amount",exact:true}).click();
  await book.getByLabel("Amount (pages)",{exact:true}).fill("1.5");
  if(process.env.ATLAS_TEST_SCREENSHOTS) await book.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/counter271-custom.png"});
  await book.getByRole("button",{name:"Log amount",exact:true}).click();
  await book.getByText("Target reached",{exact:true}).waitFor();
  await book.getByRole("button",{name:"Remove 1.5 pages entry",exact:true}).click();
  await book.getByText("9 / 10.5 pages",{exact:true}).waitFor();
  await waitForChange(()=>tables.habits.find(h=>h.name==="Read a book").drink_entries.reduce((sum,e)=>sum+e.amountMl,0)===9);
  if(process.env.ATLAS_TEST_SCREENSHOTS) await book.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/counter-logger.png"});
  await page.reload();
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await book.getByText("9 / 10.5 pages",{exact:true}).waitFor();
  await optionsFor("Read a book");
  await options.getByRole("button",{name:"More options"}).click();
  await options.getByLabel("Daily target",{exact:true}).fill("20");
  await options.getByRole("button",{name:"Save options",exact:true}).click();
  await waitForChange(()=>tables.habits.find(h=>h.name==="Read a book").tracking_rules.at(-1).counter?.target===20);
  await book.getByText("9 / 10.5 pages",{exact:true}).waitFor();
  await optionsFor("Read a book");
  await options.getByRole("button",{name:"Skip today",exact:true}).click();
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.locator('[data-exemption="Skipped"]').filter({hasText:"Read a book"}).screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/counter271-skipped.png"});
  await page.getByRole("button",{name:"Undo Read a book",exact:true}).click();
  await book.getByText("9 / 10.5 pages",{exact:true}).waitFor();
  await optionsFor("Read a book");
  await options.getByRole("button",{name:"Pause habit",exact:true}).click();
  await options.getByRole("button",{name:"Pause indefinitely"}).click();
  await waitForChange(()=>tables.habits.find(h=>h.name==="Read a book").exemptions?.pauses.some(pause=>pause.until===null));
  if(process.env.ATLAS_TEST_SCREENSHOTS) await page.locator('[data-exemption="Paused"]').filter({hasText:"Read a book"}).screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/counter271-paused.png"});
  const counterTab=await context.newPage();
  await counterTab.goto(origin);
  await counterTab.getByRole("button",{name:"Planning",exact:true}).click();
  await counterTab.getByRole("button",{name:"Resume Read a book",exact:true}).click();
  await counterTab.getByText("9 / 10.5 pages",{exact:true}).waitFor();
  await waitForChange(()=>tables.habits.find(h=>h.name==="Read a book").exemptions.pauses.length===0);
  await counterTab.close();
  await page.bringToFront();
  await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await book.getByText("9 / 10.5 pages",{exact:true}).waitFor();
  console.log("PASS: generic counter creation, direct quick add, decimal completion, edit, remove, reload, target history and skip/undo");

  // Convert a saved habit in every direction while today has no records.
  await page.getByRole("button",{name:"+ Add habit",exact:true}).click();
  await page.getByPlaceholder("Add a habit").fill("Convert this habit");
  await page.getByRole("button",{name:"Add",exact:true}).click();
  await waitForChange(()=>tables.habits.some(h=>h.name==="Convert this habit"));
  const converted=tables.habits.find(h=>h.name==="Convert this habit");
  const originalPosition=converted.position;
  const convertedRow=page.getByRole("region",{name:"Convert this habit amount tracking"});
  const convertedOptions=async()=>{
    await optionsFor("Convert this habit");
    await options.getByRole("button",{name:"More options"}).click();
  };
  const saveConverted=async()=>{
    await options.getByRole("button",{name:"Save options",exact:true}).click();
    await options.waitFor({state:"hidden"});
  };
  const counterToggle=options.getByRole("switch",{name:"Counter habit",exact:true});
  const hydrationPreset=options.getByRole("button",{name:"Hydration",exact:true});
  await convertedOptions();
  await counterToggle.click();
  await options.getByLabel("Daily target",{exact:true}).fill("4.125");
  await options.getByLabel(/Unit/).fill("pages");
  await options.getByText("This habit type takes effect today.",{exact:true}).waitFor();
  await saveConverted();
  await convertedRow.getByText("0 / 4.125 pages",{exact:true}).waitFor();
  await waitForChange(()=>converted.tracking_rules.at(-1)?.counter?.target===4.125);
  await page.reload();
  await page.getByRole("button",{name:"Planning",exact:true}).click();
  await convertedOptions();
  assert.equal(await options.getByLabel("Daily target",{exact:true}).inputValue(),"4.125");
  await hydrationPreset.click();
  await saveConverted();
  await convertedRow.getByText("0 / 2.6 L",{exact:true}).waitFor();
  await waitForChange(()=>converted.tracking_rules.at(-1)?.targetMl===2600);
  await convertedOptions();
  assert.equal(await hydrationPreset.getAttribute("aria-pressed"),"true");
  assert.equal(await options.getByRole("switch",{name:"Hydration bonus"}).count(),0);
  await hydrationPreset.click();
  await saveConverted();
  await convertedRow.getByText("0 / 10",{exact:true}).waitFor();
  await convertedOptions();
  await counterToggle.click();
  await saveConverted();
  await page.getByRole("button",{name:"Mark Convert this habit complete for "+today}).waitFor();
  await convertedOptions();
  await counterToggle.click();
  await hydrationPreset.click();
  await saveConverted();
  await convertedRow.getByText("0 / 2.6 L",{exact:true}).waitFor();
  await convertedOptions();
  await counterToggle.click();
  await saveConverted();
  await page.getByRole("button",{name:"Mark Convert this habit complete for "+today}).click();
  await waitForChange(()=>tables.habit_completions.some(row=>row.habit_id===converted.id && row.completion_date===today && !row.deleted_at));
  await convertedOptions();
  await counterToggle.click();
  await options.getByText(/Today’s records will stay as they are/).waitFor();
  await saveConverted();
  await page.getByRole("button",{name:"Mark Convert this habit incomplete for "+today}).waitFor();
  await waitForChange(()=>Boolean(converted.tracking_rules.at(-1)?.counter));
  assert(converted.tracking_rules.at(-1).effectiveFrom>today);
  assert.equal(converted.position,originalPosition);
  await convertedOptions();
  assert.equal(await counterToggle.getAttribute("aria-checked"),"true","reopening shows the scheduled type");
  await options.getByRole("button",{name:"Cancel",exact:true}).click();
  console.log("PASS: immediate type conversion in every direction, reload, retained identity/order, and deferral when today has a check-off");

  await page.getByRole("button",{name:"+ Add habit",exact:true}).click();
  await page.getByPlaceholder("Add a habit").fill("Counter on a rest day");
  const weekdayToday=new Date(today+"T12:00:00").toLocaleDateString("en-US",{weekday:"long"});
  await addHabitForm.getByRole("button",{name:weekdayToday,exact:true}).click();
  await addHabitForm.getByRole("button",{name:"More options"}).click();
  await addHabitForm.getByRole("switch",{name:"Counter habit"}).click();
  await page.getByRole("button",{name:"Add",exact:true}).click();
  const offDay=page.getByRole("region",{name:"Counter on a rest day amount tracking"});
  await offDay.getByText("Not scheduled",{exact:true}).waitFor();
  assert.equal(await offDay.getByRole("button",{name:"Log",exact:true}).count(),0);
  await offDay.getByRole("button",{name:"Details",exact:true}).click();
  await offDay.getByText("No check-in scheduled.",{exact:true}).waitFor();
  if(process.env.ATLAS_TEST_SCREENSHOTS) await offDay.screenshot({path:process.env.ATLAS_TEST_SCREENSHOTS+"/counter271-unscheduled.png"});
  console.log("PASS: unscheduled counters stay visible with read-only details");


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

  // Clear the cookie session before opening a fresh callback page. Reuse the
  // browser context so this also runs in constrained single-process Chromium.
  const callbackContext = context;
  await callbackContext.clearCookies();
  await callbackContext.addCookies([
    {
      name: "sb-127-auth-token-code-verifier",
      value: `base64-${Buffer.from(JSON.stringify("isolated-verifier")).toString("base64url")}`,
      url: origin,
    },
  ]);
  const callbackPage = await callbackContext.newPage();
  await callbackPage.goto(`${origin}/auth/callback?code=isolated-code&next=/`);
  await callbackPage.waitForURL(`${origin}/`);
  await callbackPage
    .getByRole("button", { name: "Progress", exact: true })
    .click();
  await callbackPage
    .getByRole("article", { name: "Read books", exact: true })
    .waitFor();
  assert.equal(new URL(callbackPage.url()).origin, origin);
  await callbackPage.close();
  // A second signed-in account on the same browser must never restore the first account's draft.
  await context.clearCookies();
  await page.goto(`${origin}/standby`);
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  activeUserId = otherId;
  await page.getByLabel("Email", { exact: true }).fill("other@example.invalid");
  await page.locator('input[type="password"]').fill("Isolated-test-password");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.waitForURL(`${origin}/`);
  await page.getByRole("button",{name:"Progress",exact:true}).click();
  await page.getByText(/No goals yet/).filter({visible:true}).first().waitFor();
  assert.equal(await page.getByText("Read books",{exact:true}).count(),0);
  await page.getByRole("button",{name:"Home",exact:true}).click();
  await page.getByRole("region",{name:"Quick Notes",exact:true}).getByRole("button",{name:"Add a note",exact:true}).waitFor();
  assert.equal(tables.quick_notes.length,1,"first account still has its saved note");

  await page.getByRole("button",{name:"Planning",exact:true}).click();
  assert.equal(await page.getByRole("region",{name:"Water test amount tracking"}).count(),0);
  assert.equal(await page.getByRole("region",{name:"Read a book amount tracking"}).count(),0);
  await page.goto(`${origin}/standby`);
  await page.getByRole("button", { name: "Open Focus" }).click();
  await page.getByText("Timer setup", { exact: true }).waitFor();
  assert.equal(await page.getByRole("combobox", { name: "Linked task" }).inputValue(), "");
  assert.equal(await page.getByRole("timer").innerText(), "25:00");
  await page.getByRole("navigation", { name: "Standby" }).getByRole("button", { name: "Studio" }).click();
  assert.equal(await page.getByRole("textbox", { name: /Development notes/ }).inputValue(), "");
  console.log("PASS: second account cannot see the first account's draft, link, or timer");
  console.log(
    "PASS: callback exchange, session cookies, AuthProvider and cloud Goals initialization",
  );
  assert.equal(pageErrors.length, 0, pageErrors.join("\n"));
  assert.ok(
    requests.some(
      (request) =>
        request.table === "goals" &&
        request.method === "PATCH" &&
        request.params.revision,
    ),
    "edits retain revision checks",
  );
  console.log(
    "PASS: goal creation/editing (both types), validation/server errors, status/selects, milestones, linking, persistence, modal focus/Escape/Cancel, continuous scrolling, grid keyboard controls, ten desktop and mobile viewport sizes, chart filters.",
  );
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
