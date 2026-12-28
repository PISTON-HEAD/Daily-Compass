import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import config from '../config/schedule.json' with { type: 'json' };
import { validateConfig, routineClock, dueReminders, tasksForDate, tasksForSection, dayMinute } from '../shared/schedule.js';
import { applyOperations, queueOperation, operationKey, summarizeDay } from '../shared/progress.js';

test('requested study times fit and existing task IDs stay stable', () => {
  validateConfig(config);
  const morning = config.sections[0], night = config.sections[3];
  assert.deepEqual(morning.tasks.filter(t => ['gen-ai','sql'].includes(t.id)).map(t => [t.id,t.start,t.minutes]), [['gen-ai','08:45',25],['sql','09:10',30]]);
  assert.deepEqual(morning.openBlocks, [{start:'09:40',minutes:35,label:'Open study time — choose the topic later'}]);
  assert.deepEqual(night.tasks.map(t => [t.id,t.start,t.minutes]), [['agentic-ai','22:00',60],['react','23:00',60],['rag','00:00',30]]);
  assert.equal(night.tasks.reduce((n,t) => n + t.minutes, 0), 150);
  assert.equal(dayMinute(night.remindAt,config),1470);
});
test('midnight belongs to previous study day until 8 am IST', () => {
  const midnight = routineClock(new Date('2026-12-28T18:31:00Z'),config);
  assert.equal(midnight.calendarDate,'2026-12-29'); assert.equal(midnight.date,'2026-12-28'); assert.equal(midnight.weekday,1);
  assert.equal(routineClock(new Date('2026-12-29T02:29:00Z'),config).date,'2026-12-28');
  assert.equal(routineClock(new Date('2026-12-29T02:30:00Z'),config).date,'2026-12-29');
});
test('overnight check-in uses previous date and stops at sleep time', () => {
  const due = dueReminders(config,new Date('2026-12-28T19:00:00Z'),new Set());
  assert.equal(due.length,1); assert.equal(due[0].date,'2026-12-28'); assert.equal(due[0].section.id,'night');
  assert.equal(due[0].remaining.length,3);
  assert.equal(dueReminders(config,new Date('2026-12-28T18:59:00Z'),new Set()).length,0);
  assert.equal(dueReminders(config,new Date('2026-12-28T19:30:00Z'),new Set()).length,0);
  assert.equal(dueReminders(config,new Date('2026-12-28T19:00:00Z'),new Set(['agentic-ai','react','rag'])).length,0);
  assert.equal(dueReminders(config,new Date('2026-12-28T19:00:00Z'),new Set(),[],true).length,0);
});
test('quick tasks appear only on their date and participate in missed-task checks', () => {
  const quick = [{id:'quick-report',date:'2026-12-28',section_id:'afternoon',title:'Send report',deleted:0}];
  assert.equal(tasksForSection(config.sections[1],'2026-12-28',quick).length,1);
  assert.equal(tasksForSection(config.sections[1],'2026-12-29',quick).length,0);
  assert.equal(dueReminders(config,new Date('2026-12-28T11:00:00Z'),new Set(),quick)[0].remaining[0].id,'quick-report');
  assert.equal(dueReminders(config,new Date('2026-12-28T11:00:00Z'),new Set(['quick-report']),quick).length,0);
  assert.equal(tasksForSection(config.sections[1],'2026-12-28',[{...quick[0],deleted:1}]).length,0);
});
test('skips lower the target without counting as wins; a day off is reversible', () => {
  const date='2026-12-28', tasks=tasksForDate(config,date);
  const state={completions:[{date,task_id:'sql',done:1,skipped:0},{date,task_id:'gen-ai',done:0,skipped:1}],dayOffs:[]};
  const progress=summarizeDay(state,date,tasks);
  assert.equal(progress.count,1); assert.equal(progress.total,tasks.length-1); assert.equal(progress.skippedCount,1);
  const off=applyOperations(state,[{kind:'dayOff',date,skipped:true,updated_at:10}]);
  assert.equal(summarizeDay(off,date,tasks).dayOff,true);
  const resumed=applyOperations(off,[{kind:'dayOff',date,skipped:false,updated_at:11}]);
  assert.equal(summarizeDay(resumed,date,tasks).count,1); assert.equal(summarizeDay(resumed,date,tasks).skippedCount,1);
});
test('mixed offline queue survives merges and protects newer local changes', () => {
  const date='2026-12-28'; let state={completions:[],dayOffs:[],quickTasks:[],queue:[]};
  const skip={kind:'completion',date,task_id:'sql',done:false,skipped:true,updated_at:20};
  state=queueOperation(state,skip);
  state=queueOperation(state,{kind:'dayOff',date,skipped:true,updated_at:21});
  state=queueOperation(state,{kind:'quickTask',id:'quick-report',date,section_id:'afternoon',title:'Report',created_at:22,updated_at:22,deleted:false});
  state=queueOperation(state,{...skip,skipped:false,done:true,updated_at:23});
  assert.equal(state.queue.length,3); assert.equal(new Set(state.queue.map(operationKey)).size,3);
  const remote={completions:[{...skip,updated_at:19}],dayOffs:[],quickTasks:[]};
  const merged=applyOperations(remote,state.queue); assert.equal(merged.completions[0].done,true); assert.equal(merged.dayOffs[0].skipped,true); assert.equal(merged.quickTasks.length,1);
});
test('migration preserves existing completions', () => {
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
  db.prepare('INSERT INTO completions VALUES(?,?,?,?)').run('2026-12-28','sql',1,123);
  db.exec(readFileSync(new URL('../migrations/0002_flexible_days.sql',import.meta.url),'utf8'));
  const row=db.prepare('SELECT * FROM completions').get(); assert.equal(row.done,1); assert.equal(row.skipped,0); assert.equal(row.updated_at,123); db.close();
});
test('overnight validation rejects tasks that extend beyond the section', () => {
  const bad=structuredClone(config); bad.sections[3].tasks[2].minutes=60; assert.throws(()=>validateConfig(bad),/must fit/);
  const badOrder=structuredClone(config); badOrder.sections[3].remindAt='23:00'; assert.throws(()=>validateConfig(badOrder));
});
