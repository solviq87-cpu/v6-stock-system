'use strict';
// Original DTL09/14/17/22/32/38/52: post-receipt descriptions on supplied
// unadjusted bars. Reuses original predicates, never calls a strategy scanner,
// account writer, provider, notifier, model trainer or optimizer.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {readBoundedJsonEvidence,readBoundedEvidenceBytes}=require('../../../src/core/bounded-evidence-json');
const {sourceObservation}=require('../../../src/core/native-strategy-experiment');
const {verifyHistoryReceipt}=require('../../../src/core/history-receipt-projection');
const {privateRoot}=require('../../../src/core/research-workspace-store');
const {createTechnicalPatternWindow}=require('../../../src/core/native-technical-pattern-evidence');
const {projectResearchPatternCandidates}=require('../../../src/core/research-pattern-candidates');
const {ohlcVolatilityResearch}=require('../../../src/core/ohlc-volatility-research');
const {evaluateOne,DEFAULTS}=require('../../../myrules');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const H=[1,3,5,10,20];
const ids=['research/n-reversal','research/web-box-break-close','research/old-duck-head','fourteen/ma-glue-break','fourteen/volume-left-peak'];
function validateSourceCommit(sourceCommit){
 const root=path.resolve(__dirname,'../../../..'),driver=path.relative(root,__filename).split(path.sep).join('/');
 if(!/^[a-f0-9]{40}$/.test(sourceCommit||''))throw Error('源码commit必须是真实完整Git对象');
 try{
  const resolved=execFileSync('git',['rev-parse','--verify',sourceCommit+'^{commit}'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
  const original=execFileSync('git',['show',sourceCommit+':'+driver],{cwd:root,maxBuffer:1024*1024,stdio:['ignore','pipe','ignore']});
  if(resolved!==sourceCommit||sha(original)!==sha(readBoundedEvidenceBytes(__filename,{maxBytes:1024*1024}).raw))throw Error('mismatch');
 }catch{throw Error('源码commit不存在或驱动字节不匹配，禁止登记伪造身份');}
 const current=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
 if(current!==sourceCommit)throw Error('源码commit不是当前检出版本，禁止用旧版本标注当前研究');
 // Reuse the original bounded public source corpus. Compare captured bytes to
 // actual Git objects, independently of index/assume-unchanged hints. No walk
 // through private configuration, external collector or historical replay.
 const observed=sourceObservation();
 try{
  const refs=observed.modules.map(m=>{
   if(typeof m.path!=='string'||/[\x00-\x1f\x7f]/.test(m.path))throw Error('invalid source path');
   return sourceCommit+':V6_BO/'+m.path;
  });
  const objects=execFileSync('git',['cat-file','--batch'],{cwd:root,input:refs.join('\n')+'\n',maxBuffer:18*1024*1024,stdio:['pipe','pipe','ignore']});
  let offset=0;
  for(const module of observed.modules){
   const end=objects.indexOf(10,offset);if(end<offset)throw Error('missing object');
   const header=/^[a-f0-9]{40} blob (\d+)$/.exec(objects.subarray(offset,end).toString('ascii'));
   if(!header)throw Error('invalid object');
   const size=Number(header[1]);offset=end+1;
   if(!Number.isSafeInteger(size)||size<1||size>1024*1024||offset+size>=objects.length||
      sha(objects.subarray(offset,offset+size))!==module.sha256||objects[offset+size]!==10)throw Error('source mismatch');
   offset+=size+1;
  }
  if(offset!==objects.length||sourceObservation().fingerprint!==observed.fingerprint)throw Error('changed source');
 }catch{throw Error('源码commit与当前研究依赖字节不一致，禁止继续研究');}
 return sourceCommit;
}
function distribution(xs){
 const v=[...xs].sort((a,b)=>a-b),n=v.length;
 return {n,up:v.filter(x=>x>0).length,down:v.filter(x=>x<0).length,flat:v.filter(x=>x===0).length,
  meanPct:n?v.reduce((a,b)=>a+b,0)/n:null,medianPct:n?(n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2):null,
  minPct:n?v[0]:null,maxPct:n?v.at(-1):null};
}
function main([input,output,sourceCommit,marketEvidenceFile,...extra]){
 if(!input||!output||!/^[a-f0-9]{40}$/.test(sourceCommit||''))throw Error('用法: node daily-archive-study.cjs 私有采集回执.json 新私有输出目录 固定源码commit [私有收盘市场原件.json]');
 if(extra.length)throw Error('日研究可选原件参数过多');
 validateSourceCommit(sourceCommit);
 const marketResearch=marketEvidenceFile?require('../../../src/core/factor-daily-research-cycle').readCloseMarketResearchEvidence(marketEvidenceFile,{asOf:Date.now()}):null;
 const receipt=readBoundedJsonEvidence(input,{maxBytes:30*1024*1024}),d=receipt.data;
 if(d.status!=='observed-unverified'||d.researchOnly!==true||d.canTrade!==false||d.canNotify!==false||d.priceBasis!=='unadjusted'||
  !['tencent','eastmoney','sina'].includes(d.provider)||!/^\d{6}$/.test(d.stock?.symbol)||!Number.isSafeInteger(d.retrievedAt)||d.retrievedAt>Date.now())throw Error('需要原隔离采集回执，禁止伪造来源或时点');
 const raw=Buffer.from(d.rawEvidence?.data||'','base64');
 if(!raw.length||sha(raw)!==d.rawHash||d.rawEvidence.sha256!==d.rawHash||d.rawEvidence.byteLength!==raw.length)throw Error('原回包hash/长度不一致');
 if(!Array.isArray(d.stock.bars)||d.stock.bars.length<32||d.stock.bars.length>500)throw Error('仅接受32至500根已提供日线');
 const bars=d.stock.bars.map((b,i)=>({...b,priceBasis:'unadjusted',...(i?{pct:(b.close/d.stock.bars[i-1].close-1)*100}:{})}));
 if(bars.some((b,i)=>b.knownAt!==d.retrievedAt||!Number.isSafeInteger(b.volume)||b.volume<=0||
  ![b.open,b.high,b.low,b.close].every(x=>Number.isFinite(x)&&x>0)||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)||
  !/^\d{4}-\d\d-\d\d$/.test(b.date)||new Date(b.date).toISOString().slice(0,10)!==b.date||i>0&&b.date<=bars[i-1].date||Date.parse(b.date+'T15:10:00+08:00')>d.retrievedAt))throw Error('原始日线、排序或首次可知时间不合法');
 // A raw-response checksum alone does not bind normalized prices, identity,
 // units or receipt metadata. Reuse DAT's original local adapter replay before
 // creating a plan or crossing any business/predicate boundary.
 return verifyHistoryReceipt(receipt.raw,{maxBytes:30*1024*1024}).then(()=>{
 const root=privateRoot(output);if(fs.existsSync(root))throw Error('拒绝覆盖旧研究');fs.mkdirSync(root,{mode:0o700});
 const save=(n,v)=>fs.writeFileSync(path.join(root,n),typeof v==='string'?v:JSON.stringify(v,null,2)+'\n',{flag:'wx',mode:0o600});
 const plan={schemaVersion:1,mode:'dtl-post-receipt-daily-description',sourceCommit,driverSha256:sha(fs.readFileSync(__filename)),
  inputReceiptSha256:sha(receipt.raw),providerRawSha256:d.rawHash,firstKnownAt:d.retrievedAt,provider:d.provider,symbol:d.stock.symbol,
  bars:bars.length,horizons:H,patterns:ids,knownAtPolicy:'original retrieval time retained for every bar; no historical-decision claim',
  horizonPolicy:'H subsequent PROVIDED daily observations, not independently certified trading sessions; no weekday approximation or fabricated target date',
  universeCertified:false,corporateActionsCertified:false,pointInTimeCertified:false,rankingAuthorized:false,canTrade:false,canNotify:false,training:false};
 save('plan.json',plan);
 const rows=bars.map((b,i)=>{
  const prefix=bars.slice(0,i+1),gate=createTechnicalPatternWindow({stock:{code:d.stock.symbol,name:''},rows:prefix});
  const three=projectResearchPatternCandidates(gate.window).candidates;
  const inputWindow=gate.window(61)||gate.window(60)||[];
  const native=evaluateOne({stock:{code:d.stock.symbol,name:'',price:inputWindow.at(-1)?.close},rows:inputWindow},{...DEFAULTS},{includePatternEvidence:true}).patternEvidence;
  const states=ids.map(id=>{
   const item=three.find(x=>x.id===id)||native.patterns.find(x=>x.id===id);
   if(!item||!['pass','fail','unknown'].includes(item.status))throw Error('原形态回执身份不一致');
   return {id,status:item.status};
  });
  return {date:b.date,sourceFirstKnownAt:b.knownAt,states,labels:H.map(h=>({horizon:h,targetDate:bars[i+h]?.date??null,
   state:i+h<bars.length?'available-provided-observation':'beyond-provided-window',priceChangePct:i+h<bars.length?(bars[i+h].close/b.close-1)*100:null}))};
 });
 const summaries=ids.map(id=>({id,counts:Object.fromEntries(['pass','fail','unknown'].map(s=>[s,rows.filter(r=>r.states.find(x=>x.id===id).status===s).length])),
  horizons:H.map(h=>({horizon:h,groups:Object.fromEntries(['pass','fail','unknown'].map(s=>[s,distribution(rows.filter(r=>r.states.find(x=>x.id===id).status===s).map(r=>r.labels.find(l=>l.horizon===h)).filter(l=>l.state==='available-provided-observation').map(l=>l.priceChangePct))]))}))}));
 const recent=bars.map((b,i)=>({date:b.date,close:b.close,dayChangePct:i?(b.close/bars[i-1].close-1)*100:null})).filter(b=>b.date>='2026-12-01');
 const daily=bars.slice(1).map((b,i)=>({date:b.date,value:(b.close/bars[i].close-1)*100}));
 const volatility=ohlcVolatilityResearch(bars,{asOf:d.retrievedAt,priceBasis:'unadjusted',source:d.provider,symbol:d.stock.symbol});
 const aggregate={securities:1,bars:bars.length,firstDate:bars[0].date,lastDate:bars.at(-1).date,
  december:{observedBars:recent.length,up:recent.filter(x=>x.dayChangePct>0).length,down:recent.filter(x=>x.dayChangePct<0).length,flat:recent.filter(x=>x.dayChangePct===0).length,
   fromPriorProvidedClosePct:recent.length?(recent.at(-1).close/bars[bars.findIndex(x=>x.date===recent[0].date)-1]?.close-1)*100:null},
  observedDailyChange:distribution(daily.map(x=>x.value)),worstDay:daily.reduce((a,b)=>a.value<b.value?a:b),bestDay:daily.reduce((a,b)=>a.value>b.value?a:b),
  pathRisk:volatility.pathRisk??null,volatilityStatus:volatility.status,sequenceStatus:volatility.sequenceResearch?.status??null,
  availableLabels:rows.reduce((n,r)=>n+r.labels.filter(l=>l.state==='available-provided-observation').length,0),beyondProvidedLabels:rows.reduce((n,r)=>n+r.labels.filter(l=>l.state==='beyond-provided-window').length,0)};
 const result={schemaVersion:1,plan,aggregate,summaries,rows,volatility,independentMarketSamples:1,formalEffectSamples:0,classification:'unadjusted-price-description-not-returns-or-causal-replay',canTrade:false,canNotify:false};
 if(marketResearch)result.marketResearch=marketResearch;
 save('result.json',result);
 const f=v=>v===null||v===undefined?'未知':Number(v).toFixed(6);
 let md=`# 原DTL日线延长样本与近期观察\n\n只研究证券${d.stock.symbol}的已提供价格，不代表A股整体行情。全部日线保留本次实际首次收到时间，形态统计属于事后数学描述，不是历史当时决策或可成交收益。\n\n`;
 md+=`样本：${aggregate.firstDate}至${aggregate.lastDate}，${bars.length}根未复权日K。12月已提供${recent.length}根，上涨${aggregate.december.up}、下跌${aggregate.december.down}、平盘${aggregate.december.flat}；相对首根12月之前已提供收盘价变化${f(aggregate.december.fromPriorProvidedClosePct)}%。\n\n`;
 md+=`全窗最大收盘路径回撤${f(aggregate.pathRisk?.maxDrawdownPct)}%；最差已提供日${aggregate.worstDay.date}变化${f(aggregate.worstDay.value)}%，最好${aggregate.bestDay.date}变化${f(aggregate.bestDay.value)}%。未核历史公司行为、涨跌停/ST/流动性，不据此称账户回撤、千股风险或极端行情策略生存能力通过。\n\n`;
 md+='|原定义|满足|不满足|未知|后5根满足组数量|满足组平均价格变化%|不满足组平均价格变化%|\n|---|---:|---:|---:|---:|---:|---:|\n';
 for(const s of summaries){const g=s.horizons.find(x=>x.horizon===5).groups;md+=`|${s.id}|${s.counts.pass}|${s.counts.fail}|${s.counts.unknown}|${g.pass.n}|${f(g.pass.meanPct)}|${f(g.fail.meanPct)}|\n`;}
 md+=`\n五期限共${aggregate.availableLabels}个可观察价格标签，${aggregate.beyondProvidedLabels}个超出已提供窗口；超窗不补零、不推测目标日。期限为后续第H根已提供日线，未独立认证全段交易日历，不能冒正式T+H复盘成熟。单股重复/重叠窗口不具有独立样本数量，不作显著性、策略排名或因子增量价值结论。未训练、优化或修改正式策略。\n\n缺数项：逐日证券名册、资金/板块/PIT快照、历史证券状态、公司行为与完整全市场广度；须合法补齐后沿原持续研究/成熟检测入口重评。四体系原生回放与组合结果另存，不把未知信号转成买入。\n`;
 if(marketResearch)md+=`\n可选私有市场原件SHA-256：${marketResearch.inputSha256}；应读${marketResearch.coverage.denominator}日，完整${marketResearch.coverage.completeDays}日。真实来源用途和QS口径仍待独立核实；不以单股日线填补市场原件，市场状态${marketResearch.regimes.status}，恢复${marketResearch.recovery.status}。\n`;
 save('README.md',md);console.log(JSON.stringify({output:path.basename(root),aggregate,counts:summaries.map(s=>({id:s.id,...s.counts})),canTrade:false,canNotify:false}));return result;
 });
}
if(require.main===module){
 const fail=e=>{console.error(e.message);process.exitCode=1;};
 try{Promise.resolve(main(process.argv.slice(2))).catch(fail);}catch(e){fail(e);}
}
module.exports={main,distribution,validateSourceCommit};
