'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
const asset=path.resolve(__dirname,'../public/assets/research-risk-center.js');
const repoRoot=path.resolve(__dirname,'../..');
const source=fs.readFileSync(asset,'utf8');
const headSource=cp.execFileSync('git',['show','44658d547cadafc224cf8e5391431cd2cad60486:V6_BO/public/assets/research-risk-center.js'],{cwd:repoRoot,encoding:'utf8',maxBuffer:4*1024*1024});
const {buildIntelligenceResearch}=require('../src/core/intelligence-research');
const {createResearchGovernanceCache,strategyDecayFromProjection,MAX_AGE_MS}=require('../src/core/research-governance-cache');
const {readResearchRiskCenter}=require('../src/core/research-risk-center');
const now=Date.parse('2026-11-25T16:00:00+08:00');
const NEW_BLOCK='研究治理只读回执与深研渐进风险观察';
const LIMITS='研究复核线索未认证策略衰减，不构成概率或交易建议，不改变原风险门或正式权重。';
// Same vm + Element harness as tests/research-risk-center-ui.test.js:1-30.
class Element{
 constructor(tag='div'){this.tagName=tag;this.children=[];this.listeners={};this.value='';this.disabled=false;this.ownText='';}
 set textContent(v){this.ownText=String(v);this.children=[];}get textContent(){return this.ownText+this.children.map(x=>x.textContent).join('');}
 set innerHTML(_){throw Error('unsafe innerHTML');}
 appendChild(n){this.children.push(n);return n;}replaceChildren(...n){this.children=n;this.ownText='';}
 addEventListener(type,fn){(this.listeners[type]||=[]).push(fn);}fire(type){return Promise.all((this.listeners[type]||[]).map(fn=>fn()));}
}
function setup(src=source){
 const nodes=new Map(['riskCenterRead','riskCenterStatus','riskCenterContent','token'].map(id=>[id,new Element()]));nodes.get('token').value='private-test-token';
 const events={},calls=[],document={hidden:false,getElementById:id=>nodes.get(id),createElement:tag=>new Element(tag),addEventListener:(type,fn)=>{events[type]=fn;}};
 const root={document,URL,Date,addEventListener:(type,fn)=>{events[type]=fn;},fetch:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))};
 vm.runInNewContext(src,root);return {nodes,calls,document,events,click:()=>nodes.get('riskCenterRead').fire('click')};
}
const response=r=>({ok:true,json:async()=>({ok:true,result:r})});
async function read(src,r){const x=setup(src),pending=x.click();assert.equal(x.calls.length,1);assert.equal(x.calls[0].url,'/api/research/risk-center');
 x.calls[0].resolve(response(r));await pending;return x;}
function descend(n){return [n,...n.children.flatMap(descend)];}
function flat(n){return descend(n);}
function titles(x){return flat(x.nodes.get('riskCenterContent')).filter(n=>n.tagName==='h3').map(n=>n.ownText);}
function newBlock(x){return flat(x.nodes.get('riskCenterContent')).find(n=>n.tagName==='article'&&n.children.some(c=>c.tagName==='h3'&&c.ownText===NEW_BLOCK));}
function outsideNew(x){const b=newBlock(x),skip=new Set(b?flat(b):[]);
 return flat(x.nodes.get('riskCenterContent')).filter(n=>!skip.has(n)).map(n=>n.tagName+'|'+n.ownText);}
const news=()=>({mode:'news-evidence-readonly',canTrade:false,canNotify:false,rows:[
 {current:true,supportStatus:'source-declared-unverified',eligibleForResearchSupport:true,eventHash:'a'.repeat(64),
  evidence:{kind:'revised',title:'归档标题',source:'source',securities:['600000'],publishedAt:null,receivedAt:now-1,revisedAt:null,url:'https://example.com/original'}}],
 summary:{totalRevisions:1,currentEvents:1,retractedEvents:0,eligibleForResearchSupport:1,unknownEvents:0}});
// Real projection from the existing governance cache, then a real decay receipt
// from strategyDecayFromProjection; no hand-invented result shapes.
function cache(){
 const c=createResearchGovernanceCache();
 assert.equal(c.remember(buildIntelligenceResearch({day:'2026-11-25',now,archive:null}),{now}),true);
 return c;
}
function projection(codes=[]){
 const c=cache(),base=c.read({now});
 const decay=strategyDecayFromProjection({...base,status:'review-observed-unverified',
  reasons:[...base.reasons,...codes.map(code=>({code}))]},{now});
 return {...base,status:decay.status,reasons:decay.observations};
}
function realResult({governance=baseProjection(),at=now,deep=true}={}){
 return readResearchRiskCenter({now:at,governance,
  state:{stocksAt:at,stocks:[{code:'600000',price:10,quoteSource:'vendor',quoteAt:at-1000}]},
  readNews:news,
  ...(deep?{deepResearch:{generatedAt:at,riskObservations:[{level:2,message:'研究观察',uncertainty:'研究观察不构成已处置或收益结论'}]}}:{})});
}
function baseProjection(){return cache().read({now});}
function mutated(r,fn){const copy=structuredClone(r);fn(copy);return copy;}

