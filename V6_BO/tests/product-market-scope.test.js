'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {reconcile,quoteCounts,createListingSupplement,createExchangeRoster,readRoster}=require('../src/server/exchange-roster');
const {monitorPlan}=require('../src/core/monitor-capacity');
const {intradayDiscoveries}=require('../src/core/intraday-discoveries');
const {createAuctionDisplay}=require('../src/research/auction-display');
const day='2026-12-02',at=Date.parse(day+'T09:25:00+08:00');
const row=(code,extras={})=>({code,name:'研究股票',price:10,volume:100,quoteAt:at-1000,receivedAt:at,quoteSource:'eastmoney',
 canTrade:true,canNotify:true,pct:4,speed:1,amount:3e8,floatCap:4e9,turnover:3,...extras});

test('listing archive requires every numbered BSE receipt including its last page',t=>{
 const hash=value=>require('node:crypto').createHash('sha256').update(value).digest('hex');
 const app=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-listing-pages-'));
 const root=path.join(app,'data','exchange-roster'),directory=path.join(root,day);
 t.after(()=>fs.rmSync(app,{recursive:true,force:true}));fs.mkdirSync(directory,{recursive:true});
 const securities=Object.fromEntries(['沪市主板','深市主板','科创板','创业板','北交所'].map((board,index)=>
  [String(600000+index),[board,'测试用例','2000-01-01',null]]));
 const sources=['sse-main','sse-star','szse-meta','szse','bse','bse-1','bse-2'].map((label,index)=>{
  const raw=label.startsWith('bse')?'null('+JSON.stringify([{number:index-4,totalPages:3}])+')':label;
  fs.writeFileSync(path.join(directory,label+'.gz'),require('node:zlib').gzipSync(raw));
  return {label,receivedAt:new Date(at).toISOString(),sha256:hash(raw)};
 });
 const manifest={schema:1,day,receivedAt:at,securities,securitiesSha256:hash(JSON.stringify(Object.entries(securities))),sources};
 const write=(rows,fields)=>fs.writeFileSync(path.join(directory,'roster.json'),JSON.stringify({...manifest,...fields,sources:rows}));
 write(sources);assert.equal(readRoster(root,day)?.codes.size,5);
 for(const missing of ['bse-1','bse-2']){
  write(sources.filter(row=>row.label!==missing));assert.equal(readRoster(root,day),null);
 }
 write(sources);assert.equal(readRoster(root,day)?.codes.size,5);
 const display=createExchangeRoster(app).display;
 const reported=display(day,[row('600000')],at,at);
 assert.deepEqual(reported.identity,{st:null,starSt:null,newListings:null,excludedDepositary:null,archiveCount:7,verifiedMembership:false});
 assert.deepEqual(reported.quotes.absentCodes,['600001','600002','600003','600004']);
 assert.equal(reported.quotes.absent,4);
 write(sources.map(source=>({...source,url:'https://query.sse.com.cn/sseQuery/commonQuery.do',method:'GET',params:{}})),{excluded:[]});
 assert.equal(readRoster(root,day),null,'a self-consistent digest does not replace replay of a declared exchange archive');
});

test('exchange join uses identities and acquisition cutoff; quote categories conserve the roster',()=>{
 const rows=[row('600001',{pct:0}),row('600002'),row('600002'),row('600003',{quoteAt:null}),row('600004',{quoteAt:at-86400000}),row('000001')];
 const roster={codes:new Set(['600001','600002','600003','600004','600005']),day,receivedAt:at,counts:{}};
 const result=reconcile(roster,rows,day,at);
 assert.deepEqual(result.missing,['600005']);assert.deepEqual(result.outside,['000001']);
 assert.equal(result.matched,4);assert.equal(result.listed,5);assert.equal(reconcile(roster,rows,day,at-1),null);
 const {totals,absentCodes}=quoteCounts(roster,rows,at);
 assert.deepEqual(absentCodes,['600005']);
 assert.equal(totals.absent+totals.conflict+totals.unknown+totals.priorDay+totals.dated,result.listed);
 assert.deepEqual([totals.absent,totals.unknown,totals.priorDay,totals.conflict,totals.flat],[1,1,1,1,1]);
});

