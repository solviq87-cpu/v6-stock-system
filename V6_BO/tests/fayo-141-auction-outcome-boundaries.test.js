'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
const start=source.indexOf('function computeNdOutcome(');
const end=source.indexOf('\nfunction nextPlanNewsOptions()',start);
assert.ok(start>=0&&end>start);
const core=new Function('A',source.slice(start,end)+'\nreturn computeNdOutcome;')({limitPctOf:()=>10});
const signal={date:'20261203',open:10,high:10.2,low:9.9,close:10};
const following={date:'20261204',open:10,high:11,low:9.8,close:10.5};
const read=(rows,opts)=>core(rows,'20261203','600001','样本',opts);
const options={expectedPrevDay:'20261202',expectedNextDay:'20261204',isFinal:()=>true};

test('L19 B05 不完整或矛盾 OHLC 不进入次日结果分母',()=>{
  for(const patch of [{close:null},{open:0},{high:9.6,low:10.1},{close:12},{low:-1},{high:Infinity},{open:true},{close:''}]){
    const result=read([signal,{...following,...patch}],options);
    assert.equal(result.pending,true,JSON.stringify(patch));
    assert.equal(result.closePct,undefined);
  }
  const r=read([signal,following],options);
  assert.equal(r.pending,false);assert.ok(Math.abs(r.closePct-0.05)<1e-9);
  assert.equal(r.nd_limit,true);assert.equal(r.nd_p3,true);assert.equal(r.closeUp,true);
});
test('L19 B02 交易日严格排序且不得把后续可用日冒充下一交易日',()=>{
  for(const date of ['20261203','20261202','20260230','20261301','20261205']){
    assert.equal(read([signal,{...following,date}],options).pending,true,date);
  }
  assert.equal(read([signal,following],{...options,expectedNextDay:null}).pending,true);
  assert.equal(read([signal,following],options).date,'20261204');
  const previous={...signal,date:'20261201',close:9};
  const r=read([previous,signal,following],options);
  assert.equal(r.sigPre,null);assert.equal(r.sameDayLimit,null);
});
test('B02 B05 显式错股、复权冲突、撤回及模拟记录不构成真实结果',()=>{
  for(const patch of [{code:'000001'},{symbol:'000001'},{tradeDate:'20261203'},{sourceConflict:true},
    {simulated:true},{synthetic:true},{retractedAt:1},{status:'withdrawn'},{adjust:'qfq',priceBasis:'unadjusted'}]){
    assert.equal(read([signal,{...following,...patch}],options).pending,true,JSON.stringify(patch));
  }
  assert.equal(read([{...signal,priceBasis:'qfq'},{...following,priceBasis:'unadjusted'}],options).pending,true);
  assert.equal(read([{...signal,code:'600001'},{...following,symbol:'600001'}],options).pending,false);
});
test('L19 B04 未定稿的当日与次日K线不充作收盘证据',()=>{
  const before=read([signal,following],{...options,isFinal:()=>false});
  assert.equal(before.pending,true);assert.equal(before.sigClose,undefined);
  const intraday=read([signal,following],{...options,isFinal:key=>key==='20261203'});
  assert.equal(intraday.pending,true);assert.equal(intraday.sigClose,10);
  assert.equal(intraday.closePct,undefined);
  assert.equal(intraday.signalDay.date,'20261203');
});
test('L19 原次日消费者使用实际日历及同一次K线收据的定稿门禁',async()=>{
  let calls=0,at=Date.parse('2026-12-04T13:00:00+08:00');
  const metadata=new Map([['600001',{snapshot:{receivedAt:at}}]]);
  const realCalendar=require('../src/core/a-share-calendar');
  const fn=new Function('A','klineRows','Date','_klineReadMeta','prevTradeDay','nextTradeDay','require',
    source.slice(start,end)+'\nreturn auctionNextDayOutcome;')({limitPctOf:()=>10},async(code,n,opts)=>{
      calls++;assert.equal(opts.cacheOnly,true);assert.equal(opts.retainDated,true);
      opts.receipt.meta={snapshot:{receivedAt:at}};return [signal,following];
    },
    class extends Date{static now(){return at}},metadata,()=> '2026-12-02',()=> '2026-12-04',()=>realCalendar);
  assert.equal((await fn('600001','样本','20261203')).pending,true);
  at=Date.parse('2026-12-04T15:11:00+08:00'); // shared metadata stays stale
  const r=await fn('600001','样本','20261203');
  assert.equal(r.pending,false);assert.equal(calls,2);assert.equal(r.signalDay.close,10);
  assert.ok(source.includes('const sigDay = outcome.signalDay || null;'));
});