test('真实治理投影由 strategyDecayFromProjection 产出复核线索回执',()=>{
 const p=projection(['FACTOR_IC_DETERIORATION']),d=strategyDecayFromProjection(p,{now});
 assert.equal(d.status,'review-observed-unverified');assert.equal(d.estimate,null);assert.equal(d.verifiedDecay,false);
 assert.ok(d.observations.some(x=>x.code==='FACTOR_IC_DETERIORATION'));
 assert.equal(realResult({governance:p}).strategyDecay.status,'review-observed-unverified');
});

test('复核线索下原有市场/持仓/新闻/研究代理/观察依据各段仍全部渲染，新段逐条展示治理只读回执',async()=>{
 const r=realResult({governance:projection(['FACTOR_IC_DETERIORATION','FACTOR_DISTRIBUTION_SHIFT'])});
 assert.ok(r.supports.some(x=>x.code==='RESEARCH_REVIEW_OBSERVED'));
 const x=await read(source,r),content=x.nodes.get('riskCenterContent');
 assert.deepEqual(titles(x),['市场与来源质量','手工持仓浮亏与集中度','新闻修订与撤稿','研究状态',NEW_BLOCK,'观察依据与缺失项']);
 assert.match(content.textContent,/逐票近期报价|市场证据不可用/);assert.match(content.textContent,/手工申报持仓|持仓资料未配置/);
 assert.match(content.textContent,/归档版本/);assert.match(content.textContent,/研究代理：/);
 assert.match(content.textContent,/策略衰减：未知。/);assert.match(content.textContent,/已有观察|尚无足够观察事项/);
 const b=newBlock(x),text=b.textContent;
 assert.match(text,/状态：已观察研究复核线索，策略衰减未认证（review-observed-unverified）。/);
 assert.match(text,/FACTOR_IC_DETERIORATION · 独立窗口因子关联下降，需要核对样本和环境/);
 assert.match(text,/FACTOR_DISTRIBUTION_SHIFT · 同定义因子分布发生变化，需要复核适用环境/);
 assert.match(text,/证据时点 .*中国时间/);assert.match(text,new RegExp('来源摘要 '+r.strategyDecay.sourceFingerprint));
 assert.match(text,/原原因文本：/);assert.match(text,new RegExp(LIMITS.replace(/。$/,'')));
 assert.match(text,/衰减估计：未知；已认证策略衰减：否。/);
 assert.match(status_safe(x),/研究观察 · /);
 // Four levels/conditions and per-observation status/uncertainty/lifecycle are descriptive only.
 for(const level of r.deepResearch.levels)assert.ok(text.includes('级别 '+level.level+' · 条件 '+level.condition+'。'));
 assert.match(text,/观察状态 observed · 级别 积累 · 不确定性 研究观察不构成已处置或收益结论。/);
 assert.match(text,/生命周期六态（展示、排队、送达、执行意图、委托提交、成交确认）：未知。/);
 assert.match(text,/researchOnly：是（仅研究）；canTrade：否；canNotify：否。仅作描述，不生成可操作入口。/);
 assert.equal(flat(content).filter(n=>n.tagName==='a').length,1);
});
function status_safe(x){return x.nodes.get('riskCenterStatus').textContent;}

test('stale-research 明示需重新读取且 unknown 保持原有策略衰减未知文案',async()=>{
 const staleAt=now+MAX_AGE_MS+1,c=cache(),stale=c.read({now:staleAt});
 assert.equal(stale.status,'stale-research');
 const r=realResult({governance:stale,at:staleAt});assert.equal(r.strategyDecay.status,'stale-research');
 const x=await read(source,r),text=newBlock(x).textContent;
 assert.match(text,/已读研究证据超过24小时，需重新读取研究中心；历史线索不代表当前风险/);
 assert.match(text,/（历史线索，不代表当前风险）/);assert.match(text,/需重新读取研究中心/);
 assert.doesNotMatch(text,/证据仍然有效|证据有效|当前风险已确认/);
 assert.match(text,new RegExp(LIMITS.replace(/。$/,'')));
 const unknown=realResult({governance:baseProjection()});assert.equal(unknown.strategyDecay.status,'unknown');
 const ux=await read(source,unknown);assert.match(ux.nodes.get('riskCenterContent').textContent,/策略衰减：未知。/);
 assert.match(newBlock(ux).textContent,/状态：未知（unknown）。/);
 const hx=await read(headSource,unknown);
 assert.equal(hx.nodes.get('riskCenterContent').textContent.includes('策略衰减：未知。'+unknown.strategyDecay.reason),true);
});