test('public batch changes can enter the original strategy patrol with no premarket selection',()=>{
 const at=Date.parse(day+'T10:00:00+08:00');
 const sample=(code,patch)=>row(code,{quoteAt:at-1000,receivedAt:at,priceBasis:'unadjusted',...patch});
 const rows=[sample('600001'),sample('600003',{speed:null}),sample('600004',{quoteAt:at-600001}),sample('600005',{canTrade:false}),
  sample('600006'),sample('600006'),sample('600008',{name:'*ST案例'})];
 const batch={rows,now:at,receivedAt:at};
 const plan=monitorPlan({},[],[],0,['600009'],batch);
 assert.deepEqual(plan.strategyCodes,['600001']);assert.deepEqual(plan.marketCodes,['600001']);assert.deepEqual(plan.codes,['600009','600001']);
 assert.deepEqual(monitorPlan({},[],[],0,[],{...batch,now:at+90001}).codes,[]);
 const base={publicMarketDiscovery:true,code:'600001',name:'研究股票',signalId:'example',type:'趋势票',ts:at,
  quoteAt:at-1000,receivedAt:at,qualityEvidence:{canNotify:true},price:10,quoteSource:'eastmoney',evidenceArchiveStatus:'archived'};
 const signals=[base,{...base,signalId:'new',ts:at+1000},{...base,code:'600002',publicMarketDiscovery:false},
  {...base,code:'600003',evidenceArchiveStatus:'unavailable'},{...base,code:'600004',quoteAt:at-15001}];
 assert.deepEqual(intradayDiscoveries(signals,day,at+1000).items.map(r=>[r.code,r.signalId]),[['600001','new']]);
});

test('auction freezes the observations actually known by 09:25 and restores identical bytes after late evidence',async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-auction-cutoff-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 let now=at-60000;
 const options={directory,clock:()=>now,readSeals:async()=>[],readPrint:async()=>null,
  readIndicative:async code=>({code,tradeDate:day,quoteSource:'eastmoney-auction',preClose:10,receivedAt:now,
   bars:[{quoteAt:now-1000,price:10.5}]}),listingForDay:()=>({codes:new Set(['600001']),receivedAt:at+1})};
 const read=createAuctionDisplay(options);
 const params={day,previousDay:'2026-12-01',previousWatch:{day:'2026-12-01',knownAt:now-86400000,items:[{code:'600001',name:'研究股票'}]}};
 const visit=(fn,minute,index)=>fn({...params,session:{day:'20261202',trading:true,minute},index});
 visit(read,564);await new Promise(resolve=>setImmediate(resolve));
 now=at+2000;
 const snapshot=visit(read,565).cutoffReceipt;
 assert.equal(snapshot.indicativeRecords,1);assert.equal(snapshot.finalEvidenceCount,0);assert.equal(snapshot.expectedListed,null);
 assert.equal(snapshot.recordedAt,now);
 const file=path.join(directory,day+'.cutoff.json'),bytes=fs.readFileSync(file,'utf8');
 now=at+300000;
 const late={day,knownAt:now,tiers:[{name:'1进2',members:[{code:'600001',name:'研究股票',firstSeal:'09:25:00'}]}]};
 const recovered=visit(createAuctionDisplay(options),570,late);
 assert.deepEqual(recovered.cutoffReceipt,snapshot);assert.equal(recovered.items[0].knownAt,now);
 assert.equal(fs.readFileSync(file,'utf8'),bytes);
});


test('targeted quote recovery retains zero, original time, permissions and retry budget',async()=>{
 const roster={day,receivedAt:at-1,codes:new Set(['600001','600002','600003'])};
 const rows=[row('600001')],supplement=createListingSupplement();
 let calls=0;
 const read=async codes=>{
  calls++;assert.deepEqual(codes,['600002','600003']);
  return [row('600002',{quoteSource:'tencent',volume:0}),row('600003'),row('600003'),row('600004')];
 };
 const updated=await supplement(roster,rows,read,at);
 assert.deepEqual(updated.map(item=>item.code),['600001','600002']);
 assert.equal(updated[1].quoteAt,at-1000);assert.equal(updated[1].canTrade,false);assert.equal(updated[1].volume,0);
 const reused=await supplement(roster,rows,read,at+60000);
 assert.equal(reused[1].quoteAt,updated[1].quoteAt);assert.equal(reused[1].quoteFreshness,'stale');assert.equal(calls,1);
 assert.equal(quoteCounts(roster,updated,at).totals.changeUnknown,1);
});


