'use strict';
// STATE01 / SYS06 / C03. Isolated original producer, paper authority and
// review journal. No market call, real holding, notification or user record.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {createDailyPickRuntime,candidatePublicationOf}=require('../src/server/daily-pick-runtime');
const {freezeProducerPublication}=require('../src/core/pick-producer-freeze');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {prepareCandidate,bindCandidateQuote}=require('../src/core/paper-candidate-receipt');
const {createFillEvidence,validateFillEvidence}=require('../src/core/paper-fill-evidence');
const {dailyReview}=require('../src/core/daily-pick-review');
const day='2026-11-06',now=Date.parse(day+'T10:00:00+08:00'),code='600000';
const rule={strategyVersion:'isolated-original-v1',ruleFingerprint:'b'.repeat(64)};
const original=(path='温和连阳')=>({code,name:'隔离候选',price:9.99,score:90,paths:[path],risk:'复核原成交量',
 tradeDate:day,quoteSource:'tencent',quoteAt:now-1000,receivedAt:now-500,priceBasis:'unadjusted',
 conditionEvidence:[{id:'path',value:path,updatedAt:now-5}],
 conditionInputs:[{producer:'original',evaluatedAt:now-4,values:{score:90}}]});
const quote=()=>({symbol:code,tradeDate:day,timestamp:now-50,quoteAt:now-50,receivedAt:now-10,
 provider:'tencent',quoteSource:'tencent',mode:'public-live-unverified',suspended:false,tradable:true,
 volumeUnit:'shares',volume:10000,price:10,lowerLimit:9,upperLimit:11});
const details={executionKind:'automatic-paper',executionAt:now,symbol:code,tradeDate:day,price:10};
const origin=rows=>({rows,sourceDay:day,now,...rule,publication:candidatePublicationOf(rows)});
const prepare=(rows,changes={})=>prepareCandidate(rows[0],{...origin(rows),...changes});
const seal=rows=>createFillEvidence(bindCandidateQuote(prepare(rows),quote()),details);
function setup(t,{delay=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-private-pick-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const cfg={root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'workspace'),authorize:()=>true,
  calendarFile:path.join(dir,'calendar.json'),now};
 fs.writeFileSync(cfg.calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'synthetic-test-calendar-not-official',
  from:'2026-01-01',to:'2026-12-31',sessions:require('../config/research-calendar-2026.json').sessions,observedAt:'2026-01-01T00:00:00Z'}));
 const {promise,resolve}=Promise.withResolvers(),sealed=[];
 const runtime=createDailyPickRuntime({enabled:()=>true,now:()=>now,options:()=>({}),job:async({publication})=>{
  if(delay)await promise;
  const event=freezeProducerPublication(cfg.root,publication,cfg),data=event.data;sealed.push(event);
  return {ok:true,result:{hash:event.hash,key:data.key,day:data.day,producer:data.producer,capturedAt:data.capturedAt,
   recordedAt:event.recordedAt,verifiedAt:now,reused:event.reused===true,sourceRowCount:data.sourceRowCount,
   taskIds:data.rows.flatMap(r=>r.tasks.map(task=>task.id))}};
 }});
 const publish=(rows,patch={})=>runtime.publish({producer:'candidate-pool',sourceDay:day,rows,...rule,...patch});
 const file=path.join(dir,'pool.json');
 const reopen=()=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:d=>d===day}}),app=reopen();
 app.adoptLegacy({initial:100000,cash:100000,realized:0,enabled:true,positions:{},trades:[]});
 const buy=(q)=>{
  const trade={t:now,side:'买入',code,price:10,shares:100,amount:1000,fee:5,pnl:null,reason:'系统精选(评分90)'};
  return app.saveLegacy({...app.legacy(),cash:98995,positions:{[code]:{code,shares:100,buyTs:now,buyPrice:10,basis:1005}},
    trades:[trade]},app.read().revision,{quotes:{[code]:q}});
 };
 return {cfg,file,reopen,publish,buy,sealed,release:resolve};
}

