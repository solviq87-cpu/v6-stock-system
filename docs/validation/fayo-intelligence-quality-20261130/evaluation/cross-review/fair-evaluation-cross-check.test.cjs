'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),Module=require('node:module');
const {execFileSync}=require('node:child_process');
const repo=path.resolve(process.env.FAYO_REPO_ROOT||path.join(__dirname,'../../../../..')),bo=path.join(repo,'V6_BO');
const base='15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb';
function original(relative,substitutions={}){
 const name=path.join(bo,relative),m=new Module(name,module);m.filename=name;m.paths=Module._nodeModulePaths(path.dirname(name));
 const require=m.require.bind(m);m.require=id=>Object.hasOwn(substitutions,id)?substitutions[id]:require(id);
 m._compile(execFileSync('git',['show',base+':V6_BO/'+relative],{cwd:repo,encoding:'utf8'}),name);return m.exports;
}
const Multi=require(path.join(bo,'src/core/multi-strategy-engine'));
const previousMarket=original('src/core/market-regime.js');
const previousMulti=original('src/core/multi-strategy-engine.js',{'./market-regime':previousMarket});
const {candidateRationale}=require(path.join(bo,'src/strategy/candidate-rationale'));
const D=require(path.join(bo,'src/core/research-workspace-decision'));
const {buildDailyConclusion}=require(path.join(bo,'src/core/research-daily-conclusion'));
const {event}=require(path.join(bo,'tests/helpers/research-workspace-fixtures'));
const now=Date.parse('2026-11-27T15:10:00+08:00');
test('invalid out-of-range market risk must not turn the original blocked breakout into a pass',()=>{
 const input={snapshot:{momentum:10,riskScore:50},market:{riskScore:101},strategies:[{name:'breakout-test',family:'breakout',minScore:100,rules:[{field:'momentum',op:'>',value:0,weight:100}]}]};
 const before=previousMulti.evaluateMultiStrategy(input),after=Multi.evaluateMultiStrategy(input);
 process.stdout.write(JSON.stringify({case:'out-of-range-market-risk',before:{regime:before.regime.regime,score:before.finalScore,pass:before.pass},after:{regime:after.regime.regime,observedRisk:after.regime.observedInputs.risk,score:after.finalScore,pass:after.pass}})+'\n');
 assert.equal(before.pass,false);assert.equal(after.pass,false);
});
test('source-only market and sector references without original clocks must remain in evidence-review lane',()=>{
 const item={symbol:'600001',score:90,tradable:true,blockedBySafety:false,
  quality:{usable:true,fresh:true,simulated:false,source:'eastmoney',timestamp:now},
  strategy:{riskFilter:{pass:true,reasons:[]},topDrivers:[{strategy:'trend',score:80,hits:['trend']}],playbookAnalysis:{playbooks:[]}},
  linkageResearch:{marketStatus:'observed-unverified',marketBreadth:65,marketSource:'market-source',sectorStatus:'observed-unverified',sectorStrength:80,sectorSource:'sector-source',sector:'sector',risks:[]}};
 const stock={symbol:item.symbol,bars:[{date:'2026-11-26',close:10},{date:'2026-11-27',close:10.5}]};
 const r=candidateRationale(item,{stock,asOf:now});
 process.stdout.write(JSON.stringify({case:'source-only-clockless-context',priority:r.reviewPriority.lane,waiting:r.conditions.waiting,references:r.evidenceReferences})+'\n');
 assert.equal(r.reviewPriority.lane,'evidence-review');
});
function selected(){return {symbol:'600001',name:'synthetic',score:70,quality:{usable:true},blockedBySafety:false,tradable:true,
 signalId:'original-identity',strategy:{pass:true,version:'v1',riskFilter:{pass:true},topDrivers:[]},expiresAt:now+3600000,horizon:{tradingDays:1},
 rationale:{symbol:'600001',asOf:now,rationaleVersion:'r1',strategyVersion:'v1',selection:{watchEligible:true},
  reviewPriority:{lane:'observed-watch',missing:[],riskReasons:[]},conditions:{satisfied:[{id:'original'}],waiting:[],invalidation:['original condition no longer holds']},risks:[],
  evidenceReferences:['feed','market','sector'].map(kind=>({kind,source:'original-source',tradeDate:'2026-11-27',observedAt:now-1000,availableAt:now-500,knownAt:now-500,recordedAt:now-100,status:'observed-unverified'}))}};}
test('screen context must not erase retraction/conflict/simulation flags and thereby admit daily priority',()=>{
 const controlData=D.screeningRecord({items:[selected()]},{asOf:now}),control={...event(controlData),kind:'screen'};
 assert.equal(buildDailyConclusion([control],{asOf:now}).priority.length,1,'positive control without invalid evidence');
 for(const flag of ['retracted','sourceConflict','simulated']){
  const item=selected();item.rationale.evidenceReferences[1][flag]=true;
  const data=D.screeningRecord({items:[item]},{asOf:now}),screen={...event(data),kind:'screen'},daily=buildDailyConclusion([screen],{asOf:now});
  process.stdout.write(JSON.stringify({case:'screen-reference-'+flag,storedContext:data.rows[0].researchContext.status,storedReference:data.rows[0].researchContext.evidenceReferences[1],dailyPriority:daily.priority.length})+'\n');
  assert.equal(daily.priority.length,0,flag);
 }
});
test('all declared validity deadlines constrain the daily priority',()=>{
 const item=selected();item.validUntil=now-1;
 const data=D.screeningRecord({items:[item]},{asOf:now}),screen={...event(data),kind:'screen'},daily=buildDailyConclusion([screen],{asOf:now});
 process.stdout.write(JSON.stringify({case:'earlier-valid-until',expiresAt:item.expiresAt,validUntil:item.validUntil,dailyPriority:daily.priority.length,dispositions:daily.dispositions})+'\n');
 assert.equal(daily.priority.length,0);assert.equal(daily.coverage.expired,1);
});
test('declared ISO expiry cannot exceed the per-row context budget through unlimited fractional seconds',()=>{
 const item=selected();item.expiresAt='2026-11-27T16:10:00.'+'0'.repeat(12000)+'+08:00';
 const data=D.screeningRecord({items:[item]},{asOf:now}),context=data.rows[0].researchContext;
 process.stdout.write(JSON.stringify({case:'context-expiry-string-budget',parseValid:Number.isFinite(Date.parse(item.expiresAt)),contextBytes:Buffer.byteLength(JSON.stringify(context)),contextStatus:context.status,declaredPerRowBudget:6144})+'\n');
 assert.ok(Buffer.byteLength(JSON.stringify(context))<=6144);
});