test('official auction calculation rejects ordinary prices, stale sessions, duplicate identities and late continuous quotes',()=>{
 const {auctionSourceRows}=require('../src/core/auction-source-rows');
 const good=row('600001',{quoteAt:at,receivedAt:at+1000,preClose:9,open:10});
 assert.equal(auctionSourceRows([good],3,at+30000)[0].auctionEvidenceKind,'provider-opening-field-before-continuous');
 for(const invalid of [{volume:0},{quoteAt:at-1},{open:null},{quoteSource:'sina'},{sourceConflict:true},{synthetic:true},{receivedAt:at+60000}]){
  assert.deepEqual(auctionSourceRows([{...good,...invalid}],3,at+30000),[]);
 }
 assert.deepEqual(auctionSourceRows([good,good],3,at+30000),[]);
 assert.deepEqual(auctionSourceRows([good],0,at+360000),[]);
 assert.deepEqual(auctionSourceRows([good],2,at-2000),[]);
 const observed={day,code:'600001',name:'研究股票',source:'东方财富竞价分时',quoteAt:at-10000,receivedAt:at-2000,knownAt:at-1500,price:10,preClose:9,openPct:11.11};
 const [ind]=auctionSourceRows([good],2,at-1000,{day,indicativeObserved:[observed]});
 assert.equal(ind.amount,null);assert.equal(ind.quoteAt,observed.quoteAt);assert.equal(ind.canNotify,false);
});

test('spare monitor capacity rotates eligible public anomalies without displacing held symbols',()=>{
 const at=Date.parse(day+'T10:00:00+08:00');
 const sample=(code,patch)=>row(code,{quoteAt:at-1000,receivedAt:at,priceBasis:'unadjusted',...patch});
 const positions=Object.fromEntries(Array.from({length:216},(_,i)=>[String(600000+i),{}]));
 const rows=Array.from({length:16},(_,i)=>sample(String(601000+i),{speed:16-i}));
 const seen=new Set();let afterCode='';
 for(let pass=0;pass<8;pass++){
  const plan=monitorPlan({pool:{positions}},[],[],0,[],{rows,receivedAt:at,now:at+1000,afterCode});
  assert.equal(plan.codes.length,220);assert.ok(Object.keys(positions).every(code=>plan.codes.includes(code)));
  assert.ok(plan.marketCodes.includes('601000'));
  for(const code of plan.marketCodes)seen.add(code);
  afterCode=plan.nextDiscoveryCode;
 }
 assert.equal(seen.size,16);
});

test('dated suspension report joins disclosed intervals by listing identity and leaves tradability unknown',async()=>{
 const {fetchSuspensionInventory}=require('../src/core/public-stock-status-evidence');
 const {announcementSummary}=require('../src/server/exchange-roster');
 const raw=Buffer.from(JSON.stringify({result:{count:3,pages:1,data:[
  {SECURITY_CODE:'600001',SUSPEND_START_TIME:'2026-12-02 09:30:00',SUSPEND_END_TIME:'2026-12-02 15:00:00'},
  {SECURITY_CODE:'600002',SUSPEND_START_TIME:'2026-12-03 09:30:00'},
  {SECURITY_CODE:'600003',SUSPEND_START_TIME:'2026-11-30 09:30:00',PREDICT_RESUME_DATE:'2026-12-01'}
 ]}}));
 const inventory=await fetchSuspensionInventory(day,async()=>raw,()=>at);
 const roster={day,codes:new Set(['600001','600002','600003'])};
 const view=announcementSummary(inventory,roster,at);
 assert.equal(view.datedReportRows,3);assert.deepEqual(view.codes,['600001']);assert.equal(view.tradableCount,null);
 assert.equal(announcementSummary(inventory,roster,at-1),null);
 const truncated=Buffer.from(JSON.stringify({result:{pages:1,count:1,data:[]}}));
 await assert.rejects(fetchSuspensionInventory(day,async()=>truncated,()=>at),/总行数/);
});

test('public market broadcasts and state expose only independently public frozen triggers',()=>{
 const {publicSignals}=require('../src/core/intraday-discoveries');
 const common={code:'600001',publicMarketDiscovery:true,evidenceArchiveStatus:'archived',signalId:'observed'};
 assert.deepEqual(publicSignals([common,{...common,code:'600002',publicMarketDiscovery:false},
  {...common,code:'600003',publicMarketDiscovery:undefined},{...common,code:'600004',evidenceArchiveStatus:'unavailable'}]),[common]);
});

