// Isolated PostgreSQL. Pass the path to a temporary @electric-sql/pglite installation.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
const { PGlite } = createRequire(resolve(process.argv[2] ?? ".", "package.json"))("@electric-sql/pglite");
const db = new PGlite();
const migration = file => readFileSync("supabase/migrations/"+file+".sql","utf8");
const a="00000000-0000-4000-8000-000000000001", b="00000000-0000-4000-8000-000000000002";
await db.exec(`
  create role authenticated; create role anon; create schema auth;
  create table auth.users(id uuid primary key);
  insert into auth.users values ('${a}'),('${b}');
  create function auth.uid() returns uuid language sql stable as $$ select current_setting('app.uid')::uuid $$;
  grant usage on schema auth to authenticated;
  create table tasks(id uuid,user_id uuid,unique(id,user_id));
  create table habits(id uuid,user_id uuid,unique(id,user_id));
  ${migration("202609130001_cloud_foundation").split("create table public.profiles")[0].split("create extension")[1].split("pgcrypto;")[1]}
  ${migration("20261017103219_progress_goals")}
  insert into goals(user_id,title,kind) values ('${a}','Old goal','milestone'),('${b}','Other','milestone');
  ${migration("20261215210552_goal_organization")}
  set role authenticated; set app.uid='${a}';
`);
const read=async query=>(await db.query(query)).rows;
assert.deepEqual(await read("select category_id,horizon from goals"),[{category_id:null,horizon:null}]);
await db.exec(`insert into goal_categories(id,user_id,name) values ('${a}','${a}','Books');
update goals set category_id='${a}', horizon='long', target_date='2028-05-01';
update goal_categories set name='Reading';
set app.uid='${b}';`);
assert.deepEqual(await read("select * from goal_categories"),[]);
assert.deepEqual(await read("update goal_categories set name='Bad' returning id"),[]);
assert.deepEqual(await read("delete from goal_categories returning id"),[]);
await assert.rejects(db.exec(`insert into goal_categories(user_id,name) values ('${a}','Bad')`),/row-level security/);
await assert.rejects(db.exec(`update goals set category_id='${a}'`),/foreign key/);
await assert.rejects(db.exec("update goals set horizon='week'"),/check constraint/);
await db.exec(`set app.uid='${a}'; delete from goal_categories;`);
assert.deepEqual(await read("select title,category_id,horizon,target_date::text as due from goals"),[{title:"Old goal",category_id:null,horizon:"long",due:"2028-05-01"}]);
await db.exec("reset role; set role anon");
await assert.rejects(db.exec("select * from goal_categories"),/permission denied/);
await db.close();
console.log("PASS: existing goals, horizon, category CRUD and removal, two owners, anonymous access and cross-owner FK");
