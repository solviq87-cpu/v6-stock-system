const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'authority-test-')),clockFile=path.join(root,'clock'),accounts=path.join(root,'accounts');
 const day='2026-11-16',now=Date.parse(day+'T10:00:00+08:00');fs.writeFileSync(clockFile,String(now));
 process.env.V6_ORDER_ACCOUNTS_DIR=accounts;
 const file=path.join(accounts,'replay.json');let f;
 const post=async(action,extra={},view=false)=>f.request('/api/research/order-account','POST',{accountId:'replay',action,...extra},view?f.viewerToken:f.token);
 const result=[];
 async function run(label,action,extra={},view=false){
  const old=fs.existsSync(file)?fs.readFileSync(file):null;
  const r=await post(action,extra,view);const s=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):null;
  result.push({label,status:r.status,ok:r.body.ok,revision:s?.revision,cash:s?.account?.cash,count:s?.corporateEvents?.length,unchanged:old?.equals(fs.readFileSync(file)),paper:r.body.paperOnly,broker:r.body.brokerConnected});
  if(r.status===200)assert.ok(r.body.paperOnly&&!r.body.brokerConnected);
  return s;
 }
 try{
  f=await createFixture({count:1,clockFile});await run('start','initialize',{initialCash:100000});
  await run('buy','submit',{order:{orderId:'buy',symbol:'600000',side:'buy',quantity:100,limitPrice:10,tradeDate:day}});
  const s=await run('fill','fill',{orderId:'buy',eventId:'paper',quote:{symbol:'600000',source:'simulated',tradeDate:day,timestamp:now,volumeUnit:'shares',volume:10000,price:10,upperLimit:11,lowerLimit:9,suspended:false,tradable:true}});
  assert.equal(s.account.cash,98995);
  const e={source:'imported',provider:'isolated-example',eventId:'one',actionId:'cash1',sourceRecordId:'statement1',symbol:'600000',effectiveDate:day,kind:'cash-dividend',expectedQuantity:100,expectedCostBasis:1005,cashDelta:10,basisDelta:0,shareDelta:0,publishedAt:'2026-11-15T09:00:00+08:00'};
  const first=await run('cash','settle',{settlement:e,expectedRevision:s.revision});assert.equal(first.account.cash,99005);
  await f.close();f=await createFixture({count:1,clockFile});
  for(const [n,extra,v,rev] of [['same',{},false],['same-id-conflict',{cashDelta:20},false],['view',{eventId:'two'},true],['stale',{eventId:'two'},false,s.revision],['renamed',{eventId:'two'},false]]){
   await run(n,'settle',{settlement:{...e,...extra},expectedRevision:rev??first.revision},v);
  }
  const book=await run('reopen','read');console.log(JSON.stringify({result,finalCash:book.account.cash,protected:book.account.cash===99005&&result.at(-2).unchanged},null,1));
 }finally{if(f)await f.close();fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1});