test('same-day provider fields preserve zero, estimate, contradiction, bad units, outsiders and time boundaries',()=>{
 const codes=['600001','600002','600003','600004','600005','600006'];
 const roster={codes:new Set(codes),day};
 const rows=codes.map(code=>row(code,{volumeUnit:'lots',amountUnit:'CNY',amountMethod:'reported'}));
 Object.assign(rows[0],{volume:0,amount:0,turnover:0,preClose:0,quoteAt:at-15000});
 Object.assign(rows[1],{amount:0,volume:1,turnover:null,quoteAt:at-15001,receivedAt:at-1});
 Object.assign(rows[2],{amountMethod:'close-times-volume-estimate',volumeUnit:'bad',quoteAt:at-15001});
 Object.assign(rows[3],{quoteSource:'tencent',turnover:'0'});rows[5].volumeShares=1;
 rows.push(row(codes[4]),row('000001'));
 const {measurements:[em,tx],totals}=quoteCounts(roster,rows,at);
 assert.equal(totals.conflict,2);assert.equal(totals.dated,4);
 assert.deepEqual([em.dated,em.staleOnArrival,em.expiredWhileWaiting,em.inWindowAtBatch],[3,1,1,1]);
 assert.deepEqual(em.fields.amountYuan,{zero:1,conflict:1,estimated:1,missing:0,present:0,invalid:0});
 assert.deepEqual(em.volumeUnits,{lots:2});assert.deepEqual([em.earliest,em.latest],[at-15001,at-15000]);
 assert.deepEqual(em.zeroVolume,[{code:codes[0],quoteAt:at-15000,receivedAt:at,zeroAmount:true,invalidPrices:[]}]);
 assert.equal(em.fields.preClose.invalid,1);assert.equal(em.fields.turnover.zero,1);
 assert.equal(em.fields.volumeShares.invalid,1);assert.equal(tx.fields.volumeShares.present,1);
 assert.equal(tx.fields.turnover.invalid,1);
 for(const s of [em,tx])for(const field of Object.values(s.fields))assert.equal(Object.values(field).reduce((a,b)=>a+b),s.dated);
});

test('dated breadth rejects retracted, superseded, adjusted and offline prices while retaining a stale original',()=>{
 const codes=['601001','601002','601003','601004','601005','601006'];
 const rows=[{withdrawn:true},{supersededAt:at},{priceBasis:'qfq'},{quoteMode:'demo'},{fixture:'no'},
  {quoteAt:at-15001,quoteFreshness:'stale',canTrade:false}].map((patch,i)=>row(codes[i],patch));
 const {totals,measurements}=quoteCounts({codes:new Set(codes),day},rows,at);
 assert.equal(totals.unknown,5);assert.equal(totals.dated,1);assert.equal(measurements[0].staleOnArrival,1);
});

test('supplement responses cannot cross a roster swap or replace a later primary row',async()=>{
 for(const swap of [true,false]){
  const supplement=createListingSupplement(),roster={day,codes:new Set(['600001','600002']),receivedAt:at};
  const next=swap?{...roster,codes:new Set(['600001','600003'])}:roster;
  const rows=[row('600001')];
  let release;
  const delayed=supplement(roster,rows,()=>new Promise(resolve=>{release=resolve;}),at);
  const current=[...rows,row(swap?'600003':'600002')];
  const never=async()=>{throw Error('unexpected call');};
  await supplement(next,current,never,at+5);
  release([row('600002',{quoteSource:'tencent'})]);
  assert.deepEqual(await delayed,rows);
  const follow=await supplement(next,rows,async()=>[],at+10);
  assert.deepEqual(follow,rows);
 }
});
test('supplement rejects synthetic, disputed, delayed and wrong-day identities before retention',async()=>{
 const roster={day,codes:new Set(['600001','600002']),receivedAt:at};
 for(const patch of [{synthetic:true},{sourceConflict:true},{delayed:true},{tradeDate:'2026-12-01'},{receivedAt:at+86400000}]){
  const rows=[row('600001')];
  const result=await createListingSupplement()(roster,rows,async()=>[row('600002',{quoteSource:'tencent',...patch})],at);
  assert.deepEqual(result,rows,JSON.stringify(patch));
 }
});

