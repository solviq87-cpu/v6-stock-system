'use strict';
// C24 / C40 / EV15. Local records exercise the stock, archive and replay readers.
// They are not supplier observations, trading evidence or real user records.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const W=require('../src/core/research-workspace'),D=require('../src/core/research-workspace-decision');
const Replay=require('../src/core/research-interaction-workbench'),S=require('../src/core/research-workspace-store');
const {fixture,at,dates,event}=require('./helpers/research-workspace-fixtures');
const {linkedInput}=require('./helpers/fayo-replay-boundaries-fixture');
const symbol='600000',cutoff=at(70),date=dates[70];
function input(){
 const data=fixture();
 for(const b of data.stock.bars)Object.assign(b,{provider:'tencent',source:'tencent',priceBasis:'unadjusted'});
 return data;
}
function data(){
 return {...D.buildWorkspaceDecision(input()),codeVersion:W.codeVersion()};
}
const conflicts=[{code:'000001'},{exchange:'SZSE'},{source:'eastmoney'},{provider:'eastmoney'},
 {priceBasis:'qfq'},{adjust:'qfq'},{frequency:'5m'},{withdrawn:'yes'},{withdrawnAt:cutoff},{closed:'false'},
 {receivedAt:cutoff+1},{knownAt:cutoff-500,firstKnownAt:cutoff-499},{firstObservedAt:cutoff+1},
 {priceKnownAt:cutoff+1},{quality:{revoked:true}},{quality:{observedAt:cutoff+1}},{feed:{symbol:'000001'}}];