test('L19 原留档保留竞价阶段及真实原价、报价、接收和写入时钟；原日期/代码去重不改历史',()=>{
  const start=source.indexOf('function auctionLogSignalEvidence(');
  const end=source.indexOf('function computeNdOutcome(',start);
  assert.ok(start>=0&&end>start);
  const observed=Date.parse('2026-12-03T09:24:30+08:00');
  const recorded=observed+45000;
  const make=(code,patch={})=>({code,name:'样本',auctionPct:1,auctionEvidenceKind:'indicative-reference',
    fourteenAuctionEvidence:{code,quoteAt:observed-30000,receivedAt:observed-20000,quoteSource:'eastmoney-auction',price:10,...patch}});
  const strong=make('600001'),sub=make('600002'),bad=make('600003',{receivedAt:observed+1});
  const S={auction:{date:'20261203',phase:2,signalObservedAt:observed,strong:[strong,bad],subStrong:[sub]}};
  const legacy={date:'20261203',code:'600004',score:12};
  const archive=[legacy];let saves=0;
  const fn=new Function('S','loadAuctionLog','saveAuctionLog','Date','console',source.slice(start,end)+'\nreturn logAuctionSignals;')
    (S,()=>archive,()=>{saves++},class extends Date{static now(){return recorded}}, {log(){},error(e){throw Error(e)}});
  fn(new Map());
  assert.equal(saves,1);assert.equal(archive.length,4);
  for(const code of ['600001','600002']){
    const e=archive.find(r=>r.code===code).auctionSignalEvidence;
    assert.deepEqual(e,{status:'observed-unverified',phase:2,kind:'indicative-reference',observedAt:observed,
      recordedAt:recorded,quoteAt:observed-30000,receivedAt:observed-20000,source:'eastmoney-auction',price:10});
  }
  assert.equal(archive.find(r=>r.code==='600003').auctionSignalEvidence.status,'unknown');
  assert.equal(legacy.auctionSignalEvidence,undefined);
  strong.fourteenAuctionEvidence.price=99;fn(new Map());
  assert.equal(archive.find(r=>r.code==='600001').auctionSignalEvidence.price,10);assert.equal(saves,1);
  S.auction={...S.auction,date:null,strong:[make('600005')],subStrong:[]};fn(new Map());assert.equal(archive.length,4);
  const result=core([signal,following],archive.find(r=>r.code==='600001').date,'600001','样本',options);
  assert.equal(result.pending,false);assert.equal(result.date,'20261204');
  assert.ok(source.includes('signalObservedAt:_nd.getTime()'));
});

test('C04 startup keeps newest 1500 signals, mirrors older records, and recovers across equal-size replacement',t=>{
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'auction-restart-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const main=path.join(root,'auction_log.json'),mirror=path.join(root,'durable','auction_log.json');
 const rows=Array.from({length:1502},(_,i)=>({date:i>=1500?'20261217':'20261216',code:String(600000+i)}));
 fs.mkdirSync(path.dirname(mirror));fs.writeFileSync(main,JSON.stringify(rows.slice(0,1500)));
 fs.writeFileSync(mirror,JSON.stringify(rows.slice(1500)));
 const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
 const boot=()=>new Function('fs','path','__dirname','readJsonSafe','atomicWrite',
  source.slice(source.indexOf('const AUCTION_LOG_FILE ='),source.indexOf('function auctionLogSignalEvidence('))+
  ';return {loadAuctionLog,saveAuctionLog}')(fs,path,root,read,(file,text)=>{fs.writeFileSync(file,text);return true});
 const instance=boot(),log=instance.loadAuctionLog();
 assert.deepEqual(log,rows.slice(2));assert.deepEqual(read(main),log);assert.deepEqual(read(mirror),rows);
 log.push({date:'20261218',code:'600000'});instance.saveAuctionLog();
 assert.equal(read(mirror).length,1503);assert.equal(read(main).length,1500);
 assert.equal(boot().loadAuctionLog().at(-1).date,'20261218');
 fs.writeFileSync(mirror,'unreadable');
 for(const code of ['600002','600003']){
  instance.loadAuctionLog().push({date:'20261218',code});instance.saveAuctionLog();
 }
 assert.equal(fs.readFileSync(mirror,'utf8'),'unreadable');
 assert.equal(read(main).length,1502);
 assert.equal(read(main).at(-1).code,'600003');
});

test('SYS17 restart repairs equal-size duplicate windows, restores missing mirrors and never rotates same-day history',t=>{
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'auction-retention-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const main=path.join(root,'auction_log.json'),mirror=path.join(root,'durable','auction_log.json');
 const rows=Array.from({length:1503},(_,i)=>({date:'20261218',code:String(600000+i)}));
 const read=file=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
 let writes=0;
 const boot=()=>new Function('fs','path','__dirname','readJsonSafe','atomicWrite',
  source.slice(source.indexOf('const AUCTION_LOG_FILE ='),source.indexOf('function auctionLogSignalEvidence('))+
  ';return loadAuctionLog()')(fs,path,root,read,(file,text)=>{writes++;fs.writeFileSync(file,text);return true});
 fs.mkdirSync(path.dirname(mirror));
 fs.writeFileSync(main,JSON.stringify([rows[0],rows[0]]));
 fs.writeFileSync(mirror,JSON.stringify([rows[1]]));
 assert.deepEqual(boot(),rows.slice(0,2));
 assert.deepEqual(read(main),rows.slice(0,2));assert.deepEqual(read(mirror),[rows[1],rows[0]]);
 fs.unlinkSync(mirror);
 boot();assert.deepEqual(read(mirror),rows.slice(0,2));
 fs.writeFileSync(mirror,JSON.stringify(rows));
 fs.writeFileSync(main,JSON.stringify(rows.slice(-1500)));
 writes=0;
 for(let i=0;i<3;i++)assert.deepEqual(boot(),rows.slice(-1500));
 assert.equal(writes,0);
 assert.deepEqual(read(mirror),rows);
});