test('official SZSE share column follows the verified workbook and stays out of the live universe',t=>{
 const {execFileSync}=require('node:child_process');
 const py=process.env.V6_MODEL_PYTHON||'python3',script=path.resolve(__dirname,'../scripts/exchange-roster.py');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'szse-capital-'));
 t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
 // Build an isolated miniature workbook, never invoke the network reader.
 const prepare=String.raw`
import sys,runpy,datetime as dt,json,gzip,hashlib,io,zipfile
from pathlib import Path
src,out,date=sys.argv[1:]
g=runpy.run_path(src)
n=g['NS'][1:-1]
dest=Path(out)/date
dest.mkdir()
def workbook(amount='20,000',heading='A股流通股本',formula=''):
 buf=io.BytesIO()
 with zipfile.ZipFile(buf,'w') as z:
  z.writestr('xl/workbook.xml',f'<workbook xmlns="{n}"><sheets><sheet name="A股列表"/></sheets></workbook>')
  lines=[]
  for j,values in enumerate([['板块',heading,'A股代码','A股总股本','A股简称','A股上市日期'],['主板',amount,'000586','30,000','甲','2019-01-01'],['创业板','1,000','300001','2,000','乙','2019-01-01']],1):
   cells=''.join('<c r="'+k+str(j)+'" t="inlineStr">'+(formula if j==2 and k=='B' else '')+'<is><t>'+v+'</t></is></c>' for k,v in zip('ABCDEF',values))
   lines.append('<row>'+cells+'</row>')
  z.writestr('xl/worksheets/sheet1.xml',f'<worksheet xmlns="{n}"><sheetData>'+''.join(lines)+'</sheetData></worksheet>')
 return buf.getvalue()
for case in [{'amount':'30,001'},{'amount':'1万'},{'amount':'1,20'},{'amount':'0'},{'amount':'1.0'},{'amount':'99999999999999999'},{'heading':'B股流通股本'},{'formula':'<f>123</f>'}]:
 cap={}
 assert len(list(g['shenzhen_rows'](workbook(**case),float_shares=cap)))==2 and '000586' not in cap
sources=[]
def read(label,url,params,post,refer):
 if label=='szse':b=workbook()
 elif label=='szse-meta':b=json.dumps([dict(metadata=dict(name='A股列表',subname=date,tabkey='tab1',recordcount=2))]).encode()
 elif label=='bse':
  bse=dict(xxjsrq=date.replace('-',''),xxzqjb='T',xxfcbj='2',xxzqdm='920001',xxzqjc='丙',fxssrq='20240101',xxfxsgb=20000,xxzgb=40000)
  b=('null('+json.dumps([dict(number=0,totalPages=1,totalElements=1,numberOfElements=1,content=[bse],lastPage=True)])+')').encode()
 else:
  star=label=='sse-star'
  item=dict(STOCK_TYPE='8' if star else '1',LIST_BOARD='2' if star else '1',A_STOCK_CODE='688001' if star else '600000',SEC_NAME_CN='丁',LIST_DATE='20200101',DELIST_DATE='-')
  b=json.dumps(dict(pageHelp=dict(pageCount=1,pageNo=1,total=1),result=[item])).encode()
 (dest/(label+'.gz')).write_bytes(gzip.compress(b))
 sources.append(dict(label=label,url=url,params=params,method='POST' if post else 'GET',receivedAt=date+'T09:00:00+08:00',sha256=hashlib.sha256(b).hexdigest()))
 return b
members,excluded=g['collect'](date,read)
received=int(dt.datetime.fromisoformat(date+'T09:01:00+08:00').timestamp()*1000)
t=dict(schema=1,day=date,receivedAt=received,sources=sources,securities=members,excluded=excluded,securitiesSha256=g['membership_digest'](members))
(dest/'roster.json').write_text(json.dumps(t))
`;
 execFileSync(py,['-I','-B','-c',prepare,script,root,day]);
 const digest=execFileSync(py,['-I','-B',script,root,'--verify-day',day],{encoding:'utf8'}).trim();
 assert.match(digest,/^[a-f\d]{64}$/);
 const roster=readRoster(root,day);assert.equal(roster.codes.size,5);assert(roster.identity.verifiedMembership);
 assert(roster.boards instanceof Map);assert.deepEqual([...roster.boards],[
  ['000586','深市主板'],['300001','创业板'],['600000','沪市主板'],['688001','科创板'],['920001','北交所']]);
 assert(!Object.keys(roster).includes('boards'));assert(!JSON.stringify(roster).includes('floatShares'));
 // MD02 uses only the existing, locally replayed miniature exchange archive.
 const observedAt=Date.parse(day+'T10:30:00+08:00');
 const rowsByBoard=[...roster.codes].map(code=>row(code,{quoteAt:observedAt,receivedAt:observedAt,
  priceBasis:'unadjusted',quoteSource:code==='000586'?'tencent':'eastmoney',volumeUnit:'shares',amount:1000,
  amountUnit:'CNY',amountMethod:'reported',...(code==='920001'?{volume:0,amount:0,turnover:0}:{})}));
 const bySource=quoteCounts(roster,rowsByBoard,observedAt).measurements;
 assert.equal(bySource.length,2);
 for(const g of bySource){
  const c=g.boardCoverage;
  assert.equal(c.rosterSha256,roster.sha256);
  assert.equal(c.scope,'cn-a-share-observations');
  assert.equal(c.rows.length,5);
  assert.equal(c.rows.reduce((n,b)=>n+b.listed,0),5);
  assert.equal(c.rows.reduce((n,b)=>n+b.dated,0),g.dated);
  assert.equal(c.rows.filter(b=>b.exchange==='SSE').length,2);
  assert.equal(c.rows.filter(b=>b.exchange==='SZSE').length,2);
  const b=c.rows.find(b=>b.exchange==='BSE');
  assert.equal(b.zeroVolume,g.provider==='eastmoney'?1:0);
  assert.equal(b.withTurnover,0);
  assert.equal(g.provider==='eastmoney'?3:1,c.rows.reduce((n,b)=>n+b.withTurnover,0));
  assert.equal(JSON.stringify(c).includes('000586'),false);
 }
 const altered=roster.boards.get('000586');
 roster.boards.set('000586','沪市主板');
 assert.equal(quoteCounts(roster,rowsByBoard,observedAt).measurements[0].boardCoverage,undefined);
 roster.boards.set('000586',altered);
 const {exchangeTurnover}=require('../src/server/exchange-roster');
 const end=Date.parse(day+'T15:15:00+08:00');
 const m={tradeDate:day,code:'000586',availableAt:end,checkedAt:end,scope:'market-close',source:'tencent',
  canTrade:false,canTrain:false,canNotify:false,retrospective:true,turnoverUnit:'percent',turnover:0.51,volumeShares:101};
 const evidence=exchangeTurnover(m,roster);
 assert.equal(evidence.floatShares,20000);assert.equal(evidence.comparison,'consistent');
 assert.equal(evidence.recomputedTurnover,0.51);assert.equal(evidence.availableAt,end);
 assert.equal(exchangeTurnover({...m,turnover:0},roster).comparison,'different');
 assert.equal(exchangeTurnover({...m,turnover:null},roster).comparison,'missing');
 for(const patch of [{code:'600000'},{tradeDate:'2026-12-03'},{canTrain:true},{volumeShares:0},{source:'sina'},{turnoverUnit:'ratio'}])
  assert.equal(exchangeTurnover({...m,...patch},roster),null);
 assert.equal(exchangeTurnover(m,{...roster}),null);
 const q={code:'000586',quoteSource:'tencent',tradeDate:day,priceBasis:'unadjusted',price:10,quoteAt:end-9000,
  receivedAt:end,volumeUnit:'shares',volume:101,turnover:0.51};
 const {compileSzseTurnover}=require('../src/strategy/research36-observation');
 const tick={...q,high:10.1,low:9,preClose:9.5,pct:5.26,canTrade:true,quoteFreshness:'recent-unverified',quoteMode:'public-live-unverified'};
 const batch={rows:[tick],at:end,snapshotVersion:'b'.repeat(64)};
 const run=(b,r=roster)=>compileSzseTurnover(q.code,day,b,r,end+1000);
 const result=run(batch);
 assert.equal(result?.scope,'szse-turnover');
 assert.equal(result.evidence.capital.recomputedTurnover,0.51);
 assert.equal(result.evaluations.find(r=>r.id==='turnover').status,'not_matched');
 assert.equal(result.canTrade||result.canNotify||result.canTrain,false);
 assert.equal(run(batch,{...roster}),null);
 for(const patch of [{rows:[tick,tick]},{at:end+1001},{retracted:true},{snapshotVersion:null}])
  assert.equal(run({...batch,...patch}),null,JSON.stringify(patch));
 for(const patch of [{quoteAt:end-15001},{receivedAt:end+1},{symbol:'300001'},{canTrade:false},{status:'retracted'},
   {quoteRecordId:'other'},{quoteSource:'sina'},{pct:5.31},{tradeDate:'2026-12-03'},{volumeUnit:'lots'},
   {priceBasis:'qfq'},{preClose:0},{turnover:0.5},{turnoverUnit:'ratio'},{turnoverConflict:true}])
  assert.equal(run({...batch,rows:[{...tick,...patch}]}),null,JSON.stringify(patch));
 const ui=fs.readFileSync(path.resolve(__dirname,'../public/nova/research.js'),'utf8');
 const validate=Function(ui.slice(ui.indexOf('function validateRuleClose('),ui.indexOf('function strategies(ctx)'))+';return validateRuleClose;')();
 const check=r=>validate({ok:true,result:r},q.code,day,'szse-turnover');
 assert.equal(check(result).result,result);
 assert.throws(()=>validate({ok:true,result},q.code,day));
 for(const change of [r=>r.evidence.capital.floatShares*=2,r=>r.evidence.publishedAt++,r=>r.evidence.capital.canTrade=true,
   r=>r.matched++,r=>r.evaluations.find(x=>x.id==='turnover').checks[0].value++,r=>r.evidence.capital.code='300001']){
   const copy=structuredClone(result);change(copy);assert.throws(()=>check(copy));
 }
 const {snapshotVersionOf}=require('../src/server/market-snapshot-runtime');
 const {quoteUseEligibility}=require('../src/core/quote-observation-view');
 const publication=end+300000;
 function archived(age,patch={}){
  const rows=[{...tick,quoteAt:publication-age,receivedAt:publication,quoteMissingReason:'stale',
   quoteFreshness:'stale',canTrade:false,canNotify:false,baseAnalysisAllowed:true,...patch}];
  const input={rows,at:publication};
  return {...input,snapshotVersion:snapshotVersionOf(input)};
 }
 const review=input=>compileSzseTurnover(q.code,day,input,roster,publication+86400000);
 for(const age of [15001,600000]){
  const src=archived(age),copy=structuredClone(src),receipt=review(src);
  assert.equal(receipt.evidence.publication.ageMs,age);
  assert.equal(receipt.evidence.publication.instantAtPublication,'stale');
  assert.equal(receipt.canTrade||receipt.canNotify||receipt.canTrain,false);
  assert.equal(quoteUseEligibility(src.rows[0],publication).canNotify,false);
  assert.equal(check(receipt).result,receipt);
  for(const alter of [e=>delete e.publication,e=>e.publication.ageMs--,e=>e.publication.canNotify=true,
   e=>e.publication.maxAgeMs++,e=>e.publication.instantAtPublication='recent-unverified']){
   const clone=structuredClone(receipt);alter(clone.evidence);assert.throws(()=>check(clone));
  }
  assert.deepEqual(src,copy);
  src.rows[0].receivedAt--;
  assert.equal(review(src),null);
 }
 for(const age of [15000,600001])assert.equal(review(archived(age)),null);
 for(const patch of [{quoteMissingReason:'delayed'},{canNotify:true},{baseAnalysisAllowed:false},{stale:true},
  {status:'stale'},{quality:{usable:false}},{revoked:true},{quoteStatus:'stale'},{quoteFreshness:'recent-unverified'},
  {quoteSourceConflict:true},{expired:true},{suspended:true},{quoteMode:'imported'},{feedStatus:'invalid'},
  {observedThrough:'2026-12-03'},{receivedAt:publication+1},{volume:1020},{sourceTimestamp:publication}]){
  assert.equal(review(archived(50000,patch)),null,JSON.stringify(patch));
 }
 const {compileExchangeTurnover}=require('../src/strategy/research36-observation');
 const bse=archived(20000);bse.rows[0].code='920001';
 const readBse=x=>compileExchangeTurnover('bse','920001',day,x,roster,publication+86400000);
 const checkBse=x=>validate({ok:true,result:x},'920001',day,'bse-turnover');
 assert.equal(readBse(bse),null); // edited code without matching digest
 bse.snapshotVersion=snapshotVersionOf(bse);
 const north=readBse(bse);
 assert.equal(north.evidence.capital.floatShares,20000);
 assert.equal(north.evidence.capital.source,'bse');
 assert.equal(north.evidence.capital.recomputedTurnover,0.51);
 assert.equal(north.scope,'bse-turnover');
 assert.equal(checkBse(north).result,north);
 assert.equal(compileSzseTurnover('920001',day,bse,roster,publication),null);
 assert.equal(compileExchangeTurnover('bse',q.code,day,batch,roster,publication),null);
 for(const patch of [{source:'szse'},{code:'000586'},{scope:'szse-a-share-list'},{floatShares:null}]){
  const copy=structuredClone(north);Object.assign(copy.evidence.capital,patch);
  assert.throws(()=>checkBse(copy));
 }
 const northSummary=quoteCounts(roster,bse.rows,publication).measurements[0];
 assert.equal(northSummary.bseTurnover.consistent,1);
 assert.equal(northSummary.baseAtPublication,null);
 assert.deepEqual(northSummary.closeWindow,{baseOnly:1,within15s:0,ineligible:0});
 assert.equal(northSummary.bseTurnover.pages[0].sourceHash,north.evidence.capital.sourceHash);
 assert.equal(northSummary.szseTurnover,undefined);
 assert.equal(JSON.stringify(roster).includes('floatShares'),false);
 const agg=rows=>quoteCounts(roster,rows,end).measurements[0]?.szseTurnover;
 assert.equal(agg([q]).consistent,1);
 assert.equal(agg([q,{...q,code:'300001',volume:0}]).zeroVolume,1);
 assert.equal(agg([{...q,turnoverUnit:'ratio'}]).unavailable,1);
 assert.equal(agg([q,q]),undefined);
 assert.equal(agg([{...q,quoteAt:at}]),undefined);
 fs.appendFileSync(path.join(root,day,'szse.gz'),'bad');assert.equal(readRoster(root,day),null);
});