test('a new stock receipt rejects adverse metadata or conflicting daily availability before projection drops it',()=>{
 const positive=input();
 Object.assign(positive.stock.bars.at(-1),{firstKnownAt:cutoff,observedAt:at(70,'15:00'),closed:true,withdrawn:false});
 assert.equal(D.buildWorkspaceDecision(positive).bars.at(-1).close,10.75);
 for(const patch of conflicts){
  const value=input();Object.assign(value.stock.bars.at(-1),patch);
  assert.throws(()=>D.buildWorkspaceDecision(value),/归档K线/,JSON.stringify(patch));
 }
 for(const patch of [{feed:{provider:'eastmoney'}},{quality:{revokedAt:cutoff}},{firstKnownAt:cutoff+1}]){
  const value=input();Object.assign(value.stock,patch);assert.throws(()=>D.buildWorkspaceDecision(value),/归档K线/);
 }
});
test('archive receipts bind the query and every original daily price, including the oldest bar',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'research-prices-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 S.appendEvent(root,'analysis',data(),{now:cutoff,requestId:'original_price_proof_01'});
 const view=W.workspaceView(root,{symbol,asOf:cutoff}),before=JSON.stringify(view);
 assert.equal(W.archiveReceipt(view,symbol).lastBar.close,10.75);
 assert.throws(()=>W.archiveReceipt(view,'000001'));
 for(const patch of [...conflicts,{knownAt:at(70,'14:58')},{tradeDate:dates[69]}]){
  const copy=structuredClone(view);Object.assign(copy.selectedRun.bars.at(-1),patch);
  assert.throws(()=>W.archiveReceipt(copy,symbol),/封存研究/,JSON.stringify(patch));
 }
 const changed=structuredClone(view);changed.selectedRun.bars[0].revoked=true;
 assert.throws(()=>W.archiveReceipt(changed,symbol));
 const future=structuredClone(view);future.asOf=Date.now()+86400000;
 assert.throws(()=>W.archiveReceipt(future,symbol));
 assert.equal(JSON.stringify(view),before);
});
test('replay binds each raw price and does not revive a superseded close or compute through a gap',()=>{
 const original=event(data()),previous=dates[69];
 const got=Replay.dailySeries([original],original,[previous,date],cutoff);
 assert.equal(got.rows[1].close.value,10.75);
 for(const patch of conflicts){
  const revision=structuredClone(original.data);Object.assign(revision.bars.at(-1),patch);
  const last=event(revision,2,cutoff+1);
  const result=Replay.dailySeries([original,last],last,[previous,date],cutoff+1);
  assert.equal(result.rows[0].close.value,10.74);
  assert.equal(result.rows[1].close,null,JSON.stringify(patch));
  assert.equal(result.rows[1].stock,null);assert.match(result.missing.join(' '),/日线/);
 }
 for(const patch of [{quality:{revoked:true}},{feed:{provider:'other'}}]){
  const last=event({...original.data,...patch},2,cutoff+1);
  const result=Replay.dailySeries([original,last],last,[date],cutoff+1);
  assert.equal(result.rows[0].close,null);assert.equal(result.rows[0].stock,null);
 }
 const ambiguous=data();ambiguous.bars.push({...ambiguous.bars.at(-1),close:11});
 const duplicate=event(ambiguous,2,cutoff+1);
 assert.equal(Replay.dailySeries([original,duplicate],duplicate,[date],cutoff+1).rows[0].close,null);
 const earlier=data();earlier.bars.at(-2).revoked=true;
 const gap=event(earlier,2,cutoff+1),r=Replay.dailySeries([original,gap],gap,[date],cutoff+1).rows[0];
 assert.equal(r.close.value,10.75);assert.equal(r.stock,null);
 const restored=event(data(),3,cutoff+2);
 assert.equal(Replay.dailySeries([original,gap,restored],restored,[date],cutoff+2).rows[0].stock.ref,restored.hash);
 const other=event(D.buildWorkspaceDecision(fixture({symbol:'000001',priceShift:2})),4,cutoff+3);
 assert.equal(Replay.dailySeries([original,other],original,[date],cutoff+3).rows[0].close.ref,original.hash);
});
test('independent market-linkage returns remain intact if only the raw close is unusable',()=>{
 const d=D.buildWorkspaceDecision(input(),{marketLinkageEvidence:linkedInput(70)});
 d.bars.at(-1).withdrawn=true;
 const e=event(d),r=Replay.dailySeries([e],e,[date],cutoff).rows[0];
 assert.equal(r.close,null);assert.equal(r.stock.kind,'frozen-same-window');
 assert.equal(r.stock.value,3);assert.equal(r.index.value,1);assert.equal(r.sector.value,2);
});
test('original HTTP reads isolate a bad edition while pinned earlier receipts and the journal stay intact',{timeout:45000},async t=>{
 const app=await require('./helpers/v6-studio-fixture').createFixture({count:1});
 t.after(()=>app.close());
 const root=path.join(app.tmp,'data','research-workspace'),first=data();
 const original=S.appendEvent(root,'analysis',first,{now:cutoff,requestId:'price_proof_http_original'});
 const archive='/api/research/workspace?view=archive&symbol='+symbol;
 let r=await app.request(archive);
 assert.equal(r.status,200);assert.equal(r.body.result.runId,original.hash);assert.equal(r.body.result.lastBar.close,10.75);
 const late=structuredClone(first);
 late.bars.at(-1).receivedAt=cutoff+1;
 const revision=S.appendEvent(root,'analysis',late,{now:cutoff+2,requestId:'price_proof_http_late'});
 const before=JSON.stringify(S.readEvents(root));
 const replay='/api/research/evidence-workbench?mode=replay&window=7&symbol='+symbol;
 const atTime=async(url,when,credential)=>app.request(url+'&asOf='+when,'GET',null,credential??app.token);
 r=await app.request(archive);assert.equal(r.status,422);assert.equal(r.body.result,undefined);
 for(const [stamp,expected] of [[cutoff,original],[cutoff+2,revision]]){
  r=await atTime(replay,stamp);assert.equal(r.status,200);
  const report=r.body.result;assert.equal(report.symbol,symbol);assert.equal(report.runId,expected.hash);
  assert.equal(report.rows.at(-1).close?.value??null,stamp===cutoff?10.75:null);
  assert.equal(report.rows.at(-2).close.value,10.74);
  assert.equal(report.canTrade,false);assert.equal(report.canNotify,false);
 }
 for(const url of [archive,replay]){
  r=await app.request(url,'GET',null,app.viewerToken);
  assert.equal(r.status,403);assert.equal(r.body.result,undefined);
 }
 assert.equal(JSON.stringify(S.readEvents(root)),before);
});
