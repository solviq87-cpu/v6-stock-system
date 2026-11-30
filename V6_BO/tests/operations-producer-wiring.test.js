'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const {createQueue}=require('../feishuq');
const serverFile=path.resolve(__dirname,'../server.js'),source=fs.readFileSync(serverFile,'utf8'),serverRequire=createRequire(serverFile);
const NOW=Date.parse('2026-11-30T09:15:00+08:00');
function original(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}',a);assert.ok(a>=0&&b>a,name);return source.slice(a,b+2);}
function fixture(){
  const h={now:NOW,revision:1,preferences:undefined,primary:true,private:true,authorized:true,
    records:[],waits:[],sent:[],queued:[]};
  const queue=createQueue((text,callback)=>{h.sent.push(text);callback(true,'accepted');},
    {now:()=>h.now,minGap:0,sleep:(_ms,callback)=>h.waits.push(callback),setTimer:()=>1,clearTimer(){}});
  const deps={require:name=>name==='./src/server/assistant-operations-producer'
    ? {createOperationsProducerGuard:options=>serverRequire(name).createOperationsProducerGuard({...options,clock:()=>h.now})}:serverRequire(name),
    researchNoticeConfiguration(){if(h.unavailable)throw Error('original settings unavailable');return {revision:h.revision,configured:h.preferences!==undefined,preferences:h.preferences};},
    isReplica:()=>!h.primary,privReady:()=>h.private,PUSH_LOG:h.records,
    pushAll(text,force,options){h.queued.push({text,options});queue.send(text,()=>{},options);return true;}};
  const code=['operationsNoticeGuard','pushOperationsNotice','pushOriginalFailureNotice','originalReportHealthExpected'].map(original).join('\n');
  Object.assign(h,new Function(...Object.keys(deps),code+'\nreturn {push:pushOperationsNotice,failure:pushOriginalFailureNotice,expected:originalReportHealthExpected};')(...Object.values(deps)));
  h.dispatch=()=>{assert.equal(h.waits.length,1);h.waits.shift()();};return h;
}

test('actual ordinary operations adapter preserves the original queue and saved switch through final dispatch',()=>{
  const h=fixture();h.preferences={enabled:true};let current=true;
  assert.equal(h.push('opening-diagnostic','原开盘诊断',NOW,()=>current),true);
  assert.equal(h.queued[0].options.private,true);assert.equal(h.sent.length,0);
  current=false;h.dispatch();assert.equal(h.sent.length,0);
  const disabled=fixture();disabled.preferences={enabled:true,categories:{operations:false}};
  assert.equal(disabled.push('opening-diagnostic','原开盘诊断',NOW,()=>true),false);assert.equal(disabled.queued.length,0);
  const removed=fixture();removed.preferences={enabled:true};removed.push('opening-diagnostic','原开盘诊断',NOW,()=>true);
  removed.preferences=undefined;removed.revision++;removed.dispatch();assert.equal(removed.sent.length,0);
});

test('manual failure notices require their unchanged original failure and original request authorization',()=>{
  for(const mutate of [h=>{h.authorized=false;},h=>{h.records[0].error='changed';},h=>{h.records.length=0;},h=>{h.primary=false;}]){
    const h=fixture(),record={ts:NOW,status:'❌ 复盘生成失败',title:'原复盘',error:'isolated-secret-diagnostic'};
    h.records.push(record);assert.equal(h.failure('manual-review-failure','请核对原失败记录',record,()=>h.authorized),true);
    assert.doesNotMatch(h.queued[0].text,/isolated-secret/);mutate(h);h.dispatch();assert.equal(h.sent.length,0);
  }
  const h=fixture(),record={ts:NOW,status:'无关状态'};h.records.push(record);
  assert.equal(h.failure('manual-review-failure','不能借用无关记录',record,()=>true),false);
  record.status='❌ 复盘生成失败';assert.equal(h.failure('manual-auction-failure','不能借用另一操作失败',record,()=>true),false);
});

test('retired legacy digest and explicitly disabled assistant do not create false missing-report obligations',()=>{
  const h=fixture();assert.equal(h.expected('digest'),true);assert.equal(h.expected('review'),true);
  h.preferences={enabled:false};for(const key of ['review','digest','nextplan','auctionPrev','auctionFinal'])assert.equal(h.expected(key),false);
  h.preferences={enabled:true};assert.equal(h.expected('digest'),false);
  for(const key of ['review','nextplan','auctionPrev','auctionFinal'])assert.equal(h.expected(key),true);
  h.unavailable=true;assert.throws(()=>h.expected('digest'),/unavailable/,'unreadable storage is not a user opt-out');
});

test('actual original opening window rechecks its clock and observed counts before the queued notification sends',()=>{
  const start=source.indexOf('      if (isTradeDay(d) && t >= 9 * 60 + 15 && t < 9 * 60 + 20 && !sentToday(bootCheckDate'),
    end=source.indexOf('\n    } catch {}',start);
  assert.ok(start>=0&&end>start);const body=source.slice(start,end);
  for(const change of [h=>{h.minute=9*60+20;},h=>{h.S.candidatePool.push({code:'000001'});}]){
    const h=fixture();h.minute=9*60+15;h.S={candidatePool:[],ztPool:[],trendPool:[]};
    class Clock extends Date{constructor(){super(h.now);}getHours(){return Math.floor(h.minute/60);}getMinutes(){return h.minute%60;}}
    const run=new Function('Date','isTradeDay','todayStr','sentToday','S','pushOperationsNotice',
      `let bootCheckDate='';const d=new Date(),t=d.getHours()*60+d.getMinutes(),ds=todayStr();${body};return bootCheckDate;`);
    assert.equal(run(Clock,()=>true,()=> '20261130',()=>false,h.S,h.push),'20261130');
    assert.equal(h.queued.length,1);assert.doesNotMatch(h.queued[0].text,/今日候选|飞书已连通|整条链路.*正常/);
    change(h);h.dispatch();assert.equal(h.sent.length,0);
  }
});
