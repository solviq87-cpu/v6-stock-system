import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateFourteenPage} from '../public/nova/close-fourteen.mjs';
import {readPage} from '../src/server/close-fourteen-page.js';

const {day,roles:{edit}}=JSON.parse(readFileSync(new URL('../../docs/validation/fayo-1149-fourteen-receipts.json',import.meta.url)));
const row=edit.sample,knownAt=Math.max(row.historyReceivedAt,row.receivedAt);
const scan={snapshotId:edit.snapshot,day,counts:{scored:1},knownAt};
const page={day,snapshotId:edit.snapshot,items:[row],evaluatedAt:knownAt,offset:0,total:1,
 ok:true,scope:'close-score-fourteen',historicalOnly:true,completeForScope:false,
 decisionUsable:false,canTrade:false,canTrain:false,canNotify:false};
test('收盘核对不可把缺证转为命中或借用其它证券的换手凭证',()=>{
 assert.equal(validateFourteenPage(page,scan,0,knownAt).items[0].verdict,'unknown');
 for(const change of [p=>p.items[0].verdict='pass',p=>p.items[0].hits++,p=>p.items[0].rules.pop(),
  p=>p.items[0].turnoverCheck=edit.turnoverChecks[0],p=>p.canTrain=true,p=>p.evaluatedAt++,
  p=>p.items[0].receivedAt=knownAt+1,p=>p.snapshotId+='x']){
  const modified=structuredClone(page);change(modified);
  assert.throws(()=>validateFourteenPage(modified,scan,0,knownAt));
 }
});
test('在读取原档之前拒绝重复选择器、越界页和批次漂移',async()=>{
 const runtime={read:()=>({...scan,candidates:[row]})};
 for(const suffix of ['&offset=1','&offset=25','&offset=0&offset=0','&scope=close','&code=600000','x']){
  const params=new URLSearchParams('scope=close&day='+day+'&snapshot='+edit.snapshot+suffix);
  await assert.rejects(readPage(runtime,params),/参数不符|分页越界/);
 }
});

test('历史封板只能使用同日同价同凭证的正向证据，旧批次和倒填时间均不可用',()=>{
 const evidence=JSON.parse(readFileSync(new URL('../../docs/validation/fayo-1149-paired-fourteen.json',import.meta.url)));
 const item={...evidence.sample,rank:1},asOf=Math.max(item.historyReceivedAt,item.receivedAt,item.board.receivedAt);
 const p={...page,boardVersion:evidence.version,items:[item],evaluatedAt:asOf};
 const meta={...scan,knownAt:asOf};
 assert.equal(validateFourteenPage(p,meta,0,asOf).items[0].verdict,'pass');
 for(const patch of [{boardVersion:'f'.repeat(64)},{quoteRecordId:'0'.repeat(64)},{tradeDate:'2026-12-17'},
    {code:'600000'},{source:'tencent'},{receivedAt:asOf+1},{canTrain:true},{price:item.price+1},{simulated:true},{amount:-1}]){
   assert.throws(()=>validateFourteenPage({...p,items:[{...item,board:{...item.board,...patch}}]},meta,0,asOf));
 }
 const early=structuredClone(p);
 early.items[0].rules[10].at=asOf-1;
 assert.throws(()=>validateFourteenPage(early,meta,0,asOf));
 assert.throws(()=>validateFourteenPage({...p,items:[{...item,board:null}]},meta,0,asOf));
});

test('同批换手复核不允许借用更早的行情日线或删改排除依据',()=>{
 const report=JSON.parse(readFileSync(new URL('../../docs/validation/fayo-1149-pool-comparisons.json',import.meta.url)));
 const late={...report.late,rank:1},when=late.turnoverCheck.receivedAt;
 const p={...page,items:[late],snapshotId:report.snapshot,boardVersion:report.version,
   evaluatedAt:report.evaluatedAt,comparisonVersion:1};
 const meta={...scan,snapshotId:report.snapshot,knownAt:when};
 assert(when>Math.max(late.receivedAt,late.historyReceivedAt));
 const proof=new Map();
 validateFourteenPage(p,meta,0,p.evaluatedAt,proof);
 assert.equal(proof.size,late.known);
 assert.match(proof.get(late.rules[0]),/104\.53 <= 100 亿元/);
 for(const change of [
  r=>{r.availableAt=Math.max(r.receivedAt,r.historyReceivedAt);for(const rule of r.rules)if(rule.at)rule.at=r.availableAt;},
  r=>{r.turnoverCheck.code='600000';},r=>{r.rules[0].branches[0][1].threshold=200;},
  r=>{r.rules[0].invalidation='';},r=>{r.excluded=['无凭证'];},
  r=>{r.rules.find(x=>x.state==='unknown').branches=r.rules[0].branches;}
 ]){
  const invalid=structuredClone(p);change(invalid.items[0]);
  assert.throws(()=>validateFourteenPage(invalid,meta,0,p.evaluatedAt));
 }
});
