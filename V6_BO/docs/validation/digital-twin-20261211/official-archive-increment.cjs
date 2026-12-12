'use strict';
// Original 04/09: one explicitly reviewed, offline use of already held evidence.
// No collector, scheduler, strategy, quote consumer or persistent research store.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {gunzipSync}=require('node:zlib');
const {execFileSync}=require('node:child_process');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const fail=code=>{const e=new Error(code);e.code=code;throw e;};
const FLAGS={researchOnly:true,historicalDecisionCertified:false,canTrade:false,canNotify:false,canTrain:false};
const BASE='docs/validation/fayo-data-capability-20261211/real-intake-20261212';
const SYMBOLS=['920092','920196','920298','920309'];
const CUTOFFS=['2000-12-31','2005-12-31','2010-12-31','2015-12-31','2020-12-31','2025-12-31'];
const SOURCE_PATHS=[
 'V6_BO/docs/validation/digital-twin-20261211/official-archive-increment.cjs',
 'V6_BO/docs/validation/digital-twin-20261211/OFFICIAL_ARCHIVE_INCREMENT_20261212.md',
 'V6_BO/tests/helpers/deny-network-connect.py'
];
const MAX=2*1024*1024;
function regular(p,max=MAX){
 if(!path.isAbsolute(p))fail('ABSOLUTE_PATH_REQUIRED');
 let cursor=path.parse(p).root;
 for(const part of p.slice(cursor.length).split(path.sep).filter(Boolean)){
  cursor=path.join(cursor,part);if(fs.lstatSync(cursor).isSymbolicLink())fail('SYMLINK_REJECTED');
 }
 const st=fs.lstatSync(p);if(!st.isFile()||st.size>max||st.size===0)fail('INPUT_BOUND');
 return fs.readFileSync(p);
}
function day(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}
function cents(s){
 // Original BSE JSON retains decimal strings; never recover decimals from Number.
 if(typeof s!=='string'||!/^\d{1,16}(?:\.\d{1,2})?$/.test(s))return null;
 const [a,b='']=s.split('.');return BigInt(a)*100n+BigInt(b.padEnd(2,'0'));
}
function ratio(n,d){
 if(d===0n)return null;const scale=1000000000000n,q=(n*scale+d/2n)/d;
 return (q/scale).toString()+'.'+(q%scale).toString().padStart(12,'0');
}
function concentration(rows,field,unitKnown=true){
 if(!unitKnown)return {status:'unknown',reason:'original-unit-unknown',hhi:null,maxSeatShare:null};
 if(!Array.isArray(rows)||rows.length!==5||rows.some((r,i)=>!r||r.pm!==i+1))return {status:'unknown',reason:'direction-or-rank-incomplete',hhi:null,maxSeatShare:null};
 const amounts=rows.map(r=>cents(r[field]));
 if(amounts.some(v=>v===null))return {status:'unknown',reason:'original-decimal-amount-missing-or-unsupported',hhi:null,maxSeatShare:null};
 const total=amounts.reduce((a,b)=>a+b,0n);
 if(total===0n)return {status:'unknown',reason:'zero-directional-denominator',hhi:null,maxSeatShare:null};
 const sumSquares=amounts.reduce((a,b)=>a+b*b,0n),max=amounts.reduce((a,b)=>a>b?a:b);
 return {status:'descriptive',unit:'CNY',denominator:'sum-of-this-disclosure-direction-top-five-amounts',
  totalAmountCents:total.toString(),hhi:ratio(sumSquares,total*total),maxSeatShare:ratio(max,total),
  maxAmountRanks:amounts.flatMap((n,i)=>n===max?[i+1]:[]),
  exact:{hhiNumerator:sumSquares.toString(),hhiDenominator:(total*total).toString(),maxNumerator:max.toString(),maxDenominator:total.toString()}};
}
function lifecycle(bundle){
 const selected=bundle.rows.filter(r=>r.exchange==='SZSE'&&r.shareClass==='A'&&r.sourceRef==='szse-delisted-xlsx');
 const instances=new Map();
 for(const r of selected){
  if(typeof r.identity!=='string'||!r.identity.startsWith('SZSE:')||!/^\d{6}$/.test(r.symbol))fail('LIFECYCLE_IDENTITY');
  const old=instances.get(r.identity);
  if(old&&JSON.stringify(old)!==JSON.stringify(r))fail('LIFECYCLE_INSTANCE_CONFLICT');
  instances.set(r.identity,r);
 }
 // Admission check against the already published denominator, not a new count study.
 if(instances.size!==bundle.counts.szseDelistedA||bundle.counts.szseDelistedA!==190)fail('INHERITED_COHORT_MISMATCH');
 return CUTOFFS.map(cutoff=>{
  const counts={retrospectivelyExisting:0,notYetListed:0,alreadyTerminated:0,dateBoundaryUnknown:0};
  for(const r of instances.values()){
   const a=r.declaredListingDate,b=r.declaredDelistingDate;
   if(!day(a)||!day(b)||b<a||r.identity!=='SZSE:'+r.symbol+':'+a||r.listingDateMeaning!=='exchange-listed-date')counts.dateBoundaryUnknown++;
   else if(a>cutoff)counts.notYetListed++;
   else if(b<=cutoff)counts.alreadyTerminated++;
   else counts.retrospectivelyExisting++;
  }
  return {cutoff,interpretation:'calendar-date year-end; termination date is outside the reconstructed listed interval',counts};
 });
}
function prepare(plan,repo){
 if(plan.schemaVersion!==1||plan.kind!=='dtl-official-archive-increment-plan'||plan.execution!=='awaiting-static-review')fail('PLAN_CONTRACT');
 if(JSON.stringify(plan.cutoffs)!==JSON.stringify(CUTOFFS)||JSON.stringify(plan.bseSymbols)!==JSON.stringify(SYMBOLS))fail('FROZEN_SCOPE');
 if(!/^[a-f0-9]{40}$/.test(plan.sourceCommit)||!Array.isArray(plan.bindings)||plan.bindings.length>32)fail('PLAN_SOURCE');
 const git=(args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',timeout:3000,maxBuffer:1024*1024}).trim();
 if(git(['rev-parse','HEAD'])!==plan.sourceCommit||git(['status','--porcelain','--untracked-files=no'])!=='')fail('SOURCE_COMMIT_OR_DIRTY');
 if(sha(regular(__filename))!==plan.toolSha256)fail('TOOL_BYTES_CHANGED');
 if(!Array.isArray(plan.sourceBindings)||plan.sourceBindings.length!==SOURCE_PATHS.length)fail('SOURCE_BINDING_SET');
 const seenSources=new Set();
 for(const b of plan.sourceBindings){
  if(!b||!SOURCE_PATHS.includes(b.path)||seenSources.has(b.path)||!Number.isSafeInteger(b.bytes)||b.bytes<=0||b.bytes>MAX||
    typeof b.sha256!=='string'||!/^[a-f0-9]{64}$/.test(b.sha256))fail('SOURCE_BINDING_CONTRACT');
  const raw=regular(path.join(repo,b.path));if(raw.length!==b.bytes||sha(raw)!==b.sha256)fail('SOURCE_BYTES_CHANGED');
  seenSources.add(b.path);
 }
 const allowed=new Map();
 for(const b of plan.bindings){
  if(typeof b.path!=='string'||!b.path.startsWith(BASE+'/')||b.path.includes('..')||allowed.has(b.path)||!/^[a-f0-9]{64}$/.test(b.sha256))fail('BINDING_CONTRACT');
  const raw=regular(path.join(repo,b.path));if(raw.length!==b.bytes||sha(raw)!==b.sha256)fail('INPUT_BYTES_CHANGED');
  allowed.set(b.path,raw);
 }
 const get=(name)=>{const b=allowed.get(BASE+'/'+name);if(!b)fail('MISSING_FROZEN_BINDING');return b;};
 const json=name=>JSON.parse(get(name));
 const inventory=json('source-inventory.json'),bundle=json('securities.json'),manifest=json('disclosures.json'),inherited=json('consumer.json'),audit=json('independent-seat-audit.json');
 if(bundle.kind!=='official-security-observations'||bundle.researchOnly!==true||bundle.canTrade!==false||bundle.canNotify!==false||
  sha(get('securities.json'))!==inherited.datasetHash||bundle.knownAt!==1797066245836||manifest.knownAt!==1797066436974||
  manifest.day!=='2026-12-11')fail('ORIGINAL_CONTRACT_CHANGED');
 if(!Array.isArray(inventory)||!Number.isSafeInteger(plan.preparedAt)||plan.preparedAt<manifest.knownAt||
  audit.comparisons!==84||audit.differences!==0||audit.documents!==4||audit.rawSeatRows!==40)fail('PLAN_CLOCK_OR_INHERITED_AUDIT');
 const original=(label)=>{
  const meta=json('sources/'+label+'.meta.json'),compressed=get('sources/'+label+'.raw.gz');
  const raw=gunzipSync(compressed,{maxOutputLength:MAX});
  if(meta.status!==200||meta.complete!==true||meta.bytes!==raw.length||meta.sha256!==sha(raw)||
    !Number.isFinite(Date.parse(meta.observedAt))||Date.parse(meta.observedAt)>manifest.knownAt||
    !inventory.some(x=>x.url===meta.url&&x.sha256===meta.sha256&&x.bytes===meta.bytes))fail('ORIGINAL_SOURCE_CONTRACT');
  return {meta,raw};
 };
 // Unit source and legal text are inherited, never upgraded to commercial rights.
 const units=original('bse-seat-detail-page');
 if(units.meta.sha256!==manifest.unitsPageSha256)fail('BSE_ORIGINAL_UNIT_HASH');
 const unitKnown=manifest.units==='seat-CNY-turnover-10000-CNY'&&units.raw.toString('utf8').includes('买入金额（元）')&&units.raw.toString('utf8').includes('卖出金额（元）');
 const documents=[];
 if(!Array.isArray(manifest.documents)||manifest.documents.length!==SYMBOLS.length)fail('BSE_DOCUMENT_SCOPE');
 for(const d of manifest.documents){
  if(!['bse-seat-detail','bse-seat-222281','bse-seat-222301','bse-seat-222271'].includes(d.label)||documents.some(x=>x.symbol===d.symbol))fail('BSE_DOCUMENT_ID');
  const {meta,raw}=original(d.label);
  if(d.sha256!==meta.sha256||meta.url!=='https://www.bse.cn/callAuctionController/info.do'||meta.method!=='POST'||meta.requestBody!=='id='+d.id+'&flag=true&gkxxlx=B')fail('BSE_ORIGINAL_IDENTITY');
  const match=/^\s*null\(([\s\S]*)\);?\s*$/.exec(new TextDecoder('utf8',{fatal:true}).decode(raw));
  if(!match)fail('BSE_JSON_WRAPPER');const body=JSON.parse(match[1]);
  if(body.length!==1||body[0].result!==true||body[0].data.length!==1)fail('BSE_JSON_CONTRACT');
  const r=body[0].data[0];
  if(r.id!==d.id||r.zqdm!==d.symbol||r.jyrq!==manifest.day||d.day!==manifest.day)fail('BSE_ROW_SCOPE');
  documents.push({symbol:d.symbol,rawHash:d.sha256,receivedAt:meta.observedAt,record:r});
 }
 if(JSON.stringify(documents.map(x=>x.symbol).sort())!==JSON.stringify(SYMBOLS))fail('BSE_SYMBOL_SCOPE');
 return {bundle,manifest,inherited,documents,audit,unitKnown,consumerReceiptSha256:sha(get('consumer.json'))};
}
function calculate(input){
 return {schemaVersion:1,kind:'dtl-held-official-increment-factual-research',...FLAGS,
  inherited:{datasetHash:input.inherited.datasetHash,consumerReceiptSha256:input.consumerReceiptSha256,counts:input.inherited.counts,rawSeatRecords:input.inherited.disclosures.rawSeatRecords,
   documents:input.inherited.disclosures.refs.length,independentComparisons:input.audit.comparisons,independentDifferences:input.audit.differences},
  knowledgeTimes:{lifecycleLocalAvailableAt:input.bundle.knownAt,disclosureLocalAvailableAt:input.manifest.knownAt,sourceFirstKnownAt:null,
   sourcePublicationAt:null,meaning:'current post-receipt retrospective research; never historical decision-time membership'},
  bse:input.documents.map(d=>({symbol:d.symbol,day:input.manifest.day,rawHash:d.rawHash,receivedAt:d.receivedAt,
   extraction:{buy:'data[0].inList[*].jgmrje',sell:'data[0].outList[*].jgmcje',identity:'disclosure id + direction + pm; no name merge'},
   buyTopFive:concentration(d.record.inList,'jgmrje',input.unitKnown),sellTopFive:concentration(d.record.outList,'jgmcje',input.unitKnown)})),
  szse:{scope:'only the already archived 190 terminated A-share listing instances; conditioned on this later termination archive',
   inheritedDenominator:input.inherited.counts.szseDelistedA,cutoffs:lifecycle(input.bundle),historicalNames:null,riskHistory:null,suspensionHistory:null},
  limits:['前五内部金额份额，不是全股成交份额、资金净流或机构主体集中度。','条目、买卖方向和同名机构不合并；不输出席位名称或逐行金额。',
   '生命周期为今取得档案的后验重建，非过去当时已知名册；不代表全市场或完整退市历史。','无行情收益、牛熊、热点、选中/漏选判断；ST、停牌、历史名称均未知。']};
}
function privateDirectory(p){
 if(!path.isAbsolute(p)||p.split(path.sep).some(x=>x.toLowerCase()==='public'))fail('PRIVATE_OUTPUT_REQUIRED');
 regular(path.join(p,'plan.json')); // Caller prepares the private owner archive first.
 const st=fs.lstatSync(p);if(!st.isDirectory()||(st.mode&0o777)!==0o700)fail('PRIVATE_DIRECTORY_MODE');
 if((fs.lstatSync(path.join(p,'plan.json')).mode&0o777)!==0o600)fail('PRIVATE_PLAN_MODE');
}
function writeOnce(p,value){
 const text=typeof value==='string'?value:JSON.stringify(value,null,2)+'\n';
 const fd=fs.openSync(p,'wx',0o600);try{fs.writeFileSync(fd,text);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 const dir=fs.openSync(path.dirname(p),'r');try{fs.fsyncSync(dir);}finally{fs.closeSync(dir);}
}
function explain(r){
 const lines=['# 原04/09存量官方档案：限定事实研究','',`准确源码：${r.sourceCommit}；计划SHA256：${r.planSha256}。`,
  '','继承原4份披露、40席位、190个终止A股实例及84比较0差异；未重做原计数/独验。',
  '','## 北交所2026-12-11：每方向前五内部份额','',
  '|证券|方向|HHI|最大原排名金额占比|状态|','|---|---|---|---|---|'];
 for(const d of r.bse)for(const [key,label] of [['buyTopFive','买榜买入额'],['sellTopFive','卖榜卖出额']]){
  const m=d[key];lines.push(`|${d.symbol}|${label}|${m.hhi??'未知'}|${m.maxSeatShare??'未知'}|${m.reason??'有限描述'}|`);
 }
 lines.push('','这些比例的分母仅为该披露、该方向前五金额之和；同名机构不合并，不是机构主体集中度、全股资金份额或净流。',
  '','## 深交所190个后来终止A股实例：后验年末切片','',
  '|截点|后验重建存在|未上市|已终止|日期边界未知|','|---|---|---|---|---|');
 for(const x of r.szse.cutoffs){const c=x.counts;lines.push(`|${x.cutoff}|${c.retrospectivelyExisting}|${c.notYetListed}|${c.alreadyTerminated}|${c.dateBoundaryUnknown}|`);}
 lines.push('','仅按原实例声明的上市日≤截点<终止日重建，不是当时已知名册或全市场分母；按后来的终止档案选样，有条件选择边界。',
  '',`本地生命周期可用时点：${r.knowledgeTimes.lifecycleLocalAvailableAt}；披露可用时点：${r.knowledgeTimes.disclosureLocalAvailableAt}。`,
  '来源首次公开/首知、历史名称/ST/停牌未知。当前登记时钟不回填历史。无OHLCV收益、牛熊/热点、FAYO选中/漏选判断。',
  '','historicalDecisionCertified/canTrade/canNotify/canTrain均为false。此结果不预签04整项或09.a/h。','');
 return lines.join('\n');
}
function main(args){
 if(args.length!==3||args[0]!=='--execute-reviewed-plan'||!path.isAbsolute(args[1])||!path.isAbsolute(args[2]))fail('EXPLICIT_REVIEWED_PLAN_AND_AUTHORIZATION_REQUIRED');
 const planFile=args[1],out=path.dirname(planFile);if(path.basename(planFile)!=='plan.json')fail('PLAN_FILENAME');
 privateDirectory(out);const raw=regular(planFile),plan=JSON.parse(raw),auth=JSON.parse(regular(args[2]));
 if(auth.kind!=='dtl-official-increment-one-run-authorization'||auth.planSha256!==sha(raw)||auth.sourceCommit!==plan.sourceCommit||auth.allow!==true)fail('STATIC_REVIEW_AUTHORIZATION');
 if(path.dirname(args[2])!==out||path.basename(args[2])!=='authorization.json'||(fs.lstatSync(args[2]).mode&0o777)!==0o600)fail('PRIVATE_AUTHORIZATION_REQUIRED');
 const repo=path.resolve(__dirname,'../../../..');
 const input=prepare(plan,repo);
 writeOnce(path.join(out,'execution-claim.json'),{planSha256:sha(raw),sourceCommit:plan.sourceCommit,recordedAt:Date.now(),authorizationSha256:sha(regular(args[2]))});
 try{
  const result=calculate(input);result.sourceCommit=plan.sourceCommit;result.planSha256=sha(raw);result.recordedAt=Date.now();
  // Revalidate every frozen input before committing the result; never publish changed evidence.
  prepare(plan,repo);writeOnce(path.join(out,'result.json'),result);writeOnce(path.join(out,'result.zh.md'),explain(result));
  writeOnce(path.join(out,'completion.json'),{status:'completed-limited-factual-research',recordedAt:Date.now(),...FLAGS});
  console.log('限定事实研究已保存至原私有归档；不授予历史决策或交易资格。');
 }catch(e){writeOnce(path.join(out,'failure.json'),{status:'failed-no-automatic-retry',code:e.code||'LOCAL_FAILURE',recordedAt:Date.now(),...FLAGS});throw e;}
}
if(require.main===module){try{main(process.argv.slice(2));}catch(e){console.error(e.code||'LOCAL_FAILURE');process.exitCode=1;}}
module.exports={concentration,lifecycle,prepare,calculate};
