'use strict';
// Synthetic transport through the original source producer and private HTTP.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const server=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
function instrument(control,legacy,journalFrom){return `const fixtureNewsFs=require('node:fs'),fixtureNewsPath=require('node:path'),fixtureNewsEm=require('./em');\n${legacy?`fixtureNewsFs.writeFileSync(fixtureNewsPath.join(__dirname,'news.json'),${JSON.stringify(JSON.stringify(legacy))});\n`:''}
${journalFrom?`const fixtureJournalTarget=fixtureNewsPath.join(__dirname,'data/news-evidence');fixtureNewsFs.mkdirSync(fixtureJournalTarget,{recursive:true,mode:0o700});for(const n of fixtureNewsFs.readdirSync(${JSON.stringify(journalFrom)}).filter(n=>/^\\d{6}\\.json$/.test(n)))fixtureNewsFs.copyFileSync(fixtureNewsPath.join(${JSON.stringify(journalFrom)},n),fixtureNewsPath.join(fixtureJournalTarget,n));\n`:''}
const fixtureNewsCalls=[];fixtureNewsEm.get=async function(url){const u=new URL(url);if(u.hostname!=='np-weblist.eastmoney.com'||u.pathname!=='/comm/web/getFastNewsList')throw Error('isolated-news-fixture-denies-other-source');const column=Number(u.searchParams.get('fastColumn'));fixtureNewsCalls.push({column,pageSize:Number(u.searchParams.get('pageSize'))});fixtureNewsFs.writeFileSync(fixtureNewsPath.join(__dirname,'news-fixture-calls.json'),JSON.stringify(fixtureNewsCalls));const spec=${JSON.stringify(control)}[column];if(spec==='error'){const e=Error('/private/never-export?token=NEVER_STORE');e.code='ECONNRESET';throw e;}const rows=spec==='empty'?[]:[{code:'coverage-synthetic-'+column,title:'合成中性快讯样本',summary:'明确为隔离传输测试，不代表真实新闻',stockList:[],showTime:new Date(Date.now()-1000).toISOString()}];return{data:{fastNewsList:rows,sortEnd:''}};};\n`+server;}
async function collect(t,control,legacy,journalFrom){const app=await createFixture({count:0,serverSource:instrument(control,legacy,journalFrom)});t.after(()=>app.close());return app;}
test('H07 original two-column refresh keeps partial/error retrieval scope distinct from no disclosure',{timeout:20000},async t=>{
 const app=await collect(t,{101:'row',104:'error'}),r=await app.request('/api/refresh','POST',{module:'news'});assert.equal(r.status,200);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(app.tmp,'news-fixture-calls.json'))).map(x=>x.column).sort(),[101,104]);
 const reply=await app.request('/api/research/news-evidence');assert.equal(reply.status,200);const c=reply.body.result.retrievalCoverage;assert.ok(c,'same private HTTP must expose actual source attempts');
 assert.equal(c.sourceId,'eastmoney-fast-news');assert.equal(c.counts.visible,2);assert.equal(c.counts.failedPages,1);assert.equal(c.counts.returnedRows,1);
 assert.equal(c.completeWebsiteCoverage,false);assert.equal(c.completeMarketCoverage,false);assert.equal(c.historicalCoverageCertified,false);assert.equal(c.absenceClaim,null);
 assert.ok(c.attempts.every(x=>x.requestedDateRange===null));assert.ok(!JSON.stringify(c).includes('NEVER_STORE'));assert.ok(!JSON.stringify(c).includes('/private/'));assert.match(reply.headers['cache-control'],/no-store/);
 const snapshot=JSON.parse(fs.readFileSync(path.join(app.tmp,'news.json')));assert.ok(snapshot.retrievalCoverageSnapshot);assert.equal(snapshot.retrievalCoverageSnapshot.attempts.length,2);
 const publicState=await app.request('/api/state');assert.equal(publicState.status,200);assert.ok(!JSON.stringify(publicState.body).includes('retrievalCoverage'),'private diagnostics do not spread into old state API');
 const before=fs.readFileSync(path.join(app.tmp,'news.json'));await app.request('/api/research/news-evidence');assert.deepEqual(fs.readFileSync(path.join(app.tmp,'news.json')),before,'GET remains read-only');
 for(const token of ['',app.viewerToken]){const denied=await app.request('/api/research/news-evidence','GET',null,token);assert.ok(denied.status===403||denied.body.locked===true);assert.equal(denied.body.result,undefined);}
});
test('H07 actual empty feed response is zero rows for this attempt and remains partial coverage',{timeout:20000},async t=>{
 const app=await collect(t,{101:'empty',104:'empty'});await app.request('/api/refresh','POST',{module:'news'});
 const reply=await app.request('/api/research/news-evidence');assert.equal(reply.status,200);const c=reply.body.result.retrievalCoverage;assert.ok(c,'empty attempts must be recorded, not silently discarded');
 assert.equal(c.counts.visible,2);assert.equal(c.counts.returnedRows,0);assert.equal(c.counts.failedPages,0);assert.ok(c.attempts.every(x=>x.status==='returned-empty-array'&&x.httpStatus===null));assert.equal(c.absenceClaim,null);
 assert.ok(JSON.parse(fs.readFileSync(path.join(app.tmp,'news.json'))).retrievalCoverageSnapshot,'empty collector still persists the bounded diagnostic');
});
test('H07 malformed new snapshot isolates diagnostic while old original news data and original GET remain readable',{timeout:20000},async t=>{
 const legacy={badAll:[{id:'legacy-original',title:'原旧新闻',summary:'不删除旧有效数组'}],goodAll:[],neutralAll:[],goodPushed:[],holidayBuf:[],retrievalCoverageSnapshot:{schemaVersion:1,privatePath:'/private/never-export',completeWebsiteCoverage:true}};
 const app=await collect(t,{101:'empty',104:'empty'},legacy),before=fs.readFileSync(path.join(app.tmp,'news.json')),r=await app.request('/api/research/news-evidence');assert.equal(r.status,200);assert.equal(r.body.ok,true);
 const c=r.body.result.retrievalCoverage;assert.ok(c);assert.equal(c.status,'invalid-snapshot');assert.equal(c.counts.visible,null);assert.equal(c.absenceClaim,null);assert.ok(!JSON.stringify(c).includes('privatePath'));assert.deepEqual(fs.readFileSync(path.join(app.tmp,'news.json')),before);
 assert.equal(JSON.parse(before).badAll[0].id,'legacy-original');
});

