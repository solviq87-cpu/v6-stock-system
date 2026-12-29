// Isolated /m and /, no network except loopback. The two quotes and bars
// are deliberate synthetic inputs, never evidence of a live provider.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {fixture,start,page,wait,check}=require('./app.local.cjs');
check();
const day='2026-12-29';
function packet(code,base){
 const rows=Array.from({length:47},(_,i)=>{
  const end=571+i,t=String(Math.floor(end/60)).padStart(2,'0')+':'+String(end%60).padStart(2,'0');
  const v=base+(i%5)/100;
  return {code:'SH.'+code,time_key:day+' '+t+':00',open:v,high:v+.05,low:v-.05,close:v+.01,volume:100,turnover:100*v};
 });
 return {source:'futu-opend',code:'SH.'+code,tradeDate:day,period:'1m',adjust:'NONE',
  receivedAt:Date.parse(day+'T10:17:00+08:00'),rows};
}
async function run(engine,width){
 const b=await start(engine);
 let x;
 try{
  x=await fixture({extraGuard:"process.env.V6_APPROVED_MINUTES_DIR=process.cwd();"});
  for(const [code,base] of [['600000',10.4],['600001',10.41]])
   fs.writeFileSync(path.join(x.tmp,day+'-'+code+'.json'),JSON.stringify(packet(code,base)),{mode:0o600});
  const a=await page(x,b,width,engine==='webkit'?'dark':'light'),{p}=a;
  p.setDefaultTimeout(9000);
  const seen=[];
  p.on('response',async r=>{if(r.url().includes('/api/kline?')&&r.url().includes('period=minute')){
   try{const z=await r.json();seen.push([z.code,z.day,z.status,z.minuteBars?.length]);}catch{}
  }});
  await x.publish();await a.open();
  const activate=async sel=>a.mobile?sel.tap():sel.click();
  const q=s=>p.locator(s);
  const periods=[];
  for(const code of ['600000','600001','600000']){
   await activate(q('#searchBtn'));await q('#searchInput').fill(code);
   await activate(q('#searchResults [data-stock]').filter({hasText:code}).first());
   await p.waitForFunction(c=>document.querySelector('#stockCode')?.textContent===c,code);
   for(const [period,count] of [['5m',9],['15m',3],['30m',1],['60m',0],['5m',9]]){
    await activate(q('#kTabs [data-k="'+period+'"]').first());
    try{
     await p.waitForFunction(n=>document.querySelectorAll('#kline [data-candle]').length===n&&
      (n?document.querySelector('#chartReadout').textContent.includes('已闭合至'):document.querySelector('#chartReadout').textContent.includes('缺少完整60分钟')),count,{timeout:4500});
    }catch(e){console.error(code,period,seen,await q('#chartReadout').innerText(),a.errors);throw e;}
    assert.equal(await q('#stockCode').innerText(),code);
    if(count){
     const readout=await q('#chartReadout').innerText();
     assert.match(readout,/成交量未知.*已闭合至/);
     assert.ok(readout.includes(code==='600000'?'收 10.45':'收 10.46'),readout);
    }
    periods.push([code,period,count]);
   }
   if(code==='600000'&&periods.length===5&&process.env.FAYO_TEST_SCREEN){
    await p.screenshot({path:path.join(process.env.FAYO_TEST_SCREEN,engine+'-'+width+'-fixture.png')});
   }
  }
  // Bound the switch race to actual DOM events after a symbol change.
  await p.evaluate(()=>{for(const k of ['15m','5m','30m','5m']){
    document.querySelector('#kTabs [data-k="'+k+'"]').click();
  }});
  await p.waitForFunction(()=>document.querySelectorAll('#kline [data-candle]').length===9);
  await wait(100);
  assert.match(await q('#chartReadout').innerText(),/收 10.45.*5分钟/);
  assert.equal(seen.length,3);assert.ok(seen.every(v=>v[2]==='completed-intervals'&&v[3]===47));
  assert.deepEqual(a.errors,[]);
  console.log(JSON.stringify({scope:'isolated-fixture',engine,width,entry:new URL(p.url()).pathname,finalRapidSelection:'600000/5m/10.45',seen,periods,errors:a.errors}));
 }finally{await b.close();if(x)await x.close();}
}
(async()=>{for(const arg of process.argv.slice(2)){const [e,w]=arg.split('/');await run(e,Number(w));}})().catch(e=>{console.error(e);process.exitCode=1;});
