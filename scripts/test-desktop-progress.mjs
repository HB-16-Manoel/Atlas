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
const today = new Date().toISOString().slice(0, 10);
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
  goals: [],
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
  } else if (req.method === "DELETE")
    tables[name] = tables[name].filter((row) => !rows.includes(row));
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
  await page.setViewportSize({ width: 1535, height: 825 });
  await page.getByRole("button", { name: "Goals ↓", exact: true }).click();
  const polishedMilestone = page.getByRole("article", { name: "Edited milestone outcome", exact: true });
  const polishedMeasurable = page.getByRole("article", { name: "Read books", exact: true });
  assert.equal(await polishedMilestone.getByText("1 milestone · 2 linked activities").count(), 1);
  if (process.env.ATLAS_TEST_SCREENSHOTS)
    await page.screenshot({ path: `${process.env.ATLAS_TEST_SCREENSHOTS}/goals-collapsed-1535x825.png` });
  await polishedMilestone.locator("summary").filter({ hasText: "Details" }).click();
  await polishedMeasurable.locator("summary").filter({ hasText: "Update value" }).click();
  const deleteRect = await polishedMilestone.getByRole("button", { name: "Delete", exact: true }).last().boundingBox();
  const linksRect = await polishedMilestone.getByText("Linked activity", { exact: true }).boundingBox();
  assert.ok(deleteRect.y > linksRect.y, "goal deletion follows expanded details");
  if (process.env.ATLAS_TEST_SCREENSHOTS)
    await page.screenshot({ path: `${process.env.ATLAS_TEST_SCREENSHOTS}/goals-expanded-1535x825.png` });
  await polishedMilestone.locator("summary").filter({ hasText: "Details" }).click();
  await polishedMeasurable.locator("summary").filter({ hasText: "Update value" }).click();
  const bounds = async () =>
    scroller.evaluate((element) => ({
      height: element.clientHeight,
      width: element.clientWidth,
      scrollHeight: element.scrollHeight,
      scrollWidth: element.scrollWidth,
      top: element.scrollTop,
      body: document.documentElement.scrollHeight,
      viewport: innerHeight,
    }));
  for (const [width, height, label] of [
    [1920, 1280, "tall desktop"],
    [1920, 1080, "1080p"],
    // Reserve 134 px from the 1535×959 screen for Chrome tabs/toolbars and the Windows taskbar.
    [1535, 825, "1535x959 screen with browser chrome and taskbar"],
    [1535, 760, "1535x959 screen with extra browser chrome"],
    [1536, 864, "1536x864"],
    [1440, 900, "900p"],
    [1366, 768, "768p"],
    [1280, 720, "720p"],
    [1024, 640, "compact"],
    [960, 540, "1080p at 200% CSS viewport"],
  ]) {
    await page.setViewportSize({ width, height });
    await scroller.evaluate((element) => element.scrollTo({ top: 0, behavior: "instant" }));
    await pause(200);
    const before = await bounds();
    if (process.env.ATLAS_TEST_SCREENSHOTS && width === 1440)
      await page.screenshot({
        path: `${process.env.ATLAS_TEST_SCREENSHOTS}/analytics-desktop.png`,
      });
    assert.equal(
      before.height,
      height,
      `${label}: scroller uses actual viewport`,
    );
    assert.ok(
      before.body <= height + 1,
      `${label}: document must not form a second scroll area`,
    );
    assert.ok(
      before.scrollWidth <= before.width + 1,
      `${label}: no horizontal overflow`,
    );
    assert.ok(before.top <= 1, `${label}: Analytics begins at top`);
    const insight = page.locator("[data-atlas-insight]");
    if (width === 1535) {
      const analyticsRect = await page.locator('[data-progress-section="analytics"]').boundingBox();
      const insightRect = await insight.boundingBox();
      const consistencyRect = await page.locator("[data-consistency-card]").boundingBox();
      if (height === 825) {
        assert.ok(insightRect.y + insightRect.height <= height - 4,
          "1535x959 screen: Atlas Insight must fit above the browser viewport bottom");
        assert.ok(analyticsRect.height <= height, "target screen: entire Analytics section must fit without scrolling");
        assert.ok(consistencyRect.y + consistencyRect.height <= insightRect.y,
          "Consistency and Atlas Insight do not overlap");
        const chart = await page.locator('[data-progress-section="analytics"] > div:nth-child(2)').boundingBox();
        assert.ok(chart.height <= 248, "Overall Progress card is roughly a quarter shorter");
        const chartDots = page.locator('[data-progress-section="analytics"] span[aria-hidden="true"][style*="left:"]');
        assert.ok(await chartDots.count() >= 2, "populated Daily Score trend renders its points");
        const dot = await chartDots.first().boundingBox();
        assert.ok(dot.width <= 12 && dot.height <= 12, "desktop trend markers are circular and restrained");
        if (process.env.ATLAS_TEST_SCREENSHOTS)
          await page.screenshot({ path: `${process.env.ATLAS_TEST_SCREENSHOTS}/analytics-target-1535x825.png` });
      }
    }
    if (width === 1536) {
      const consistencyRect = await page.locator("[data-consistency-card]").boundingBox();
      const insightRect = await page.locator("[data-atlas-insight]").boundingBox();
      assert.ok(consistencyRect.y + consistencyRect.height <= insightRect.y, "Consistency and Atlas Insight must not overlap");
      if (process.env.ATLAS_TEST_SCREENSHOTS)
        await page.screenshot({ path: `${process.env.ATLAS_TEST_SCREENSHOTS}/analytics-1536x864.png` });
    }
    const snapType = await scroller.evaluate(
      (element) => getComputedStyle(element).scrollSnapType,
    );
    assert.equal(snapType, "y mandatory", `${label}: section scrolling snaps to a section`);
    assert.equal(await page.getByRole("button", { name: "Analytics", exact: true }).count(), 0, "desktop has no return control");
    await scroller.hover();
    if (label === "tall desktop") {
      await page.mouse.wheel(0, 270);
      await pause(650);
      const settled = await bounds();
      const goalsTop = await page.locator('[data-progress-section="goals"]').evaluate(
        (element) => element.offsetTop,
      );
      assert.ok(
        settled.top <= 2 || Math.abs(settled.top - goalsTop) <= 2,
        "wheel idle position settles on a section boundary",
      );
      await scroller.evaluate((element) => element.scrollTo({ top: 0, behavior: "instant" }));
    }
    const consistency = page.locator("[data-consistency-card]");
    let consistencyVisible = false;
    for (let step = 0; step < 40; step++) {
      const rect = await consistency.boundingBox();
      if (rect.y >= 0 && rect.y + rect.height <= height) {
        consistencyVisible = true;
        break;
      }
      await page.mouse.wheel(0, 70);
      await pause(50);
    }
    assert.ok(consistencyVisible, `${label}: entire Consistency card is reachable`);
    // Small deltas model progressive wheel/trackpad scrolling through Analytics,
    // rather than one large jump that could hide a skipped Insight card.
    let insightVisible = false;
    for (let step = 0; step < 40; step++) {
      const rect = await insight.boundingBox();
      if (rect.y >= 0 && rect.y + rect.height <= height) {
        insightVisible = true;
        break;
      }
      await page.mouse.wheel(0, 70);
      await pause(50);
    }
    assert.equal(
      insightVisible,
      true,
      `${label}: all of Atlas Insight is reachable before Goals`,
    );
    const goalsRect = await page
      .locator('[data-progress-section="goals"]')
      .boundingBox();
    assert.ok(
      goalsRect.y >= 0,
      `${label}: scrolling to Insight must not skip Analytics`,
    );
    if (process.env.ATLAS_TEST_SCREENSHOTS && width === 1366)
      await page.screenshot({
        path: `${process.env.ATLAS_TEST_SCREENSHOTS}/analytics-insight-reachable.png`,
      });
    await page.getByRole("button", { name: "Goals ↓", exact: true }).click();
    await pause(150);
    const after = await bounds();
    assert.ok(after.top > 0, `${label}: Goals control scrolls down`);
    await scroller.hover();
    await page.mouse.wheel(0, -10000);
    await pause(550);
    assert.ok(
      (await bounds()).top <= 1,
      `${label}: wheel returns to Analytics`,
    );
    await page.mouse.wheel(0, 10000);
    await pause(550);
    assert.ok((await bounds()).top > 0, `${label}: wheel reaches Goals`);
    await openGoal();
    const modalBounds = await dialog.boundingBox();
    assert.ok(
      modalBounds.y >= 0 && modalBounds.y + modalBounds.height <= height,
      `${label}: editor fits viewport`,
    );
    const backgroundTop = (await bounds()).top;
    await dialog.hover();
    await page.mouse.wheel(0, 10000);
    await pause(100);
    const saveBounds = await dialog
      .getByRole("button", { name: "Save goal", exact: true })
      .boundingBox();
    assert.ok(
      saveBounds.y + saveBounds.height <= height,
      `${label}: modal footer remains reachable`,
    );
    assert.equal(
      (await bounds()).top,
      backgroundTop,
      `${label}: modal scroll does not move the page`,
    );
    if (process.env.ATLAS_TEST_SCREENSHOTS && width === 960)
      await page.screenshot({
        path: `${process.env.ATLAS_TEST_SCREENSHOTS}/editor-short-viewport.png`,
      });
    await page.keyboard.press("Escape");
    console.log(`PASS: ${label}`);
  }
  await scroller.evaluate((element) => element.scrollTo({ top: 0, behavior: "instant" }));
  for (const [name, text] of [
    ["Week", "Last 7 days"],
    ["Month", "Last 30 days"],
    ["3 Months", "Last 12 weeks"],
    ["Year", "Last 12 months"],
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(
      await page.getByText(text, { exact: true }).isVisible(),
      true,
      `${name}: graph period changes`,
    );
  }
  await page.getByRole("button", { name: "Goals ↓", exact: true }).click();
  const editedMilestoneCard = page.getByRole("article", { name: "Edited milestone outcome", exact: true });
  await editedMilestoneCard.locator("summary").filter({ hasText: "Details" }).click();
  page.once("dialog", (dialog) => dialog.dismiss());
  await editedMilestoneCard.getByRole("button", { name: "Delete", exact: true }).last().click();
  assert.equal(tables.goals[0].deleted_at, null, "cancel keeps the goal");
  page.once("dialog", (dialog) => dialog.accept());
  await editedMilestoneCard.getByRole("button", { name: "Delete", exact: true }).last().click();
  await editedMilestoneCard.waitFor({ state: "hidden" });
  assert.ok(tables.goals[0].deleted_at, "confirmed deletion persists");
  console.log("PASS: visible deletion control, cancel and confirmed delete");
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
    "PASS: goal creation/editing (both types), validation/server errors, status/selects, milestones, linking, persistence, modal focus/Escape/Cancel, section controls/wheel, ten desktop viewport sizes, chart filters.",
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
