import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createECDH,randomBytes} from 'node:crypto';
import * as webpush from 'web-push';
import worker,{runReminders,validateSubscription} from '../worker/index.js';
import config from './fixtures/legacy-schedule.json' with {type:'json'};
import revised from '../config/schedule.json' with {type:'json'};
function fixture(customConfig=config){
  const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../migrations/0002_flexible_days.sql',import.meta.url),'utf8'));
  db.prepare('INSERT INTO settings(id,config) VALUES(1,?)').run(JSON.stringify(customConfig));
  const keys=webpush.generateVAPIDKeys();
  const env={APP_PASSWORD:'test-passphrase-only',VAPID_PUBLIC_KEY:keys.publicKey,VAPID_PRIVATE_KEY:keys.privateKey,VAPID_SUBJECT:'mailto:test@example.com',DB:{prepare(sql){let values=[];const q={bind(...args){values=args;return q;},async first(){return db.prepare(sql).get(...values)||null;},async all(){return {results:db.prepare(sql).all(...values)};},async run(){const r=db.prepare(sql).run(...values);return {meta:{changes:Number(r.changes)}};}};return q;},async batch(statements){return Promise.all(statements.map(s=>s.run()));}}};
  let cookie='';
  const request=async(path,method='GET',body,origin='https://compass.example')=>worker.fetch(new Request(`https://compass.example/api/${path}`,{method,headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env);
  const login=async()=>{const r=await request('login','POST',{password:env.APP_PASSWORD});assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];};
  return {db,env,request,login};
}
function subscription(){const ecdh=createECDH('prime256v1');ecdh.generateKeys();return {endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};}
test('planner data requires unlock and logout invalidates the session',async()=>{const f=fixture();assert.equal((await f.request('state')).status,401);await f.login();assert.equal((await f.request('state')).status,200);assert.equal((await f.request('logout','POST')).status,200);assert.equal((await f.request('state')).status,401);f.db.close();});
test('simple passphrase rate limit and cross-origin writes',async()=>{const f=fixture();for(let i=0;i<10;i++)assert.equal((await f.request('login','POST',{password:'wrong'})).status,401);assert.equal((await f.request('login','POST',{password:'wrong'})).status,429);assert.equal((await f.request('login','POST',{password:f.env.APP_PASSWORD},'https://elsewhere.example')).status,403);f.db.close();});
test('newer task changes win; data survives reads; reset uses file defaults',async()=>{const f=fixture();await f.login();const c={date:new Date().toISOString().slice(0,10),task_id:'sql',done:true,updated_at:Date.now()};assert.equal((await f.request('completions','PUT',{changes:[c]})).status,200);await f.request('completions','PUT',{changes:[{...c,done:false,updated_at:c.updated_at-1000}]});let state=await(await f.request('state')).json();assert.equal(state.completions[0].done,1);assert.equal((await f.request('config','PUT',{...config,name:'New name'})).status,200);state=await(await f.request('state')).json();assert.equal(state.source,'app');assert.equal(state.config.name,'New name');await f.request('config','DELETE');state=await(await f.request('state')).json();assert.equal(state.source,'file');assert.equal(state.config.name,'Gokul');f.db.close();});
test('invalid configuration and push endpoints are rejected',async()=>{const f=fixture();await f.login();assert.equal((await f.request('config','PUT',{...config,timezone:'wrong'})).status,400);assert.throws(()=>validateSubscription({...subscription(),endpoint:'https://127.0.0.1/admin'}));assert.throws(()=>validateSubscription({...subscription(),endpoint:'https://web.push.apple.com.evil.example/'}));f.db.close();});
test('cron encrypts notifications, deduplicates, skips complete sections, and removes expired subscriptions',async()=>{const f=fixture();const sub=subscription();f.db.prepare('INSERT INTO subscriptions VALUES(?,?,?)').run('device',JSON.stringify(sub),Date.now());const oldFetch=globalThis.fetch;let sends=0;globalThis.fetch=async(url,options)=>{sends++;assert.equal(url,sub.endpoint);assert.equal(options.headers['Content-Encoding'],'aes128gcm');assert(options.headers.Authorization.startsWith('vapid '));return new Response(null,{status:201});};try{const now=new Date('2026-12-28T06:00:00Z');await runReminders(f.env,now);await runReminders(f.env,new Date(now.getTime()+600000));assert.equal(sends,1);f.db.prepare('INSERT INTO completions(date,task_id,done,updated_at) VALUES(?,?,1,?)').run('2026-12-28','spring-boot',Date.now());await runReminders(f.env,new Date('2026-12-28T11:00:00Z'));assert.equal(sends,1);globalThis.fetch=async()=>new Response(null,{status:410});await runReminders(f.env,new Date('2026-12-28T14:00:00Z'));assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM subscriptions').get().count,0);}finally{globalThis.fetch=oldFetch;f.db.close();}});
test('failed delivery is retried after lease expiry',async()=>{const f=fixture();f.db.prepare('INSERT INTO subscriptions VALUES(?,?,?)').run('device',JSON.stringify(subscription()),Date.now());const oldFetch=globalThis.fetch;let sends=0;globalThis.fetch=async()=>{sends++;return new Response(null,{status:sends===1?503:201});};try{await runReminders(f.env,new Date('2026-12-28T06:00Z'));await runReminders(f.env,new Date('2026-12-28T06:10Z'));assert.equal(sends,1);await runReminders(f.env,new Date('2026-12-28T06:20Z'));assert.equal(sends,2);}finally{globalThis.fetch=oldFetch;f.db.close();}});

test('API saves mixed changes, preserves latest status, and restores removed quick tasks',async()=>{
  const f=fixture(revised); await f.login(); const date=new Date().toISOString().slice(0,10), at=Date.now();
  const quick={kind:'quickTask',id:'quick-report',date,section_id:'afternoon',title:'Send the report',created_at:at,updated_at:at,deleted:false};
  const skip={kind:'completion',date,task_id:'sql',done:false,skipped:true,updated_at:at};
  const off={kind:'dayOff',date,skipped:true,updated_at:at};
  assert.equal((await f.request('changes','PUT',{changes:[quick,skip,off]})).status,200);
  let state=await(await f.request('state')).json();assert.equal(state.quickTasks[0].title,'Send the report');assert.equal(state.dayOffs[0].skipped,1);assert.equal(state.completions[0].skipped,1);
  await f.request('changes','PUT',{changes:[{...skip,done:true,skipped:false,updated_at:at+1},{...quick,deleted:true,updated_at:at+1},{...off,skipped:false,updated_at:at+1}]});
  await f.request('changes','PUT',{changes:[skip,quick,off]});
  state=await(await f.request('state')).json();assert.equal(state.completions[0].done,1);assert.equal(state.completions[0].skipped,0);assert.equal(state.quickTasks[0].deleted,1);assert.equal(state.dayOffs[0].skipped,0);
  await f.request('changes','PUT',{changes:[{...quick,deleted:false,updated_at:at+2}]});
  state=await(await f.request('state')).json();assert.equal(state.quickTasks[0].deleted,0);f.db.close();
});
test('API rejects malformed changes before applying any writes',async()=>{
  const f=fixture(revised);await f.login();const at=Date.now(), date=new Date().toISOString().slice(0,10);
  const valid={kind:'dayOff',date,skipped:true,updated_at:at};
  const invalid={kind:'completion',date,task_id:'sql',done:true,skipped:true,updated_at:at};
  assert.equal((await f.request('changes','PUT',{changes:[valid,invalid]})).status,400);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM days_off').get().count,0);
  assert.equal((await f.request('changes','PUT',{changes:[{kind:'quickTask',id:'quick-test',date,section_id:'unknown',title:'Task',created_at:at,updated_at:at,deleted:false}]})).status,400);f.db.close();
});
test('overnight cron respects skipped tasks and days off, includes quick tasks, and records the planning date',async()=>{
  const f=fixture(revised);const oldFetch=globalThis.fetch;let sends=0;
  f.db.prepare('INSERT INTO subscriptions VALUES(?,?,?)').run('device',JSON.stringify(subscription()),Date.now());
  for(const id of ['agentic-ai','react','rag'])f.db.prepare('INSERT INTO completions(date,task_id,done,skipped,updated_at) VALUES(?,?,0,1,?)').run('2026-12-28',id,Date.now());
  globalThis.fetch=async()=>{sends++;return new Response(null,{status:201});};
  try{
    await runReminders(f.env,new Date('2026-12-28T19:00Z'));assert.equal(sends,0);
    f.db.prepare('INSERT INTO quick_tasks VALUES(?,?,?,?,?,?,0)').run('quick-night','2026-12-28','night','Send notes',1,1);
    f.db.prepare('INSERT INTO days_off VALUES(?,1,1)').run('2026-12-28');
    await runReminders(f.env,new Date('2026-12-28T19:00Z'));assert.equal(sends,0);
    f.db.prepare('UPDATE days_off SET skipped=0').run();
    await runReminders(f.env,new Date('2026-12-28T19:00Z'));assert.equal(sends,1);
    assert.equal(f.db.prepare('SELECT date FROM deliveries').get().date,'2026-12-28');
    await runReminders(f.env,new Date('2026-12-28T19:10Z'));assert.equal(sends,1);
    await runReminders(f.env,new Date('2026-12-29T19:30Z'));assert.equal(sends,1);
  }finally{globalThis.fetch=oldFetch;f.db.close();}
});
