import test from 'node:test';
import assert from 'node:assert/strict';
import {connect} from './local-db.mjs';
import {handleApi,orgToken} from './api.mjs';
import {demoSlots,slotStatement,schema} from './catalog.mjs';
import {readFileSync} from 'node:fs';

function fixture(t) {
  const env={DB:connect(':memory:'),APP_SECRET:'test-only-'.repeat(6)};
  t.after(()=>env.DB.close());
  const call=async (route,body,token)=>{
    const req=new Request('http://localhost/api/'+route,{method:body===undefined?'GET':'POST',
      headers:{'Content-Type':'application/json',...(token ? {Authorization:'Bearer '+token}: {})},
      ...(body===undefined ? {} : {body:JSON.stringify(body)})});
    const res=await handleApi(req,env);
    return {code:res.status,...await res.json()};
  };
  const fields=(slotId='guide')=>({slotId,grade:10,nickname:'demo',contact:'demo-contact',requestId:crypto.randomUUID()});
  return {env,call,fields};
}
test('verified localized catalog; migration matches local database schema',async t=>{
  const {call}=fixture(t);
  const {slots}=await call('slots');
  assert.equal(slots.length,4);
  assert.ok(slots.every(s=>s.demo && s.verified && s.profession.kk && s.organization.ru));
  const sql=readFileSync(new URL('./drizzle/0000_initial.sql',import.meta.url),'utf8');
  assert.deepEqual(sql.trim().replace(/;$/,'').split(/;\s*--> statement-breakpoint\s*/),schema);
});
test('capacity is atomic; retries are idempotent and cancellation releases exactly one seat',async t=>{
  const {call,fields,env}=fixture(t);
  const capacity=(await call('slots')).slots[0].capacity;
  const bodies=Array.from({length:capacity+4},()=>fields());
  const booked=await Promise.all(bodies.map(b=>call('bookings',b)));
  assert.equal(booked.filter(b=>b.code===201).length,capacity);
  assert.equal(booked.filter(b=>b.error==='full').length,4);
  const index=booked.findIndex(b=>b.code===201);
  assert.equal((await call('bookings',bodies[index])).token,booked[index].token);
  assert.equal((await call('slots')).slots[0].available,0);
  const token=await orgToken(env.APP_SECRET,'guide');
  const list=await call('org/list',{},token);
  const id=list.bookings[0].id;
  assert.equal((await call('org/action',{id,action:'cancel'},token)).code,200);
  assert.equal((await call('org/action',{id,action:'cancel'},token)).code,409);
  assert.equal((await call('slots')).slots[0].available,1);
});
test('isolated demo confirmation, repeated anonymous survey and contact deletion',async t=>{
  const {call,fields,env}=fixture(t);
  const first=await call('bookings',fields());
  const second=await call('bookings',fields());
  const report=await call('report',{text:'Demo report',slotId:'guide'});
  assert.equal(report.code,201);
  assert.equal((await call('booking',undefined,first.token)).demoOrgToken,first.demoOrgToken);
  const list=await call('org/list',{},first.demoOrgToken);
  const other=await call('org/list',{},second.demoOrgToken);
  assert.equal(list.bookings.length,1);
  const id=list.bookings[0].id;
  assert.equal((await call('org/action',{id:other.bookings[0].id,action:'confirm'},first.demoOrgToken)).code,403);
  assert.equal((await call('org/list',{},first.token)).code,403);
  assert.equal((await call('org/action',{id,action:'confirm'},await orgToken(env.APP_SECRET,'designer'))).code,409);
  const answers={learned:'yes',clear:'partly',next:'no'};
  assert.equal((await call('feedback',answers,first.token)).code,409);
  for(const action of ['confirm','visit']) assert.equal((await call('org/action',{id,action},first.demoOrgToken)).code,200);
  const res=await Promise.all([call('feedback',answers,first.token),call('feedback',answers,first.token)]);
  assert.deepEqual(res.map(r=>r.code).sort(),[200,409]);
  const privateStatus=await call('booking',undefined,first.token);
  assert.equal(privateStatus.feedbackDone,true);
  assert.equal(privateStatus.status,'visited');
  const row=(await call('org/list',{},first.demoOrgToken)).bookings[0];
  assert.equal(row.nickname,'');
  assert.equal(row.contact,'');
  assert.equal(env.DB.prepare('SELECT count(*) AS n FROM feedback').first().n,1);
  assert.equal((await call('booking',undefined,'invalid')).code,403);
});
test('real slot needs passed checks; cannot mark a future real visit, expired slot cannot be booked',async t=>{
  const {call,env,fields}=fixture(t);
  await call('slots');
  const probe={...demoSlots[0],id:'pilot',orgId:'partner',startsAt:'2099-12-13T10:00:00Z',demo:false};
  assert.throws(()=>slotStatement(env.DB,{...probe,checks:{group:false}}));
  slotStatement(env.DB,probe).run();
  slotStatement(env.DB,{...probe,id:'past',startsAt:'2000-12-13T10:00:00Z'}).run();
  assert.equal((await call('bookings',fields('past'))).error,'closed');
  assert.equal((await call('bookings',{...fields('pilot'),grade:8})).code,400);
  const result=await call('bookings',fields('pilot'));
  assert.equal(result.code,201);
  assert.equal(result.demoOrgToken,undefined);
  const org=await orgToken(env.APP_SECRET,probe.orgId);
  const id=(await call('org/list',{},org)).bookings[0].id;
  assert.equal((await call('org/action',{id,action:'confirm'},org)).code,200);
  assert.equal((await call('org/action',{id,action:'visit'},org)).code,409);
});