test('伪造线索码/估计/认证/未来时点/非指纹/生命周期动作一律整块未知且不补零',async()=>{
 const base=realResult({governance:projection(['FACTOR_IC_DETERIORATION'])});
 const cases={
  '伪造线索码':r=>{r.strategyDecay.observations=[{code:'FORGED_CLUE',meaning:'伪造含义'}];},
  '线索含义不符':r=>{r.strategyDecay.observations[0].meaning='伪造含义';},
  '估计非null':r=>{r.strategyDecay.estimate=0.42;},
  '已认证衰减':r=>{r.strategyDecay.verifiedDecay=true;},
  '证据时点未来':r=>{r.strategyDecay.evidenceAsOf=r.generatedAt+1000;},
  '来源摘要非64hex':r=>{r.strategyDecay.sourceFingerprint='NOT_A_FINGERPRINT';},
  '伪造深研送达':r=>{r.deepResearch.observations[0].lifecycle.delivered=r.generatedAt;},
  '伪造深研成交':r=>{r.deepResearch.observations[0].lifecycle.fillConfirmed=r.generatedAt;},
  '伪造深研通知权':r=>{r.deepResearch.observations[0].canNotify=true;}
 };
 for(const [name,patch] of Object.entries(cases)){
  const x=await read(source,mutated(base,patch)),b=newBlock(x),text=b.textContent;
  assert.match(text,/研究治理只读回执：未知。/,name);assert.match(text,/未知原因：/,name);
  assert.match(text,new RegExp(LIMITS.replace(/。$/,'')),name);
  assert.doesNotMatch(text,/独立窗口因子关联下降|状态：|证据时点 |来源摘要 /,name);
  assert.doesNotMatch(text,/级别 |观察状态 |生命周期六态|researchOnly：/,name);
  assert.doesNotMatch(text,new RegExp(base.strategyDecay.sourceFingerprint),name);
  assert.equal(b.children.filter(n=>n.tagName==='section').length,0,name);
  assert.match(x.nodes.get('riskCenterContent').textContent,/观察依据与缺失项/);
 }
});

test('原 shape 门其余条件仍逐项 fail-closed',async()=>{
 const base=realResult({governance:projection(['FACTOR_IC_DETERIORATION'])});
 const cases={
  mode:r=>{r.mode='other';},canTrade:r=>{r.canTrade=true;},canNotify:r=>{r.canNotify=true;},
  supports:r=>{r.supports=null;},contra:r=>{r.contra='x';},missing:r=>{r.missing={};},
  market:r=>{r.market=null;},manualHoldings:r=>{r.manualHoldings=undefined;},news:r=>{r.news=null;},
  researchAgent:r=>{r.researchAgent=0;},'非法衰减状态':r=>{r.strategyDecay.status='forged-status';}
 };
 for(const [name,patch] of Object.entries(cases)){
  const x=await read(source,mutated(base,patch));
  assert.equal(x.nodes.get('riskCenterContent').textContent,'',name);
  assert.equal(x.nodes.get('riskCenterStatus').textContent,'读取失败：权限不足或证据不可用；风险未知。',name);
 }
});

test('HEAD 原版基线：复核线索下 content 为 0 且读取失败；除新增段外整树文本与修复版一致',async()=>{
 assert.match(headSource,/result\.strategyDecay\?\.status!=='unknown'\)throw Error\('shape'\)/);
 const review=realResult({governance:projection(['FACTOR_IC_DETERIORATION'])});
 const red=await read(headSource,review);
 assert.equal(red.nodes.get('riskCenterContent').textContent.length,0);
 assert.equal(red.nodes.get('riskCenterStatus').textContent,'读取失败：权限不足或证据不可用；风险未知。');
 const unknown=realResult({governance:baseProjection()});
 const head=await read(headSource,unknown),fixed=await read(source,unknown);
 assert.ok(newBlock(fixed));assert.equal(newBlock(head),undefined);
 assert.deepEqual(outsideNew(fixed),flat(head.nodes.get('riskCenterContent')).map(n=>n.tagName+'|'+n.ownText));
});
