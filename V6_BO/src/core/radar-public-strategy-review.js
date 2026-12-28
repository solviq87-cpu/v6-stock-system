'use strict';
const {isPublicDiscovery}=require('./intraday-discoveries');
// Public journal review only; not a new strategy evaluator, trade gate or ranker.
const {originalRuleFamily}=require('./radar-rule-execution');
const {historicalReceiptOK}=require('./historical-market-receipt');
// Compare only a single priced, same-version group. A family is a
// classification, never evidence of independent predictive performance.
function familyReview(rules,blocked){
 if(blocked||rules.length<2||rules.some(r=>!positive(r.price)||r.state==='conflict'||
    r.version!==rules[0].version||r.source!==rules[0].source||r.price!==rules[0].price||
    r.quoteAt!==rules[0].quoteAt||r.state!==rules[0].state))return null;
 const families=rules.map(r=>originalRuleFamily(r.id));
 if(families.some(f=>!f))return null;
 return {ruleCount:rules.length,distinctFamilies:new Set(families).size,
  scope:rules[0].state,rankingModified:false};
}
const instant=v=>Number.isSafeInteger(v)&&v>0&&v<=8e15;
const dayOf=v=>instant(v)?new Date(v+28800000).toISOString().slice(0,10):null;
const dayValid=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(Date.parse(v+'T00:00:00Z')).toISOString().slice(0,10)===v;
const str=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=160;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
function projectPublicStrategyReview(row,{day,now,archiveAvailable=true,quoteConflict=false}={}){
 if(!isPublicDiscovery(row))return null;
 const atDay=v=>instant(v)&&instant(now)&&v<=now&&dayOf(v)===day;
 const known=archiveAvailable===true&&dayValid(day)&&instant(now)&&typeof row.code==='string'&&/^\d{6}$/.test(row.code);
 const base={schemaVersion:1,scope:'original-public-journal-strategy-review',day:dayValid(day)?day:null,
  available:false,priority:'unknown',reason:'原公开档案或时点不可用',archivedRuleCount:null,
  currentAlignedRuleCount:null,archivedOnlyRuleCount:null,missingEvidenceCount:null,quoteGroups:[],rules:[],conflicts:[],
  independentEvidenceCount:null,combinedScore:null,probability:null,rankingModified:false,canTrade:false,confluence:null};
 if(!known)return base;
 // The caller supplies the pre-merge public projection, never the private
 // watch or combined card. Only exact original IDs enter the read-side count.
 const parts=Array.isArray(row.sourceConclusions)?row.sourceConclusions.filter(x=>x?.scope==='public'):[];
 if(parts.length!==1||!hash(parts[0]?.rootSignalId)||!hash(parts[0]?.stateEvidenceId)||
    !Number.isSafeInteger(parts[0]?.revision)||parts[0].revision<1)return base;
 const p=parts[0],raw=p.strategyEvidence;
 if(!Array.isArray(raw)||raw.length>24)return base;
 // A fresh quote may predate the revision carrying a renewed rule hit.
 // firstSeenAt survives such revisions and cannot substitute for observedAt.
 if(Object.hasOwn(p,'observedAt')&&!atDay(p.observedAt))return base;
 if(Object.hasOwn(row,'observedAt')&&(!atDay(row.observedAt)||
    Object.hasOwn(p,'observedAt')&&p.observedAt!==row.observedAt))return {...base,familyReview:null};
 if(Object.hasOwn(p,'firstDiscoveredAt')&&(!atDay(p.firstDiscoveredAt)||p.firstDiscoveredAt>(p.observedAt??now))||
    Object.hasOwn(p,'firstQuoteAt')&&(!atDay(p.firstQuoteAt)||p.firstQuoteAt>(p.firstDiscoveredAt??p.observedAt??now)))return {...base,familyReview:null};
 const conflicts=new Set(),groups=new Map(),byId=new Map(),rules=[],quoteGroups=new Map();
 let missing=0;
 const revisionAt=p.observedAt??row.observedAt??now;
 if(!historicalReceiptOK(p,revisionAt))conflicts.add('original-rule-receipt-conflict');
 if(raw.length&&(!str(p.strategyVersion)||Object.hasOwn(row,'strategyVersion')&&row.strategyVersion!==p.strategyVersion))
  conflicts.add('record-rule-version-mismatch');
 if(quoteConflict===true||p.kind==='conflict'||row.kind==='conflict')conflicts.add('original-quote-conflict');
 if(row.currentValid===true&&(row.kind!=='observed'||p.kind!=='observed'))conflicts.add('inconsistent-current-state');
 for(const hit of raw){
  if(!str(hit?.id)||!str(hit?.version)||!str(hit?.source)||!atDay(hit?.quoteAt)||!atDay(hit?.firstSeenAt)){missing++;continue;}
  if(p.observedAt!=null&&(hit.quoteAt>p.observedAt||hit.firstSeenAt>p.observedAt)){
   missing++;conflicts.add('rule-after-revision');continue;
  }
  if(!historicalReceiptOK(hit,revisionAt)){
   missing++;conflicts.add('original-rule-receipt-conflict');continue;
  }
  if(Object.hasOwn(hit,'price')&&!positive(hit.price)){
   missing++;conflicts.add('invalid-rule-price');continue;
  }
  if(['code','symbol'].some(k=>Object.hasOwn(hit,k)&&hit[k]!==row.code)){
   missing++;conflicts.add('original-rule-security-conflict');continue;
  }
  const key=JSON.stringify([hit.id,hit.version]),identity=JSON.stringify([hit.source,hit.quoteAt]);
  if(!byId.has(hit.id))byId.set(hit.id,new Set());
  byId.get(hit.id).add(hit.version);
  if(!groups.has(key))groups.set(key,{id:hit.id,version:hit.version,identities:new Map(),prices:new Set(),priceUnknown:false});
  const g=groups.get(key);
  if(!g.identities.has(identity))g.identities.set(identity,{source:hit.source,quoteAt:hit.quoteAt});
  if(positive(hit.price))g.prices.add(hit.price);else g.priceUnknown=true;
  if(str(p.strategyVersion)&&p.strategyVersion!==hit.version)conflicts.add('record-rule-version-mismatch');
 }
 for(const versions of byId.values())if(versions.size>1)conflicts.add('multiple-versions-for-rule');
 for(const g of groups.values()){
  if(g.identities.size!==1)conflicts.add('ambiguous-rule-quote-identity');
  if(g.prices.size>1)conflicts.add('ambiguous-rule-price');
  const sample=g.identities.size===1?[...g.identities.values()][0]:null;
  if(sample&&sample.source===row.currentQuoteSource&&sample.quoteAt===row.currentQuoteAt&&positive(row.currentPrice)&&
   g.prices.size===1&&![...g.prices].includes(row.currentPrice))conflicts.add('original-rule-price-conflict');
 }
 const currentClock=dayOf(now)===day&&atDay(row.currentQuoteAt)&&now-row.currentQuoteAt<=15000&&str(row.currentQuoteSource)&&
  typeof row.currentPrice==='number'&&Number.isFinite(row.currentPrice)&&row.currentPrice>0;
 const confirmed=!missing&&conflicts.size===0&&row.kind==='observed'&&p.kind==='observed'&&row.currentValid===true&&currentClock;
 for(const [key,g]of groups){
  const ambiguous=g.identities.size!==1||g.prices.size>1||byId.get(g.id).size!==1||(str(p.strategyVersion)&&p.strategyVersion!==g.version);
  const sample=g.identities.size===1?[...g.identities.values()][0]:null;
  const aligned=!!(!ambiguous&&confirmed&&sample&&sample.quoteAt===row.currentQuoteAt&&sample.source===row.currentQuoteSource);
  const state=ambiguous?'conflict':aligned?'current-source-time-aligned':'archive-only';
  rules.push({id:g.id,version:g.version,state,quoteAt:ambiguous?null:sample.quoteAt,source:ambiguous?null:sample.source,
   price:!ambiguous&&!g.priceUnknown&&g.prices.size===1?[...g.prices][0]:null});
  if(ambiguous)continue;
  const qkey=JSON.stringify([sample.source,sample.quoteAt]);
  if(!quoteGroups.has(qkey))quoteGroups.set(qkey,{source:sample.source,quoteAt:sample.quoteAt,ruleKeys:new Set()});
  quoteGroups.get(qkey).ruleKeys.add(key);
 }
 rules.sort((a,b)=>a.id.localeCompare(b.id)||a.version.localeCompare(b.version));
 const alignedCount=rules.filter(r=>r.state==='current-source-time-aligned').length;
 const invalid=row.kind==='invalid'||p.kind==='invalid';
 const exact=rules.filter(r=>r.state==='current-source-time-aligned'&&positive(r.price)&&r.price===row.currentPrice);
 const incomplete=rules.filter(r=>r.state==='current-source-time-aligned'&&!positive(r.price)).length;
 const confluence={scope:'original-public-same-quote-price-v1',status:invalid||conflicts.size||missing?'blocked':exact.length>=2?'multiple-same-quote':incomplete?'price-evidence-incomplete':exact.length===1?'single-rule':'no-current-confirmation',
  ruleCount:exact.length,missingPriceCount:incomplete,source:exact.length?row.currentQuoteSource:null,quoteAt:exact.length?row.currentQuoteAt:null,price:exact.length?row.currentPrice:null,independentEvidenceCount:null,canTrade:false};
 const priority=invalid?'risk-review':conflicts.size||missing?'evidence-review':
  alignedCount?'confirmed-observation':row.kind==='waiting'?'waiting-observation':rules.length?'archive-review':'unknown';
 const reason={ 'risk-review':'原公共记录已失效，优先核对原风险；不产生交易指令',
  'evidence-review':'规则版本、报价身份或原证据缺失待核对',
  'confirmed-observation':'原公共确认与归档规则的来源及报价时点一致；不证明独立事实',
  'waiting-observation':'原条件尚待确认','archive-review':'仅有归档证据，不是当前规则命中','unknown':'未提供可核对规则证据'}[priority];
 return {...base,available:true,priority,reason,archivedRuleCount:rules.length,currentAlignedRuleCount:alignedCount,
  archivedOnlyRuleCount:rules.filter(r=>r.state==='archive-only').length,missingEvidenceCount:missing,
  quoteGroups:[...quoteGroups.values()].map(q=>({source:q.source,quoteAt:q.quoteAt,ruleCount:q.ruleKeys.size})).sort((a,b)=>a.quoteAt-b.quoteAt||a.source.localeCompare(b.source)),
  rules,conflicts:[...conflicts].sort(),confluence,familyReview:familyReview(rules,invalid||conflicts.size||missing)};
}
module.exports={projectPublicStrategyReview};
