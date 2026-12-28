import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../scripts/sw-template.js',import.meta.url),'utf8').replace('__CACHE_VERSION__','test').replace('__PRECACHE_FILES__','["/","/index.html"]');
function harness(){
  const handlers={},shown=[],opened=[];
  const context={URL,fetch:async()=>{throw new Error('offline');},caches:{open:async()=>({addAll:async()=>{}}),match:async()=>({offlineShell:true}),keys:async()=>[],delete:async()=>true},self:{location:{origin:'https://planner.example'},addEventListener:(name,fn)=>handlers[name]=fn,registration:{showNotification:async(title,options)=>shown.push({title,options})},clients:{claim:async()=>{},matchAll:async()=>[],openWindow:async url=>opened.push(url)}}};
  vm.runInNewContext(source,context);return {handlers,shown,opened};
}
test('service worker compiles, installs, and falls back to cached navigation offline',async()=>{const {handlers}=harness();let work;handlers.install({waitUntil:p=>work=p});await work;handlers.fetch({request:{method:'GET',url:'https://planner.example/',mode:'navigate'},respondWith:p=>work=p});assert.equal((await work).offlineShell,true);let intercepted=false;handlers.fetch({request:{method:'GET',url:'https://planner.example/api/state'},respondWith:()=>intercepted=true});assert.equal(intercepted,false);});
test('push always shows a notification and its click opens the planner',async()=>{const {handlers,shown,opened}=harness();let work;handlers.push({data:{json:()=>({title:'Morning',body:'One task left'})},waitUntil:p=>work=p});await work;assert.equal(shown[0].title,'Morning');assert.equal(shown[0].options.data.url,'/');handlers.notificationclick({notification:{close(){}},waitUntil:p=>work=p});await work;assert.equal(opened[0],'/');});