for(const delay of [false,true])test('the same selection reaches risk and restart with '+(delay?'pending':'verified')+' producer evidence',async t=>{
 const x=setup(t,{delay}),rows=[original()],before=structuredClone(rows),pending=x.publish(rows);
 if(!delay)await pending;
 const publication=candidatePublicationOf(rows);
 const candidate=prepare(rows),execution=quote(),bound=bindCandidateQuote(candidate,execution);
 assert.deepEqual(bound,execution);
 x.buy(bound);
 const frozenBytes=fs.readFileSync(x.file);
 if(delay)x.release();
 await pending;
 const book=x.reopen().read(),event=book.account.events[0],fill=event.fillEvidence,link=fill.candidateReceipt;
 const freeze=x.sealed[0],frozen=freeze.data.rows[0];
 assert.equal(event.entryRisk.allowed,true);
 assert.equal(event.reason,'系统精选(评分90)');
 assert.deepEqual(book.orders[event.orderId].events[0].fillEvidence,fill);
 assert.equal(fill.quoteAt,execution.quoteAt);assert.equal(fill.price,10);
 assert.deepEqual(link,{...rule,producer:freeze.data.producer,sourceDay:frozen.sourceDay,code:frozen.code,
  signalId:frozen.signalId,inputHash:frozen.inputHash,quoteAt:frozen.raw.quoteAt,receivedAt:frozen.raw.receivedAt,
  publicationKey:freeze.data.key,capturedAt:freeze.data.capturedAt,ordinal:0,
  freezeHash:delay?null:freeze.hash,verifiedAt:delay?null:now});
 assert.equal(publication.freezeHash,link.freezeHash);
 assert.equal(candidatePublicationOf(rows).freezeHash,freeze.hash);
 assert.equal(frozen.tasks.length,5);
 const review=dailyReview({...x.cfg,now:now+1000,day,save:false}).producerReview.rows[0];
 assert.equal(review.signalId,link.signalId);assert.equal(review.firstFreezeHash,freeze.hash);
 assert.deepEqual(rows,before);assert.deepEqual(frozen.raw,before[0]);
 assert.doesNotMatch(JSON.stringify(rows),/candidateReceipt|account|positions|shares|orderId|cash/);
 assert.doesNotMatch(JSON.stringify(link),/account|positions|shares|orderId|cash|温和连阳|复核原成交量/);
 assert.deepEqual(fs.readFileSync(x.file),frozenBytes,'late confirmations never rewrite a committed account');
});

test('semantic duplicates retain the original key but a changed path or source clock stays distinct',async t=>{
 const x=setup(t),a=[original()],repeat=structuredClone(a),changed=[original('涨停基因')],fresh=structuredClone(a);
 repeat[0].conditionEvidence[0].updatedAt++;repeat[0].conditionInputs[0].evaluatedAt++;
 fresh[0].quoteAt++;
 for(const rows of [a,repeat,changed,fresh])await x.publish(rows);
 const [first,again,b,c]=[a,repeat,changed,fresh].map(rows=>seal(rows).candidateReceipt);
 assert.deepEqual(first,again);
 for(const r of [b,c])for(const key of ['inputHash','signalId','publicationKey','freezeHash'])assert.notEqual(first[key],r[key]);
 const standalone=seal(structuredClone(a)).candidateReceipt;
 assert.equal(standalone.signalId,first.signalId);assert.equal(standalone.inputHash,first.inputHash);
 assert.equal(standalone.publicationKey,null);assert.equal(standalone.freezeHash,null);
});

test('generation changes, mismatched dates and changed input cannot bind a sibling or forged execution row',async t=>{
 const x=setup(t,{delay:true}),rows=[original()],a=x.publish(rows);
 const old=prepare(rows);rows[0].paths[0]='涨停基因';
 assert.equal(bindCandidateQuote(old,quote()),null);assert.equal(prepare(rows).automaticEntryBlocked,true);
 const b=x.publish(rows),current=candidatePublicationOf(rows);x.release();await a;await b;
 assert.equal(candidatePublicationOf(rows).freezeHash,x.sealed[1].hash);
 assert.equal(current.key,x.sealed[1].data.key);assert.equal(current.freezeHash,null);
 for(const patch of [{sourceDay:'2026-11-05'},{strategyVersion:'other'},{ruleFingerprint:'c'.repeat(64)}])
  assert.equal(bindCandidateQuote(prepare(rows,patch),quote()),null);
 assert.equal(bindCandidateQuote(prepare([original(),original('涨停基因')]),quote()),null);
 assert.equal(bindCandidateQuote(prepare([{...original(),researchEvidence:{tradeDate:'2026-11-05'}}]),quote()),null);
 assert.equal(bindCandidateQuote({...prepare(rows)},quote()),null);
 const proper=seal(rows);
 assert.equal(createFillEvidence({...quote(),candidateReceipt:proper.candidateReceipt},details).candidateReceipt,undefined);
 await assert.rejects(x.publish(rows,{ruleFingerprint:'bad'}));
 assert.equal(candidatePublicationOf(rows),null);
});

test('selection evidence stays bound to the automatic buy and never renews a stale execution quote',async t=>{
 const x=setup(t),rows=[original()];await x.publish(rows);
 const before=fs.readFileSync(x.file),q=quote();q.timestamp=q.quoteAt=now-15001;
 assert.throws(()=>x.buy(bindCandidateQuote(prepare(rows),q)),/自动成交行情/);
 assert.deepEqual(fs.readFileSync(x.file),before);
 const proof=seal(rows);
 assert.throws(()=>validateFillEvidence(proof,{side:'sell'}),/原候选/);
 for(const patch of [{producer:'trend-pool'},{code:'600001'},{sourceDay:'2026-11-05'},{strategyVersion:'new'},
   {inputHash:'0'.repeat(64)},{quoteAt:now+1},{receivedAt:now+1},{capturedAt:now+1},
   {publicationKey:null},{freezeHash:null},{verifiedAt:null},{verifiedAt:now+1},{ordinal:-1},{positions:{}}]){
  const {fingerprint,...payload}=structuredClone(proof);Object.assign(payload.candidateReceipt,patch);
  const resealed={...payload,fingerprint:crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex')};
  assert.throws(()=>validateFillEvidence(resealed),/原候选/);
 }
});
