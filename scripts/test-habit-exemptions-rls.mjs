import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";

const {PGlite}=createRequire(resolve(process.argv[2],"package.json"))("@electric-sql/pglite");
const db=new PGlite();
const a="00000000-0000-4000-8000-000000000001";
const b="00000000-0000-4000-8000-000000000002";
const load=name=>readFileSync("supabase/migrations/"+name+".sql","utf8");
const rows=async sql=>(await db.query(sql)).rows;

await db.exec(`create role authenticated; create role anon; create role service_role;
create schema auth;
create table auth.users(id uuid primary key, email text);
grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select current_setting('app.uid')::uuid
$$;
${load("202609130001_cloud_foundation").replace("create extension if not exists pgcrypto;","")}
insert into auth.users values ('${a}','a@example.invalid'), ('${b}','b@example.invalid');
set role authenticated;
set app.uid='${a}';
insert into public.habits(id,user_id,name) values ('${a}','${a}','Read');
insert into public.habit_completions(user_id,habit_id,completion_date) values ('${a}','${a}','2026-12-26');
reset role;
${load("20261226161219_habit_exemptions")}
set role authenticated;
set app.uid='${a}';`);
assert.deepEqual(await rows("select exemptions from public.habits"),[{exemptions:{skipped:[],pauses:[]}}]);
const valid={skipped:["2026-12-26"],pauses:[{from:"2026-12-27",until:null}]};
await db.query("update public.habits set exemptions=$1", [JSON.stringify(valid)]);
assert.deepEqual(await rows("select exemptions from public.habits"),[{exemptions:valid}]);
assert.equal((await rows("select id from public.habit_completions")).length,1);
for(const value of [
  {skipped:["2026-02-29"],pauses:[]},
  {skipped:[],pauses:[{from:"2026-12-27",until:"2026-12-27"}]},
  {skipped:[],pauses:[{from:"2026-12-27"}]},
]){
  await assert.rejects(db.query("update public.habits set exemptions=$1",[JSON.stringify(value)]),/check constraint/);
}
await db.exec(`set app.uid='${b}'`);
assert.deepEqual(await rows("select exemptions from public.habits"),[]);
assert.deepEqual(await rows("update public.habits set exemptions=default returning id"),[]);
await db.exec("reset role; set role anon");
await assert.rejects(db.query("select exemptions from public.habits"),/permission denied/);
await db.close();
console.log("PASS: habit exemption migration defaults, owner-only access, date validation, and completion preservation");
