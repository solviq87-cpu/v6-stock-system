import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {declarationValuation} from '../public/nova/account-readout.mjs';

const page=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const section=page.slice(page.indexOf('function declaredRiskSnapshot('),page.indexOf('function declaredRows('));
const show=vm.runInNewContext(section+'\ndeclaredRiskSnapshot',{declarationValuation});
const now=Date.parse('2026-12-23T14:05:00+08:00');
const record={recordKind:'legacy-declared-estimate',brokerVerified:false,canTrade:false,userConfirmed:false,holdingPeriodKnown:false};
const position={...record,code:'600276',shares:100,price:45.17,cost:45.60,market:4517,
 locked:true,muted:false,acts:[],valuationOnly:false,quoteQuality:{quoteSource:'tencent',quoteAt:now-15000,receivedAt:now-4000,
  quoteStatus:'recent-unverified',missingReason:null,canNotify:true}};
const book={...record,ok:true,declarationRevision:'1'.repeat(64),valuationStatus:'valued',items:[position],
 summary:{...record,count:1,capital:10000,market:4517,profit:-43,positionPct:45.2}};

test('C09 original quote clock governs live position and the zero-warning claim together',()=>{
 const view=show(book,now);
 assert.equal(view.marks.exposure,'45.2%');
 assert.equal(view.warnings,0);
 assert.equal(view.marks.expiresAt,now+1);
 const stale=show(book,now+1);
 assert.match(stale.marks.exposure,/未知/);
 assert.equal(stale.warnings,null);
 const other=structuredClone(book);
 other.items[0].acts=[{urgent:true,color:'danger'},{color:'warn'},{color:'info'}];
 assert.equal(show(other,now).warnings,2);
 other.items[0].acts=[null];
 assert.equal(show(other,now).warnings,null);
 const night=Date.parse('2026-12-23T23:59:59.999+08:00');
 Object.assign(other.items[0].quoteQuality,{receivedAt:night,quoteAt:night});
 other.items[0].acts=[];
 assert.equal(show(other,night).marks.expiresAt,night+1);
 assert.equal(show(other,night+1).warnings,null);
});

test('C09 inconsistent sums, future observations and incomplete revisions cannot show zero warnings',()=>{
 for(const mutate of [b=>b.summary.market++,b=>b.summary.positionPct=0,b=>b.items[0].market=0,
  b=>b.items[0].shares++,b=>b.items[0].quoteQuality.receivedAt=now+1,
  b=>b.items[0].quoteQuality.quoteAt=now+1,b=>b.items[0].hidden=true,
  b=>b.partial=true,b=>b.declarationRevision=undefined,b=>b.summary.count=2]){
  const v=structuredClone(book);mutate(v);
  const result=show(v,now);
  assert.equal(result.marks,null);
  assert.equal(result.warnings,null);
 }
 const empty={...book,items:[],valuationStatus:'empty',summary:{...record,count:0,market:0,profit:0,capital:10000,positionPct:0}};
 assert.equal(show(empty,now).warnings,0);
 empty.summary.positionPct=null;
 assert.equal(show(empty,now).warnings,null);
});

test('C09 separately preserves rounded yuan and unrounded percentage denominator on odd lots',()=>{
 const data=structuredClone(book);
 Object.assign(data.items[0],{shares:1,market:45});
 Object.assign(data.summary,{market:45,capital:100,positionPct:45.2});
 assert.equal(show(data,now).marks.exposure,'45.2%');
 data.summary.positionPct=45;
 assert.equal(show(data,now).marks,null);
});

const render=vm.runInNewContext(
  page.slice(page.indexOf('function declaredRiskSnapshot('),page.indexOf('function projectWatches('))+
    '\ndeclaredRows',{declarationValuation,Date:{now:()=>now},regStock:()=>0,
     arr:v=>Array.isArray(v)?v:[],num:v=>Number.isFinite(v)?v:null});

test('C09 one valid stop outlives a missing mark, missing capital or an earlier expiry on another lot',()=>{
 const valid=structuredClone(position);
 Object.assign(valid,{price:9,market:900,cost:10,locked:false,acts:[{type:'止损',color:'danger',urgent:true}],level:'danger'});
 Object.assign(valid.quoteQuality,{quoteAt:now,receivedAt:now});
 const base={...book,items:[valid],summary:{...book.summary,capital:0,positionPct:null,market:900,profit:-100}};
 const second={...valid,code:'600036',price:null,valuationOnly:true,quoteQuality:null,market:null,acts:[]};
 const missing={...book,items:[valid,second],valuationStatus:'incomplete',
  summary:{...book.summary,market:null,positionPct:null,profit:null,floatPct:null,dayPnl:null,count:2}};
 const old={...book,items:[valid,{...valid,code:'600036',quoteQuality:{...valid.quoteQuality,quoteAt:now-15001}}],
  summary:{...book.summary,market:1800,positionPct:null,profit:-200,count:2}};
 for(const b of [base,missing,old]){
  assert.equal(show(b,now).warnings,null);
  const [row,other]=render(b);
  assert.equal(row.state,'止损');
  assert.equal(row.tag,'red');
  assert.equal(row.until,now+15001);
  if(other)assert.equal(other.until,0);
 }
});

test('C09 rejects a previous quote or same-clock disagreement on an unchanged declaration until a later tick',()=>{
 const read=(previous,delta,price)=>{
  const item={...position,price,market:price*100,quoteQuality:{...position.quoteQuality,quoteAt:now+delta,receivedAt:now}};
  return render({...book,items:[item],summary:{...book.summary,market:item.market,positionPct:price}},
    previous?new Map([[item.code,previous]]):undefined)[0];
 };
 const initial=read(null,-1000,9);
 assert.equal(initial.price,9);
 const old=read(initial,-5000,10);
 const conflict=read(old,-1000,10);
 const disputed=read(conflict,-1000,9);
 for(const row of [old,conflict,disputed]){
  assert.equal(row.conflict,true);
  assert.equal(row.price,null);
  assert.equal(row.until,0);
  assert.equal(row.tag,'amber');
 }
 assert.equal(read(disputed,0,11).price,11);
});

test('C09 a holdings read before prepareMarket keeps valuation and warnings unknown until the original projection loads',()=>{
 const globals=vm.createContext({});
 const snapshot=vm.runInContext(section+'\ndeclaredRiskSnapshot',globals);
 const cold=snapshot(book,now);
 assert.equal(cold.marks,null);
 assert.equal(cold.warnings,null);
 globals.declarationValuation=declarationValuation;
 assert.equal(snapshot(book,now).marks.exposure,'45.2%');
 assert.equal(snapshot(book,now).warnings,0);
 assert.equal(snapshot(book,now+1).warnings,null);
});
