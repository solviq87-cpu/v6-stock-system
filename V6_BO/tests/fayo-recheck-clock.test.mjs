import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {declarationValuation} from '../public/nova/account-readout.mjs';
import createHoldings from '../holdings.js';
import path from 'node:path';
import {receiptOk} from '../public/nova/muse-wiring-state.mjs';

const page=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
function section(a,b) {
  const start=page.indexOf(a),end=page.indexOf(b,start);
  assert.ok(start>=0 && end>start);
  return page.slice(start,end);
}
const now=Date.parse('2026-12-23T14:05:00+08:00');

test('C21/C32 report only the authorised refusal, and never infer success from a future clock',()=>{
  const cfg={mode:'live',endpoints:{learningRuntime:'/api/research/learning-runtime'}};
  const fail=new Function('CFG','nowISO','Date','receiptOk',section('function envelope(','function delay(')+
    section('function requestFailure(','var pendingReads=')+';return requestFailure;')(cfg,()=>new Date(now).toISOString(),{now:()=>now},receiptOk);
  const exec=(status,body,path=cfg.endpoints.learningRuntime)=>fail({status,body},'probe',false,path,true);
  const base={ok:false,reason:'paused',error:'internal-marker',httpStatus:503,
    lastSuccessfulCheck:{kind:'model-digest',checkedAt:now,extra:'internal-marker'},
    capacity:{active:1,maxWorkers:1,declaredOldGenerationSizeMb:192,paused:true,
      scope:'declared-worker-v8-old-generation-only',hostCapacityCertified:false,extra:'internal-marker'}};
  const r=exec(503,base);
  assert.equal(r.status,'error');
  assert.equal(r.error.code,'PREFLIGHT_REFUSED');
  assert.equal(r.data.lastSuccessfulCheck.checkedAt,now);
  assert.equal(r.data.capacity.paused,true);
  assert.ok(!JSON.stringify(r).includes('internal-marker'));
  assert.equal(exec(503,{...base,lastSuccessfulCheck:{...base.lastSuccessfulCheck,checkedAt:now+1}}).data.lastSuccessfulCheck,null);
  assert.equal(exec(503,{...base,capacity:{...base.capacity,active:2}}).data.capacity,null);
  assert.equal(exec(503,{...base,reason:'unknown'}).data,null);
  assert.equal(exec(503,{...base,httpStatus:422}).data,null);
  assert.equal(exec(503,base,'/another').data,null);
  for(const key of ['denied','hidden','needAuth','needPassword','locked','readOnly'])
    assert.equal(exec(503,{...base,[key]:true}).data,null,key);
  const {ok,...unflagged}=base;
  for(const body of [unflagged,{...base,ok:0},{...base,ok:'false'},
    Object.assign(Object.create({ok:false}),unflagged),
    Object.defineProperty({...unflagged},'ok',{get(){assert.fail('ok accessor invoked');}})])
    assert.equal(exec(503,body).data,null);
  for(const status of [401,403,409,429])assert.equal(exec(status,base).data,null);
});

test('C08/C09 keep a valid stop when a different quote was withdrawn, but no exposure or signal',async()=>{
  const read=new Function('declarationValuation','Date','arr','regStock','num',
    section('function declaredRiskSnapshot(','function projectWatches(')+
    ';return book=>[declaredRiskSnapshot(book),declaredRows(book)]')(
      declarationValuation,{now:()=>now},v=>Array.isArray(v)?v:[],()=>0,v=>Number.isFinite(v)?v:null);
  const holdings=['600276','600036'].map(code=>({code,name:'测试',cost:10,shares:100,tags:[],locked:false,muted:false}));
  const original={capital:10000,items:holdings,stopPct:-8,reducePct:-4,takePct:15,maxPosPct:90};
  const deny=()=>assert.fail('unexpected side effect');
  for(const clocks of [{quoteAt:now+1},{receivedAt:now+1},{receivedAt:now-1}]){
    const quotes=holdings.map(({code},i)=>({code,price:i?10:9,quoteSource:'tencent',quoteAt:now,receivedAt:now,
      canNotify:true,canTrade:true,preClose:10,priceBasis:'unadjusted',...(i?clocks:{})}));
    const api=createHoldings({fs:{readFileSync:p=>p.endsWith('holdings.json')?JSON.stringify(original):'{}',
      existsSync:()=>false,writeFileSync:deny,renameSync:deny},path,dir:'isolated',nowDate:()=>new Date(now),
      S:{stocks:[],klines:new Map(holdings.map(x=>[x.code,{rows:Array.from({length:10},()=>({close:10,high:10.1}))}]))},
      em:{fetchBatchSnapshot:async()=>quotes,fetchThsActiveBatch:async()=>new Map(),fetchKline:async()=>null},
      newsContext:()=>({evidenceStatus:'unknown',goodAll:[],badAll:[],goodCodes:new Set(),badCodes:new Set()}),
      sseSend:deny,sseSendEdit:deny,pushAll:deny});
    const book={ok:true,...await api.readForDisplay({waitForValuation:true}),declarationRevision:api.declarationRevision()};
    const [v,rows]=read(book);
    assert.equal(book.canTrade,false);
    assert.equal(v.warnings,null);
    assert.match(v.marks.exposure,/未知/);
    assert.match(rows[0].state,/止损/);
    assert.equal(rows[1].price,null);
    assert.equal(rows[1].acts.length,0);
    book.items[1].quoteQuality.canNotify=true;
    assert.equal(read(book)[1][0].acts.length,0);
  }
});