test('H07 original snapshot restore preserves retained attempts, while missing legacy diagnostics stay unknown',{timeout:20000},async t=>{
 const first=await collect(t,{101:'empty',104:'empty'});await first.request('/api/refresh','POST',{module:'news'});const saved=JSON.parse(fs.readFileSync(path.join(first.tmp,'news.json')));
 const restored=await collect(t,{101:'error',104:'error'},saved),r=await restored.request('/api/research/news-evidence');assert.equal(r.status,200);assert.equal(r.body.result.retrievalCoverage.counts.visible,2);assert.equal(r.body.result.retrievalCoverage.persistence.restoredDiagnosticSnapshot,true);assert.equal(r.body.result.retrievalCoverage.historicalCoverageCertified,false);assert.equal(fs.existsSync(path.join(restored.tmp,'news-fixture-calls.json')),false,'GET never acquires a source');
 const legacy=await collect(t,{101:'empty',104:'empty'},{badAll:[],goodAll:[],neutralAll:[],holidayBuf:[],goodPushed:[]}),old=await legacy.request('/api/research/news-evidence');assert.equal(old.status,200);assert.equal(old.body.result.retrievalCoverage.status,'unknown');assert.equal(old.body.result.retrievalCoverage.counts.visible,null);assert.equal(old.body.result.retrievalCoverage.absenceClaim,null);
});

test('H07 contradictory self-consistent span only isolates new diagnostics and preserves original news/journal over HTTP',{timeout:20000},async t=>{
 const first=await collect(t,{101:'row',104:'empty'});await first.request('/api/refresh','POST',{module:'news'});const original=await first.request('/api/research/news-evidence');assert.equal(original.status,200);assert.ok(original.body.result.rows.length>0);
 const saved=JSON.parse(fs.readFileSync(path.join(first.tmp,'news.json'))),row=saved.retrievalCoverageSnapshot.attempts.find(a=>a.column===101);assert.equal(row.returnedRows,1);assert.notEqual(row.sourcePublicationSpan.min,null);row.sourcePublicationSpan.unknownCount=1;
 const{id,...body}=row;row.id=require('../src/core/research-workspace-store').digest(body);
 const restored=await collect(t,{101:'empty',104:'empty'},saved,path.join(first.tmp,'data/news-evidence')),before=fs.readFileSync(path.join(restored.tmp,'news.json')),read=await restored.request('/api/research/news-evidence');
 assert.equal(read.status,200);assert.equal(read.body.result.retrievalCoverage.status,'invalid-snapshot');assert.equal(read.body.result.retrievalCoverage.counts.visible,null);assert.equal(read.body.result.retrievalCoverage.absenceClaim,null);
 assert.equal(read.body.result.rows[0].eventHash,original.body.result.rows[0].eventHash);assert.deepEqual(fs.readFileSync(path.join(restored.tmp,'news.json')),before);assert.deepEqual(JSON.parse(before).neutralAll,saved.neutralAll);
});
