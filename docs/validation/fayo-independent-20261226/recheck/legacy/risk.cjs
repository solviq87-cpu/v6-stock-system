'use strict';
// Isolated model transport. No browser, credential, network request or notification.
const fs=require('fs'),os=require('os'),path=require('path'),C=require('crypto'),vm=require('vm'),assert=require('assert/strict');
assert(Object.keys(os.networkInterfaces()).every(i=>i==='lo'));
const [repo,src]=process.argv.slice(2).map(d=>path.resolve(d,'V6_BO'));
const {optionalResearchView}=require(src+'/src/core/optional-research-view');
const {riskEvidenceView}=require(src+'/src/core/risk-evidence-view');
const ref=repo+'/integration/optional-final-live-result.json';
const data=JSON.parse(fs.readFileSync(ref)),at=data.observedAt;
const hash=p=>C.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'legacy-public-display-')),'input.json');
process.env.V6_OPTIONAL_RESEARCH_FILE=file;
const home=path.join(src,'tests'),harness=path.join(home,'terminal-dashboard.test.js');
const body=fs.readFileSync(harness,'utf8');
const setupSource=body.slice(body.indexOf('function setup(){'),body.indexOf('const model='));
assert(setupSource.includes('terminal-dashboard.js'));
const result={headOriginal:hash(ref),readonlyProjection:true,files:{},cases:{}};
for (const f of ['src/core/optional-research-view.js','src/core/risk-evidence-view.js','public/assets/terminal-dashboard.js','tests/terminal-dashboard.test.js'])result.files[f]=hash(path.join(src,f));
function render(r,now){
 class Frozen extends Date {static now(){return now;}}
 const sandbox={__dirname:home,Date:Frozen,console,fs,vm,path,Map,Set,AbortController,URLSearchParams};
 const h=vm.runInNewContext(setupSource+'\nsetup()',sandbox,{timeout:4000});
 const n=h.requests.length;
 h.events['v6-dashboard-data']({detail:{riskEvidence:r,observedAt:now,indices:[],counts:{},mood:{},rows:[]}});
 const display=h.nodes.get('vx-risk-evidence').innerHTML.match(/<p>efinance[^<]*<\/p>/)?.[0]??'';
 assert.equal(h.requests.length,n);
 h.events['v6-dashboard-data']({detail:null});
 assert(!h.nodes.get('vx-risk-evidence').innerHTML.includes('主力净额'));
 return {showsAmount:display.includes('主力净额'),showsCode:display.includes('600519'),showsReportTime:display.includes('15:52:51'),labelsEstimated:display.includes('估算'),clearOnRemoval:true};
}
const changes={
 retained(){},zero(v){v['主力净流入']=0;},positive(v){v['主力净流入']=1;},
 noAmount(v){delete v['主力净流入'];},wrongCode(v){v['股票代码']='600000';},
 previousDated(v,s){s.data.flows.records.pop();},
 nextDay(v){v['日期']='2026-11-07';},impossible(v){v['日期']='2026-10-32';},
 unavailable(v,s){s.status='unavailable';},timeout(v,s){s.status='timeout';},
 fundsMissing(v,s){s.data.flows.status='unavailable';},otherUpstream(v,s){s.data.upstream='sina';},
 conflicting(v){v.sourceConflict=true;},retracted(v){v.withdrawn=true;},
 duplicateDay(v,s){s.data.flows.records.at(-2)['日期']=v['日期'];},
 previousTail(v,s){[s.data.flows.records[18],s.data.flows.records[19]]=[s.data.flows.records[19],s.data.flows.records[18]];},
};
try{
 for(const [tag,edit] of Object.entries(changes)){
  const a=structuredClone(data),src=a.sources.find(x=>x.provider==='efinance'),row=src.data.flows.records.at(-1);
  edit(row,src);fs.writeFileSync(file,JSON.stringify(a),{mode:0o600});
  const readAt=at+300000,optional=optionalResearchView(file,readAt),risk=riskEvidenceView({},readAt);
  assert.equal(risk.verifiedLive,false);assert.equal(risk.canTrade,false);
  assert.deepEqual(optional.sources,risk.optionalSources);
  const {flow,status}=risk.optionalSources.find(s=>s.provider==='efinance');
  if(tag==='retained')assert.deepEqual(optional,optionalResearchView(ref,readAt));
  const display=render(risk,readAt);
  result.cases[tag]={report:optional.status,provider:status,flow:!!flow,codeCarried:flow?.code==='600519',reportTimeCarried:flow?.observedAt===at,date:flow?.date??null,sign:flow?Math.sign(flow.netNative):null,display};
 }
 const edge={before:at-1,on:at,dayLast:at+86400000,after:at+86400001};
 result.receiptClock=Object.fromEntries(Object.entries(edge).map(([k,v])=>[k,optionalResearchView(ref,v).status]));
 assert.deepEqual(result.receiptClock,{before:'invalid-or-stale',on:'research-only',dayLast:'research-only',after:'invalid-or-stale'});
 result.scope='The retained case uses the original public research file and confirms parsed object equality after local parse. All altered reports are controls. Clock fixed for this in-memory display exercise only. The source report time is not a provider quote clock.';
 console.log(JSON.stringify(result,null,2));
}finally{fs.rmSync(path.dirname(file),{recursive:true,force:true});}
