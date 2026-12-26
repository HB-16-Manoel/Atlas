import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";

const {PGlite}=createRequire(resolve(process.argv[2],"package.json"))("@electric-sql/pglite");
const db=new PGlite();
const a="00000000-0000-4000-8000-000000000001";
const b="00000000-0000-4000-8000-000000000002";
const load=name=>readFileSync("supabase/migrations/"+name+".sql","utf8");
const date="2026-12-26";
const oldRule={effectiveFrom:date,targetMl:2600,repeatDays:[0,1,2,3,4,5,6],
  quickAmounts:[{label:"Bottle",amountMl:1200}],hydrationBonus:true};
const originalEntry={id:a,date,amountMl:1200,recordedAt:date+"T12:00:00Z"};

await db.exec(`create role authenticated; create role anon; create role service_role;
create schema auth;
create table auth.users(id uuid primary key, email text);
grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select current_setting('app.uid')::uuid
$$;
${load("202609130001_cloud_foundation").replace("create extension if not exists pgcrypto;","")}
${load("20261219210154_hydration_habits")}
insert into auth.users values ('${a}','a@example.invalid'), ('${b}','b@example.invalid');
set role authenticated;
set app.uid='${a}';`);
await db.query("insert into public.habits(id,user_id,name,tracking_rules,drink_entries) values ($1,$1,'Water',$2,$3)",
  [a,JSON.stringify([oldRule]),JSON.stringify([originalEntry])]);
await db.exec(`reset role;
${load("20261226181755_counter_habits")}
set role authenticated;
set app.uid='${a}';`);
assert.deepEqual((await db.query("select tracking_rules,drink_entries from public.habits")).rows,
  [{tracking_rules:[oldRule],drink_entries:[originalEntry]}]);

const newRule={effectiveFrom:"2026-12-27",targetMl:null,counter:{target:10.5,unit:"pages"},repeatDays:[1,3,5],
  quickAmounts:[{label:"",amountMl:5.25}]};
const entry={id:b,date:"2026-12-27",amountMl:5.25,recordedAt:"2026-12-27T12:00:00Z"};
const update=rule=>db.query("update public.habits set tracking_rules=$1,drink_entries=$2 returning revision",
  [JSON.stringify([oldRule,rule]),JSON.stringify([originalEntry,entry])]);
assert.deepEqual((await update(newRule)).rows,[{revision:2}]);
for(const target of [-1,0,0.0001,100001]) {
  await assert.rejects(update({...newRule,counter:{...newRule.counter,target}}),/check constraint/i);
}
await assert.rejects(update({...newRule,targetMl:2600}),/check constraint/i);
await assert.rejects(update({...newRule,counter:{...newRule.counter,unit:"a".repeat(25)}}),/check constraint/i);
await db.exec(`set app.uid='${b}'`);
assert.deepEqual((await db.query("select id from public.habits")).rows,[]);
assert.deepEqual((await update(newRule)).rows,[]);
await db.exec("reset role; set role anon");
await assert.rejects(db.query("select tracking_rules from public.habits"),/permission denied/);
await db.close();
console.log("PASS: additive Counter migration, hydration preservation, fractional validation and owner isolation");
