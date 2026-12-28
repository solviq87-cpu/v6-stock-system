'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createPushLogArchive}=require('../src/server/pushlog-original-archive');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
function original(name){
 const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;
 assert.ok(a>0&&b>a);
 return source.slice(a,b);
}
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-health-archive-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'original.json'),archive=createPushLogArchive(file);
 const boot=Date.parse('2026-12-28T00:00:00+08:00');
 const state={at:boot,local:0,released:0,dispatches:0,denied:false,ready:false,retained:false};
 const PUSH_LOG=[];
 Object.defineProperty(PUSH_LOG,'archiveOriginal',{value:records=>!state.denied&&archive.capture(structuredClone(records))});
 class Clock extends Date{constructor(...args){super(...(args.length?args:[state.at]));}static now(){return state.at;}}
 const c=vm.createContext({Date:Clock,PUSH_LOG,_bootAt:boot,_pushLogTimer:null,console:{log(){},error(){}},
  setTimeout:()=>1,clearTimeout(){},todayStr:()=>new Date(state.at+28800000).toISOString().slice(0,10),pushedToday:()=>false,
  pushTitle:s=>s.split('\n')[0],dataCapOf:()=>500,redactSecrets:s=>s,extractStockCodes:()=>[],inManualPush:()=>false,isReplica:()=>false,
  msgGate:()=>{state.local++;return {ok:true,release(){state.released++;return !state.retained;}};},
  govReleaseAll(){},inQuietHours:()=>false,privReady:()=>state.ready,sendResultUnknown:()=>false,
  sseSendEdit(){},_pushLast:null,prepareRecommendationDelivery:text=>({ok:true,kind:'operational',text}),
  feishuSendPrivate:async()=>{state.dispatches++;return {ok:false,msg:'HTTP 403'};},feishuSecMask:()=>'(isolated)'});
 const a=source.indexOf('  const _healthAlerted = {};'),b=source.indexOf('  // —— 补推：每日复盘',a);
 assert.ok(a>0&&b>a);
 const alert=vm.runInContext([original('pushLog'),original('pushAll'),source.slice(a,b),'_healthAlert'].join('\n'),c);
 const stored=()=>{const rows=[];createPushLogArchive(file).scanRecords(r=>rows.push(r));return rows;};
 return {state,alert,stored};
}
test('SYS31 七类健康告警在未配置私密通道的 1440 次分钟检查中仅各保留一对原始拒绝，不锁死恢复',async t=>{
 const {state:s,alert,stored}=setup(t);
 const tick=()=>{for(const key of ['delivery','operational','funds','news-source','review','next','auction'])
  alert(key,key,'采集不完整 0/422；最近尝试 '+new Date(s.at).toISOString());};
 for(let i=0;i<1440;i++){
  tick();
  if(i===2)assert.equal(s.local,7);
  if(i<1439)s.at+=60000;
 }
 assert.equal(s.local,7);assert.equal(s.released,7);assert.equal(s.dispatches,0);
 const rows=stored();
 assert.equal(rows.length,14);
 assert.equal(rows.filter(x=>x.status.includes('私密未送达')).length,7);
 assert.equal(rows.filter(x=>x.status.includes('占位已退回')).length,7);
 s.ready=true;tick();await new Promise(r=>setImmediate(r));tick();
 assert.equal(s.dispatches,7);assert.equal(s.released,7);
});
test('SYS31 归档失败、退回不确定和变化告警均不能被静默吞掉，次日重新核验',t=>{
 const {state:s,alert,stored}=setup(t);
 const call=(n=1)=>alert('funds','资金补采',n+'/422；采集结束 '+new Date(s.at++).toISOString());
 s.denied=true;call();call();assert.equal(s.local,2);assert.equal(stored().length,0);
 s.denied=false;s.retained=true;call();call();assert.equal(s.local,4);
 s.retained=false;call();call();assert.equal(s.local,5);
 call(2);call(2);assert.equal(s.local,6);
 s.at+=86400000;call(2);call(2);assert.equal(s.local,7);
 assert.equal(stored().length,10);assert.equal(s.dispatches,0);
});
