'use strict';
// Original settlement loop, provider guard and private disk writer, isolated
// from the running server. No wall-clock substitution in production.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
const {writePrivateSettings}=require('../src/server/settings-paths');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
const loop=source.slice(source.indexOf('const _kdc = {'),source.indexOf("setInterval(guard('klineDaySettle'"));
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');

function harness(root,at,em,io=fs){
 const state={klines:new Map()},visited=[],errors=[];
 class Clock extends Date {constructor(...args){super(...(args.length?args:[at]));}static now(){return at;}}
 const run=new Function('Date','fs','path','em','KLINE_CACHE','S','klineSet','_klineWriteErr','writePrivateSettings','console',
  loop+'\nreturn settleKlineDayCache;')(Clock,fs,path,{
   ...em,appendDayRow(code,k){visited.push(code);return em.appendDayRow(code,k);},
   guardDayRow(code,k){visited.push(code);return em.guardDayRow(code,k);}
  },root,state,(code,k)=>state.klines.set(code,k),code=>errors.push(code),
  (file,bytes,opts)=>writePrivateSettings(file,bytes,{...opts,io}),{log(){},error(){}});
 return {run,state,visited,errors};
}

async function replay(historyFile,marketFile){
 const em=require('../em');
 const raw=fs.readFileSync(historyFile),market=fs.readFileSync(marketFile);
 const input=JSON.parse(raw),k=input.history||input;
 const code=k.code,reference=JSON.parse(market).snapshot.stocks.find(q=>q.code===code);
 const actual=k.rows.pop();
 assert.equal(actual.date,reference.tradeDate);
 assert.equal(k.rows.at(-1).close,reference.preClose);
 const at=Math.max(k.receivedAt,reference.receivedAt);
 const guard={appendDayRow:(id,x)=>em.appendDayRow(id,x,new Date(at),new Map([[code,reference]])),
  guardDayRow:(id,x)=>em.guardDayRow(id,x,new Date(at))};
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-daily-recovery-'));
 try{
  const file=path.join(root,code+'.json'),original=JSON.stringify(k);
  fs.writeFileSync(file,original);
  let interrupt=true;
  const io=Object.create(fs);
  io.renameSync=(from,to)=>{
   if(interrupt){interrupt=false;throw Error('injected interruption before replacement');}
   return fs.renameSync(from,to);
  };
  const job=harness(root,at,guard,io),failed=await job.run();
  assert.ok(!failed.ok&&!failed.locked&&failed.appended===0&&failed.failures===1);
  assert.equal(fs.readFileSync(file,'utf8'),original);
  assert.equal(job.state.klines.size,0);
  const recovered=await job.run(),bytes=fs.readFileSync(file),saved=JSON.parse(bytes);
  assert.ok(recovered.ok&&recovered.appended===1&&recovered.locked);
  assert.deepEqual(saved,job.state.klines.get(code));
  assert.deepEqual(saved.rows.slice(0,-1),k.rows);
  const bar=saved.rows.at(-1);
  for(const key of ['date','open','high','low','close','volume'])assert.equal(bar[key],actual[key],key);
  const receipt=saved.dayRowAppended.reference;
  for(const key of ['code','tradeDate','quoteSource','receivedAt','quoteAt','volume','volumeUnit','amount','amountUnit'])
   assert.equal(receipt[key],reference[key]);
  assert.equal(bar.knownAt,reference.receivedAt);
  const {klineObservation}=require('../src/core/quote-observation-view');
  const {rebuiltTail,learningEligible}=klineObservation(saved,saved.rows,{expectedCode:code,now:at});
  assert.equal(rebuiltTail,true);assert.equal(learningEligible,false);
  const restart=harness(root,at,guard),repeat=await restart.run();
  assert.ok(repeat.ok&&repeat.appended===0&&repeat.fixed===0&&repeat.dropped===0);
  assert.deepEqual(fs.readFileSync(file),bytes);
  assert.deepEqual(fs.readdirSync(root),[code+'.json']);
  for(const run of [failed,recovered,repeat])delete run.ms; // controlled clock
  if(process.argv[5])fs.writeFileSync(process.argv[5],bytes,{flag:'wx',mode:0o600});
  return {knownAt:bar.knownAt,rebuiltTail,learningEligible,scope:'isolated historical repair with withheld final bar and injected rename failure',
   code,day:actual.date,historyHash:sha(raw),marketHash:sha(market),savedHash:sha(bytes),preserved:k.rows.length,
   source:k.src,reportedShares:actual.reportedVolumeShares,reportedAmount:actual.amount,reference:receipt,
   failed,recovered,repeat,canTrade:false,live:false};
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
module.exports={harness};
if(require.main===module){
 process.env.TZ='Asia/Shanghai';
 const [history,market,out]=process.argv.slice(2);
 replay(history,market).then(result=>fs.writeFileSync(out,JSON.stringify(result,null,2),{flag:'wx',mode:0o600}))
  .catch(error=>{console.error(error);process.exitCode=1;});
}
