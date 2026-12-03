'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {chromium}=require('playwright');
(async()=>{
 const out=process.env.V6_UI_QA_DIR||path.resolve(__dirname,'../../docs/validation/fayo-visual-research');
 const input=process.env.V6_PUBLIC_BARS_DIR;
 if(!input)throw Error('Set V6_PUBLIC_BARS_DIR to the directory containing the three raw Tencent receipts listed in README.md.');
 const fileFor=key=>path.join(input,key+'.json');
 const originHashes={};
 const raw=JSON.parse(fs.readFileSync(fileFor('sh600000'))).data.sh600000.day;
 const bars=raw.map(([date,o,c,h,l,v])=>({date,open:+o,close:+c,high:+h,low:+l,volume:Math.round(+v*100)}));
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const src=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8').replace(anchor,anchor+'\nS.stocks=[{code:"600000",name:"浦发银行",sector:"银行"}];klineSet("600000",{rows:'+JSON.stringify(bars)+',source:"tencent"});');
 const f=await createFixture({count:0,serverSource:src}),br=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
 const crypto=require('node:crypto');
 const researchBars=[];
 for(const [key,role] of [['sh600000','stock'],['sz399986','sector'],['sh000985','index']]){
  const file=fileFor(key);
  originHashes[key]=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const wire=JSON.parse(fs.readFileSync(file)).data[key],knownAt=Math.ceil(fs.statSync(file).mtimeMs);
  for(const [date,o,c,h,l,v] of wire.day){
   researchBars.push({date,open:+o,close:+c,high:+h,low:+l,volume:Math.round(+v*100),priceBasis:'unadjusted',volumeUnit:'shares',knownAt,source:'V6/tencent',period:'日K',role,code:key.slice(2),
    ...(role==='sector'||role==='stock'&&date==='2026-12-02'?{sector:'中证银行'}:{})});
  }
 }
 const state={schemaVersion:1,scope:'live',revision:1,bars:researchBars};for(const k of ['market','marketHistory','checks','plans','trades','explanations','candidates','versions','notes','corrections','checkins'])state[k]=[];
 const dir=path.join(f.tmp,'data','shortline-research');fs.mkdirSync(dir,{recursive:true,mode:0o700});
 fs.writeFileSync(path.join(dir,'research.json'),JSON.stringify({digest:crypto.createHash('sha256').update(JSON.stringify(state)).digest('hex'),state}),{mode:0o600});
 const results=[];
 try{const origin='http://127.0.0.1:'+f.port;
 for(const width of [1440,390]){
  const ctx=await br.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  await ctx.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.token);
  const page=await ctx.newPage();page.setDefaultTimeout(18000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const t=performance.now();await page.goto(origin+(width===390?'/m':'/'));await page.getByRole('region',{name:'盘中新机会',exact:true}).waitFor();
  const homeMs=performance.now()-t;
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('standalone.production'))),false);
  await page.keyboard.press('Control+k');await page.getByLabel('搜索股票与工作空间').fill('600000');
  await page.getByRole('button',{name:'浦发银行 / 600000'}).click();
  const drawer=page.getByRole('dialog',{name:'股票研究面板'});await drawer.getByText('实际日线 '+bars.length+' 条',{exact:false}).waitFor();
  const start=performance.now();await drawer.getByRole('button',{name:'图层与归因'}).click();
  await drawer.locator('canvas').first().waitFor();await drawer.getByText(/条归档事件/).waitFor();
  const chartMs=performance.now()-start;await drawer.getByLabel(/[1-9][0-9]* 根原始日K，0 个归档标记/).waitFor();
  await drawer.getByRole('button',{name:'读取同口径对比'}).click();
  await drawer.getByText(/按期末已知板块归属回看/).waitFor();
  const plot=drawer.getByText(/按期末已知板块归属回看/).locator('..');
  await plot.locator('canvas').first().waitFor();await plot.scrollIntoViewIfNeeded();await plot.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await plot.screenshot({path:path.join(out,'public-comparison-'+width+'.png')});
  const basis=drawer.getByText('日 K 价格口径 · 不复权 · 与三线使用相同交易日和原收盘价',{exact:true});
  await basis.waitFor();
  const candle=drawer.locator('.fy-archive-price-plot').first();await candle.scrollIntoViewIfNeeded();
  await candle.screenshot({path:path.join(out,'public-kline-'+width+'.png')});
  results.push({width,homeMs,chartMs,errors,resource:await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('standalone.production')).map(r=>({bytes:r.encodedBodySize,ms:r.duration})))});
  assert.deepEqual(errors,[]);await ctx.close();
 }
 fs.writeFileSync(path.join(out,'public-kline.json'),JSON.stringify({source:'Tencent sh600000 unadjusted day bars; isolated native cache. No production opportunity journal supplied.',first:bars[0].date,last:bars.at(-1).date,count:bars.length,originHashes,results},null,2)+'\n');
 }finally{await br.close();await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
