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