test('source counts keep 10-minute eligibility separate from immediate age, wait and optional field proof',()=>{
 const at=Date.parse(day+'T10:30:00+08:00');
 const codes=['600001','600002','600003','600004','600005'];
 const roster={codes:new Set(codes),day};
 const rows=codes.map((code,i)=>row(code,{priceBasis:'unadjusted',quoteAt:at-[600000,600001,600002,15001,15000][i],
   receivedAt:at-(i===2?5000:0),speed:0,volumeRatio:null,mainInflow:null,fiveMinuteChangePct:null}));
 rows[0].fieldIssues={f10:'malformed'};
 rows[3].quoteSource='eastmoney';rows[3].mainInflow=0;
 rows[4].speed=undefined;rows[4].fiveMinuteChangePct=1.3;
 const {measurements:[group]}=quoteCounts(roster,rows,at);
 assert.deepEqual(group.baseAtPublication,{within10m:3,staleOnArrival:1,expiredWhileWaiting:1,other:0});
 assert.equal(group.inWindowAtBatch,1);assert.equal(group.closeWindow,null);
 const fields=group.screeningFields;
 assert.equal(fields.speed.zero,2);assert.equal(fields.speed.missing,1);
 assert.equal(fields.volumeRatio.invalid,1);assert.equal(fields.volumeRatio.missing,4);
 assert.equal(fields.mainInflow.unverified,1);assert.equal(fields.mainInflow.zero,0);
 assert.equal(fields.fiveMinuteChangePct.present,1);
 for(const counts of Object.values(fields))assert.equal(Object.values(counts).reduce((n,v)=>n+v,0),5);
});
test('09:25 opening observation survives the instant TTL without reviving trading eligibility',()=>{
 const {auctionSourceRows}=require('../src/core/auction-source-rows');
 const {quoteUseEligibility}=require('../src/core/quote-observation-view');
 const good=row('002045',{quoteAt:at,receivedAt:at+15594,quoteSource:'tencent',price:14.40,preClose:13.46,open:14.40,
  priceBasis:'unadjusted',tradeDate:day,baseAnalysisAllowed:true,quoteFreshness:'stale',canTrade:false,canNotify:false});
 const read=(over={},now=at+15600)=>auctionSourceRows([{...good,...over}],3,now);
 const [r]=read();
 assert.equal(r.quoteAt,at);assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);
 assert.equal(quoteUseEligibility(r,at+15600).canTrade,false);
 for(const invalid of [{baseAnalysisAllowed:false},{replay:true},{quoteStatus:'withdrawn'},{tradeDate:'2026-12-01'},
   {halt:true},{imported:true},{quoteMode:'delayed'},{quoteSourceConflict:true},{priceBasis:'hfq'},{receivedAt:at-1}]){
  assert.deepEqual(read(invalid),[],JSON.stringify(invalid));
 }
 assert.deepEqual(read({},at+300000),[]);
});
