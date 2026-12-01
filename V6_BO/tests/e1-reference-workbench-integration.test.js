'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const W=require('../src/core/research-interaction-workbench'),S=require('../src/core/research-workspace-store'),J=require('../src/core/news-evidence-journal');
const {fixture,at}=require('./helpers/research-workspace-fixtures'),D=require('../src/core/research-workspace-decision');
test('existing replay automatically rechecks an exact cited news reference without rewriting the frozen rule',async t=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-e1-ref-'));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const roots={root:path.join(base,'workspace'),newsRoot:path.join(base,'news'),manualRoot:path.join(base,'manual'),shortlineRoot:path.join(base,'shortline'),signalRoot:path.join(base,'signals')};
 const a=at(70),b=a+60000,raw={schemaVersion:1,source:'test-only',eventId:'event-1',sourceRevisionId:'r1',kind:'original',supersedes:null,url:'https://example.org/announcement',title:'合成研究公告',body:'仅测试',bodyScope:'declared-body',securities:['600000'],publishedAt:a-2000,receivedAt:a-1500,revisedAt:null};
 const first=J.appendBatch(roots.newsRoot,[raw],{now:a-1000}).results[0].eventHash;
 const source=D.buildWorkspaceDecision(fixture()),data={...source,asOf:a,evidence:[{id:'test-e1',symbol:'600000',source:'test-only',evidenceRef:first,availableAt:a-1000,receivedAt:a-1000}],conditions:[{id:'test-rule',status:'pass',evidenceIds:['test-e1']}]};
 const frozen=S.appendEvent(roots.root,'analysis',data,{now:a,requestId:'e1_reference_test_001'});
 const second=J.appendBatch(roots.newsRoot,[{...raw,sourceRevisionId:'r2',kind:'revised',supersedes:first,receivedAt:b-500,revisedAt:b-1000,securities:[]}],{now:b}).results[0].eventHash;
 const read=asOf=>W.readReplay(roots,{symbol:'600000',runId:frozen.hash,asOf,window:7},{readShortline:async()=>({ok:true,state:{plans:[],trades:[]}})});
 const old=await read(a),current=await read(b);
 assert.equal(old.referenceReview.status,'linked-current-unverified');assert.equal(current.referenceReview.status,'review-required');
 assert.equal(current.referenceReview.rows[0].currentRef,second);assert.deepEqual(current.referenceReview.affectedConditionIds,['test-rule']);
 assert.equal(S.readEvents(roots.root)[0].data.conditions[0].status,'pass');assert.equal(current.canTrade,false);
});
