'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
function actual(name){const i=source.indexOf('function '+name+'('),j=source.indexOf('\n}\n',i);assert.ok(i>=0&&j>i);return source.slice(i,j+3);}
for(const [name,value]of [['missing',undefined],['null',null],['NaN',NaN],['infinite',Infinity],['string','7'],['boolean',true],['zero',0],['positive',1e8],['negative',-1e8]]){
 test('actual auction inference and both new archive tiers preserve funds: '+name,()=>{
  const expected=typeof value==='number'&&Number.isFinite(value)?value:null;
  const row=code=>({code,name:'合成竞价样本',price:10,auctionPct:2,score:50,mainInflow:value,why:['隔离条件'],risk:[],factors:[]});
  const first=row('600000'),sub=row('600001'),old={date:'20261211',code:'600002',mainInflow:123};
  const archive=[old];let saves=0;const captured=[];
  const c=vm.createContext({S:{auction:{date:'20261211',phase:2,strong:[first,row('600002')],subStrong:[sub]}},
   numNeutral:(_key,v)=>v,auctionMktGate:()=>1,marketMood:()=>null,themeStrengthOf:()=>({theme:'未知'}),
   reviewSnapshotFields:()=>({}),aucztProbClamp:v=>v,AUCZT_PROB_CEIL:50,annotateSignalConditions:()=>{},
   logSignal:(...args)=>captured.push(args),learningSignalExtra:(_row,extra)=>extra,
   loadAuctionLog:()=>archive,saveAuctionLog:()=>{saves++},auctionLogSignalEvidence:()=>({status:'unknown'}),console:{log(){},error(e){throw Error(e)}}});
  vm.runInContext(actual('inferZTProb')+'\n'+actual('logAuctionSignals'),c);
  c.inferZTProb();const inferred=c.S.auction.ztInfers.find(x=>x.code===first.code).mainInflow;
  assert.equal(captured.length,2,'original inference capture still runs');
  c.logAuctionSignals(new Map());assert.equal(saves,1);
  assert.deepEqual([inferred,...[first.code,sub.code].map(code=>archive.find(x=>x.code===code).mainInflow)],
   [expected,expected,expected],'inference, strong archive and sub-tier archive');
  assert.equal(archive.find(x=>x.code===sub.code).tier,'sub');assert.equal(archive.find(x=>x.code===first.code).score,50);
  assert.equal(archive.find(x=>x.code===old.code),old,'old original object must remain unchanged');
  c.logAuctionSignals(new Map());assert.equal(saves,1,'original date/code dedup still runs');assert.equal(archive.length,3);
 });
}
