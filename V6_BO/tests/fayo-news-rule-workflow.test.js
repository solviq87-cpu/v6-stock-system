'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const J=require('../src/core/news-evidence-journal'),W=require('../src/core/research-interaction-workbench'),S=require('../src/core/research-workspace-store');
const D=require('../src/core/research-workspace-decision'),{fixture,at}=require('./helpers/research-workspace-fixtures');
const {projectNewsAttention}=require('../src/core/fayo-news-attention');
const now=Date.parse('2026-11-25T10:00:00+08:00'),symbol='600000';
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-news-rule-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return path.join(root,'news');}
function raw(id,extra={}){return {schemaVersion:1,source:'isolated-source',eventId:id,sourceRevisionId:'edition-1',kind:'original',supersedes:null,url:'https://example.test/'+id,
 title:'公司中标项目',body:'公司已签署合同',bodyScope:'declared-body',securities:[symbol],publishedAt:now-1000,receivedAt:now,revisedAt:null,...extra};}
function append(root,id,extra={},clock=now){return J.appendBatch(root,[raw(id,extra)],{now:clock}).results[0];}
test('A29 original news journal deduplicates rule sentiment by text and keeps unknown separate from neutral',t=>{
 const root=setup(t);J.appendBatch(root,[raw('positive'),raw('copy',{source:'second-source'}),raw('bad',{title:'公司收到监管函',body:'收到监管函'}),
  raw('neutral',{title:'办公地址变更',body:'新的办公地址已公布'}),raw('missing-time',{body:'原发布时间未提供',publishedAt:null}),raw('empty-body',{body:' \u200b\u2060'})],{now});
 const result=J.queryAt(root,{symbol,asOf:now,now,limit:1}),summary=result.attention.ruleSentiment;
 assert.equal(result.rows.length,1);assert.equal(result.attention.activeRecords,6);
 assert.deepEqual(summary.counts,{good:1,bad:1,neutral:1,unknown:1});assert.equal(summary.totalClassifications,5);
 assert.equal(result.attention.exactTextGroups,4);assert.equal(result.attention.ungroupedRecords,1);
 assert.equal(Object.values(summary.counts).reduce((a,b)=>a+b,0),result.attention.exactTextGroups,'missing body is not another text group');
 assert.equal(summary.totalGroups,undefined);assert.equal(summary.marketSentiment,null);assert.equal(summary.predictiveValueCertified,false);
 assert.equal(result.attention.canTrade,false);assert.equal(result.attention.canTrain,false);assert.equal(result.attention.canNotify,false);
 const group=result.attention.rows.find(r=>r.activeRecords===2);assert.equal(group.ruleSentiment.type,'good');assert.equal(group.refs.length,2);
 assert.equal(group.ruleSentiment.knownAt,now);assert.equal(group.ruleSentiment.publishedAt,now-1000);
});
test('A29 conflicting headlines over one body and withdrawn copies retain unknown text groups',t=>{
 const root=setup(t),first=append(root,'first',{title:'公司中标项目',body:'公司公告原文'});
 append(root,'second',{title:'公司收到监管函',body:'公司公告原文'});
 const before=J.queryAt(root,{symbol,asOf:now,now}).attention;
 assert.deepEqual(before.ruleSentiment.counts,{good:0,bad:0,neutral:0,unknown:1});
 assert.equal(before.rows[0].ruleSentiment.reason,'CONFLICTING_TEXT_CLASSIFICATIONS');
 append(root,'first',{sourceRevisionId:'withdrawal',kind:'retracted',supersedes:first.eventHash,title:'撤稿',body:'撤回公告',receivedAt:now+1000,revisedAt:now+1000},now+1000);
 const after=J.queryAt(root,{symbol,asOf:now+1000,now:now+1000}).attention;
 assert.equal(after.ruleSentiment.retractedEvents,1);assert.equal(after.ruleSentiment.counts.unknown,1);
 assert.equal(after.rows[0].ruleSentiment.reason,'WITHDRAWAL_CONFLICT');
 assert.deepEqual(J.queryAt(root,{symbol,asOf:now,now:now+1000}).attention,before,'later withdrawal does not rewrite the historical cutoff');
});
test('A29 revision without its source clock and expired or unknown publication remain unknown rather than neutral',t=>{
 const root=setup(t),first=append(root,'changed');
 append(root,'changed',{sourceRevisionId:'edition-2',kind:'revised',supersedes:first.eventHash,title:'发布新进展',body:'修订后的合同说明',receivedAt:now+1000,revisedAt:null},now+1000);
 append(root,'old',{body:'已过期合同',publishedAt:now-3*86400000,receivedAt:now+1000},now+1000);
 const current=J.queryAt(root,{symbol,asOf:now+1000,now:now+1000}).attention;
 assert.deepEqual(current.ruleSentiment.counts,{good:0,bad:0,neutral:0,unknown:2});
 assert.ok(current.rows.some(row=>row.ruleSentiment.reason==='UNKNOWN_OR_CONFLICTING_EDITION_TIME'));
 assert.ok(current.rows.some(row=>row.ruleSentiment.reason==='UNKNOWN_OR_EXPIRED_SOURCE_TIME'));
 const future=J.readJournal(root,{now:now+1000});
 assert.equal(projectNewsAttention(future,{symbol,asOf:now}).ruleSentiment.counts.good,1);
});
test('A29 journal → original research replay carries one bound rule summary, restart and corrupt archive preserve the gap',async t=>{
 const newsRoot=setup(t),base=path.dirname(newsRoot),roots={newsRoot,root:path.join(base,'workspace'),manualRoot:path.join(base,'manual'),shortlineRoot:path.join(base,'shortline'),signalRoot:path.join(base,'signals')};
 const clock=at(70),analysis=S.appendEvent(roots.root,'analysis',D.buildWorkspaceDecision(fixture()),{now:clock,requestId:'sentiment_analysis_001'});
 const input=raw('replay',{publishedAt:clock-1000,receivedAt:clock});
 const first=J.appendBatch(newsRoot,[input],{now:clock}).results[0];
 const read=(asOf,api=W)=>api.readReplay(roots,{symbol,runId:analysis.hash,asOf,window:7},{now:clock+2000,readShortline:async()=>({ok:true,state:{plans:[],trades:[]}})});
 const before=await read(clock);assert.equal(before.newsAttention.ruleSentiment.counts.good,1);assert.equal(before.newsAttention.symbol,symbol);assert.equal(before.newsAttention.asOf,clock);
 const file=path.join(newsRoot,'000001.json'),original=fs.readFileSync(file);
 J.appendBatch(newsRoot,[{...input,sourceRevisionId:'edition-2',kind:'revised',supersedes:first.eventHash,title:'公司收到监管函',body:'收到监管函',receivedAt:clock+1000,revisedAt:clock+1000}],{now:clock+1000});
 assert.equal((await read(clock+1000)).newsAttention.ruleSentiment.counts.bad,1);assert.deepEqual((await read(clock)).newsAttention,before.newsAttention);
 delete require.cache[require.resolve('../src/core/research-interaction-workbench')];
 const restarted=require('../src/core/research-interaction-workbench');assert.equal((await read(clock+1000,restarted)).newsAttention.ruleSentiment.counts.bad,1);
 fs.writeFileSync(file,'{}');const broken=await read(clock+1000);assert.equal(broken.newsAttention.status,'unavailable');assert.equal(broken.newsAttention.ruleSentiment,null);
 fs.writeFileSync(file,original);assert.equal((await read(clock+1000)).newsAttention.ruleSentiment.counts.bad,1);
 assert.deepEqual(fs.readFileSync(file),original);assert.equal(fs.existsSync(path.join(base,'paper.json')),false);
});
