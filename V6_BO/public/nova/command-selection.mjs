import {h, button, money, note, dateTime} from './ui.js';
import {eligiblePick, systemPickDay} from './system-picks.mjs';
import {selectionContextRows} from './phoenix-business-readouts.mjs';

const finite = value => typeof value === 'number' && Number.isFinite(value);
const list = value => Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : [];
const digits = value => String(value).replace(/[０-９]/g, ch => String(ch.charCodeAt(0) - 65296));
const metricNames = {flow: '主力净流入', score: '精选评分', resonance: '共振分'};
function dayOf(value) {
  if (typeof value !== 'string') return null;
  const day = value.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  const at = Date.parse(day + 'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === day ? day : null;
}
export function selectionCommandDay(state) {
  return dayOf(state?.closeSession?.day) || dayOf(state?.marketClock?.day) ||
    dayOf(state?.dashboard?.snapshotDay) || dayOf(state?.snapshotDay);
}
const unsupported = error => ({ok: false, status: 'unsupported', error});

// A deliberately bounded grammar makes every accepted condition reviewable.
// Unrecognized clauses must not silently disappear from the user's request.
function parseRankingCommand(input) {
  if (typeof input !== 'string' || !input.trim()) return unsupported('请输入选股条件。');
  let text = digits(input).trim().replace(/[\s，,。！!？?]+$/g, '').replace(/\s+/g, '');
  if (text.length > 100) return unsupported('指令过长，请使用一个排序指标和一个题材。');
  text = text.replace(/^(?:请帮我|帮我|请)?(?:筛选|找出|找|查看)?/, '');
  if (/且|并且|或者|或是|不含|排除|大于|小于|涨停|涨幅|市值|利润|收益|明天|明日|保证|买入|卖出|[<>≤≥&|;；]/.test(text))
    return unsupported('当前支持按主力净流入、精选评分或共振分取前 N 只，可加一个题材或行业。');
  let days = 1;
  const period = text.match(/^(?:近|最近)(\d{1,2})(?:个)?(?:交易)?日/);
  if (period) { days = Number(period[1]); text = text.slice(period[0].length); }
  else text = text.replace(/^(?:今日|今天|当日)/, '');
  if (!Number.isInteger(days) || days < 1 || days > 10) return unsupported('资金窗口支持近 1–10 个交易日。');
  const metrics = [...text.matchAll(/主力净流入|精选评分|评分|共振次数|共振分|共振/g)];
  if (metrics.length !== 1) return unsupported('请指定一个排序指标：主力净流入、精选评分或共振分。');
  const found = metrics[0], metric = found[0] === '主力净流入' ? 'flow' : /共振/.test(found[0]) ? 'resonance' : 'score';
  if (metric !== 'flow' && days !== 1) return unsupported('多日窗口只支持主力净流入；评分与共振使用所示交易日的记录。');
  let before = text.slice(0, found.index), after = text.slice(found.index + found[0].length);
  before = before.replace(/(?:按|按照)$/, '');
  after = after.replace(/^(?:排名|最高|最多)/, '');
  const ranking = after.match(/^前(\d{1,2})(?:名|只)?/);
  let limit = 5;
  if (ranking) { limit = Number(ranking[1]); after = after.slice(ranking[0].length); }
  else if (/前|排名|最高|最多/.test(after)) return unsupported('排名数量须为前 1–20 只。');
  if (limit < 1 || limit > 20) return unsupported('排名数量须为前 1–20 只。');
  const themeOf = value => value.replace(/^的/, '').replace(/(?:股票|个股|股)$/, '').replace(/(?:题材|行业|板块)$/, '');
  const a = themeOf(before), b = themeOf(after);
  if (a && b) return unsupported('一次只能限定一个题材或行业。');
  const theme = a || b;
  if (theme && (!/^[\p{Script=Han}A-Za-z0-9]{1,24}$/u.test(theme) || /前\d|净流|评分|共振|近\d|日$/.test(theme)))
    return unsupported('题材格式未识别，请试“近5日主力净流入前5的芯片股”。');
  return {ok: true, metric, days, limit, theme: ['全部', '全市场', '所有', 'A', 'A股'].includes(theme) ? '' : theme,
    explicitAllMarket: theme === '全市场', raw: input.trim()};
}

const cachedFields={streak:['连板数','板'],seal:['封单额','元'],ma20:['距前20日均线','%'],high20:['距前20日高点','%'],roePct:['报告期净资产收益率','%'],debtAssetsPct:['资产负债率','%'],revenueGrowthPct:['单季营收同比','%']};
const financialMetrics=new Set(['roePct','debtAssetsPct','revenueGrowthPct']);
const filterLabels={...Object.fromEntries(Object.entries(cachedFields).map(([k,v])=>[k,v[0]])),score:'精选评分',resonance:'共振分',pct:'涨幅',turnover:'换手率',price:'股价',amount:'成交额',mktcap:'总市值',flow:'主力净额',lots:'成交量',relative:'个股超额',sectorMean:'板块涨幅',marketMean:'市场样本涨幅',notST:'排除ST',notHalted:'排除停牌'};
const archiveMetrics=new Set(['relative','sectorMean','marketMean']);
const filterMetric={...Object.fromEntries(Object.entries(cachedFields).map(([k,v])=>[v[0],k])),主力净额:'flow',成交量:'lots',个股超额:'relative',板块涨幅:'sectorMean',市场样本涨幅:'marketMean',精选评分:'score',评分:'score',共振次数:'resonance',共振分:'resonance',共振:'resonance',涨跌幅:'pct',涨幅:'pct',换手率:'turnover',股价:'price',价格:'price',成交额:'amount',总市值:'mktcap',市值:'mktcap'};
const comparator={'不低于':'>=','至少':'>=','大于等于':'>=','≥':'>=','>=':'>=','不高于':'<=','至多':'<=','小于等于':'<=','≤':'<=','<=':'<=','大于':'>','超过':'>','>':'>','小于':'<','低于':'<','<':'<','等于':'=','=':'='};
function parseFilter(text){
 if(/^(?:排除|不含|剔除)ST$|^非ST$/i.test(text))return {metric:'notST',op:'exclude',label:'排除ST'};
 if(/^(?:排除|不含|剔除)停牌(?:股)?$/.test(text))return {metric:'notHalted',op:'exclude',label:'排除停牌'};
 const m=/^(连板数|封单额|距前20日均线|距前20日高点|报告期净资产收益率|资产负债率|单季营收同比|主力净额|成交量|个股超额|板块涨幅|市场样本涨幅|精选评分|评分|共振次数|共振分|共振|涨跌幅|涨幅|换手率|股价|价格|成交额|总市值|市值)(不低于|大于等于|小于等于|不高于|至少|至多|超过|大于|小于|低于|等于|>=|<=|≥|≤|>|<|=)([+-]?\d+(?:\.\d+)?)(亿元|万元|亿|万|元|％|%|分|个策略|个|次|手|百分点|板)?$/.exec(text);
 if(!m)return null;
 const metric=filterMetric[m[1]],unit=m[4]||'',raw=Number(m[3]);
 const allowed=cachedFields[metric]?[cachedFields[metric][1]]:metric==='lots'?['手']:metric==='relative'?['百分点']:archiveMetrics.has(metric)?['%','％']:metric==='score'?['','分']:metric==='resonance'?['','个策略','个','次']:['pct','turnover'].includes(metric)?['','%','％']:
  metric==='price'?['','元']:['','元','万元','亿元','万','亿'];
 if(!allowed.includes(unit)||!finite(raw)||Math.abs(raw)>1e12||['resonance','lots','streak'].includes(metric)&&!Number.isInteger(raw)||
  ['streak','seal','lots','score','resonance','turnover','price','amount','mktcap'].includes(metric)&&raw<0||metric==='score'&&raw>100)return null;
 const value=raw*(/亿/.test(unit)?1e8:/万/.test(unit)?1e4:1),op=comparator[m[2]],displayUnit=cachedFields[metric]?.[1]||(metric==='lots'?'手':metric==='relative'?'百分点':['pct','turnover','sectorMean','marketMean'].includes(metric)?'%':
  ['flow','amount','mktcap','price'].includes(metric)?'元':metric==='score'?'分':'个策略');
 return {metric,op,value,unit:displayUnit,label:filterLabels[metric]+' '+op+' '+value+' '+displayUnit};
}

// Intersect numeric bounds only when every comparison must hold. Mutually
// exclusive ranges are legitimate alternatives in an any/count template.
function validateRequiredRanges(query){
 if(!query.ok||!query.filters)return query;
 const filters=query.filters.filter(f=>f.op!=='exclude');
 if(query.minimum!=null&&query.minimum<filters.length)return query;
 const ranges=new Map();
 for(const {metric,op,value} of filters){
  const bounds=ranges.get(metric)||{min:-Infinity,max:Infinity,openMin:false,openMax:false};
  if(op==='='||op==='>'||op==='>='){
   if(value>bounds.min){bounds.min=value;bounds.openMin=op==='>';}
   else if(value===bounds.min&&op==='>')bounds.openMin=true;
  }
  if(op==='='||op==='<'||op==='<='){
   if(value<bounds.max){bounds.max=value;bounds.openMax=op==='<';}
   else if(value===bounds.max&&op==='<')bounds.openMax=true;
  }
  if(bounds.min>bounds.max||bounds.min===bounds.max&&(bounds.openMin||bounds.openMax))
   return unsupported(filterLabels[metric]+'的阈值互斥，无法全部满足。');
  ranges.set(metric,bounds);
 }
 return query;
}

const groupModes=['全部','任一',...Array.from({length:6},(_,i)=>'至少'+(i+1)+'项')];
const treeLimits={depth:3,nodes:12,leaves:6};

// Child groups use Chinese parentheses and a list separator. Each accepted leaf
// comes from the same unit-aware registry as the original flat command.
function parseNestedSelection(raw,name,mode,body){
 const [ranking,...clauses]=digits(body).replace(/\s+/g,'').split('且');
 const query=parseRankingCommand(ranking);
 if(!query.ok)return query;
 const filters=[],seen=new Set();let nodes=0;
 const fail=message=>{throw new Error(message);};
 function args(text){
  const values=[];let depth=0,start=0;
  for(let i=0;i<text.length;i++){
   if(text[i]==='（'){if(++depth>treeLimits.depth)fail('组合嵌套超过三层。');}
   else if(text[i]==='）'){if(--depth<0)fail('分组括号不完整。');}
   else if(text[i]==='、'&&!depth){values.push(text.slice(start,i));start=i+1;}
  }
  if(depth)fail('分组括号不完整。');
  return [...values,text.slice(start)];
 }
 function register(filter){
  if(!filter||filters.length>=treeLimits.leaves)fail('最多六个已登记条件，须使用适配单位。');
  const key=JSON.stringify([filter.metric,filter.op,filter.value]);
  if(seen.has(key))fail('重复条件不能重复计数。');
  seen.add(key);return filters.push(filter)-1;
 }
 function group(label,parts,depth){
  if(depth>treeLimits.depth||++nodes>treeLimits.nodes)fail('组合最多三层、十二个判断节点。');
  const token=label==='全部'?'all':label==='任一'?'any':label==='取反'?'not':'count';
  if(!parts.length||parts.some(p=>!p)||parts.length>6)fail('每个分组需要一至六个条件。');
  if(token==='not'&&parts.length!==1)fail('取反只接受一个条件或分组。');
  const n=token==='count'?Number(label[2]):0;
  if(token==='count'&&(!groupModes.includes(label)||n>parts.length))fail('指定数量须在组内条件数之内。');
  const children=parts.map(part=>{
   const nested=/^(全部|任一|至少[1-6]项|取反)（(.+)）$/u.exec(part);
   if(nested)return group(nested[1],args(nested[2]),depth+1);
   const filter=parseFilter(part);
   if(!filter||filter.op==='exclude')fail('组内须为已登记指标；排除ST和停牌只能作为全局条件。');
   if(++nodes>treeLimits.nodes)fail('组合最多十二个判断节点。');
   return {op:'leaf',index:register(filter)};
  });
  return token==='count'?{op:token,n,children}:{op:token,children};
 }
 try{
  const globals=[],conditions=[];
  for(const clause of clauses){const f=parseFilter(clause);if(f?.op==='exclude')globals.push(f);else conditions.push(clause);}
  const tree=group(mode,conditions,1);
  for(const f of globals)register(f);
  // Required direct leaves cannot have mutually exclusive bounds. Only
  // flatten groups whose every child must hold.
  function required(node){
   if(node.op==='leaf')return [filters[node.index]];
   return node.op==='all'||node.op==='count'&&node.n===node.children.length?node.children.flatMap(required):[];
  }
  function check(node){
   if(node.op==='leaf')return;
   const ranges=validateRequiredRanges({ok:true,filters:required(node)});
   if(!ranges.ok)fail(ranges.error);
   node.children.forEach(check);
  }
  check(tree);
  return {...query,raw,templateName:name,filters,tree,rankingRaw:ranking};
 }catch(error){return unsupported(error.message);}
}

function treeTruth(node,checks){
 if(node.op==='leaf')return checks[node.index].satisfied;
 const states=node.children.map(child=>treeTruth(child,checks));
 if(node.op==='not')return states[0]===null?null:!states[0];
 const minimum=node.op==='all'?states.length:node.op==='any'?1:node.n;
 const hit=states.filter(x=>x===true).length,unknown=states.filter(x=>x===null).length;
 return hit>=minimum?true:hit+unknown<minimum?false:null;
}

export function parseSelectionCommand(input){
 if(typeof input!=='string'||!input.trim())return unsupported('请输入选股条件。');
 if(input.length>160)return unsupported('指令最多160字。');
 const combination=/^组合【([\p{Script=Han}A-Za-z0-9 _-]{1,20})】(全部|任一|至少[1-6]项)：([^：]+)$/u.exec(input.trim());
 if(combination){
  if(/[（）]/.test(combination[3]))return parseNestedSelection(input.trim(),combination[1],combination[2],combination[3]);
  const parsed=parseFlatSelection(combination[3]);
  if(!parsed.ok)return parsed;
  const positive=parsed.filters?.filter(f=>f.op!=='exclude')||[];
  const minimum=combination[2]==='全部'?positive.length:combination[2]==='任一'?1:Number(combination[2][2]);
  if(!positive.length||minimum>positive.length)return unsupported('指定数量须在可比较条件数量之内。');
  if(new Set(positive.map(f=>f.metric+f.op+f.value)).size!==positive.length)return unsupported('重复条件不能重复计数。');
  return validateRequiredRanges({...parsed,raw:input.trim(),templateName:combination[1],minimum});
 }
 return validateRequiredRanges(parseFlatSelection(input));
}

function parseFlatSelection(input){
 const normalized=digits(input).trim().replace(/[。！!？?]+$/g,'').replace(/\s+/g,'');
 if(/^(?:并且|而且|同时|且|[，,；;])|(?:并且|而且|同时|且|[，,；;])$|(?:并且|而且|同时|且|[，,；;])(?:并且|而且|同时|且|[，,；;])/.test(normalized))return unsupported('存在空白条件，请补齐或删除后再执行。');
 if(normalized.length>160)return unsupported('指令最多160字，可使用一个排序条件和至多6个筛选条件。');
 if(/或|\|\||\bOR\b|明天|明日|保证|必涨|自动买|自动卖/i.test(normalized))return unsupported('暂不解析“或”、未来涨幅或自动买卖要求；可用“且”连接可核验条件。');
 const clauses=normalized.split(/并且|而且|同时|且|[，,；;]/).filter(Boolean);
 if(clauses.length===1)return parseRankingCommand(input);
 if(clauses.length>7)return unsupported('一次最多包含一个排序条件与6个筛选条件。');
 let ranking=null;const filters=[];
 for(const clause of clauses){
  const filter=parseFilter(clause);
  if(filter){filters.push(filter);continue;}
  const candidate=parseRankingCommand(clause);
  if(candidate.ok&&!ranking){ranking=candidate;continue;}
  return unsupported('未识别完整条件：“'+clause+'”。支持评分、共振、涨幅、换手率、股价、成交额、市值比较及排除ST/停牌；未执行其余条件。');
 }
 if(!ranking)return unsupported('请指定排序，例如“精选评分前5”，再用“且”连接筛选条件。');
 return {...ranking,filters,raw:input.trim()};
}

function declaredQuoteConflict(row) {
  return row.sourceConflict === true || row.quoteSourceConflict === true || row.conflict === true ||
    row.evidenceStatus === 'conflict' || row.quoteStatus === 'conflict';
}
function eligibleSelectionObservation(row) {
  if (!row) return false;
  if (eligiblePick(row)) return true;
  if (!declaredQuoteConflict(row)) return false;
  // Keep declared conflicts visible to read-only coverage without allowing those
  // markers to bypass withdrawal, identity, synthetic-data, trading or risk vetoes.
  return eligiblePick({...row, sourceConflict: false, quoteSourceConflict: false, conflict: false,
    evidenceStatus: row.evidenceStatus === 'conflict' ? undefined : row.evidenceStatus,
    quoteStatus: row.quoteStatus === 'conflict' ? undefined : row.quoteStatus});
}
function candidateRows(state, day, now, compareCap) {
  const first = list(state?.pool), fallback = list(state?.dashboard?.rows);
  const rows = Array.isArray(state?.pool) ? first : fallback;
  const poolDay = dayOf(state?.poolDay || state?.snapshotFieldDays?.candidatePool || state?.snapshotFieldDays?.pool ||
    state?.poolBasis?.day || state?.poolBasis?.date || (!Array.isArray(state?.pool) ? state?.dashboard?.snapshotDay : null));
  const unique = new Map(), conflicts = new Set();
  const quoteTime = row => row?.vendorQuoteAt ?? row?.quoteAt ?? row?.quoteTimestamp ?? 0;
  for (const row of rows) {
    if (!eligibleSelectionObservation(row) || !row.code || systemPickDay(row, poolDay, now) !== day) continue;
    const source = row.quoteSource || row.source;
    if (typeof source !== 'string' || !source.trim() || /synthetic|fixture|mock|demo/i.test(source)) continue;
    // One whole record owns its source and date. A duplicate must not lend its
    // quote timestamp to another row's score, sector, or funds value.
    const previous = unique.get(row.code);
    const at = quoteTime(row), priorAt = quoteTime(previous);
    if (previous && at < priorAt) continue;
    if (!previous || at > priorAt) {
      unique.set(row.code, row);
      conflicts.delete(row.code);
    }
    // A user-specified cap condition must not depend on response order.
    // Never veto ordinary score or risk queries for an unused cap field.
    if (compareCap && previous && priorAt === at &&
        conditionEvidence(previous,{metric:'mktcap'},{day,now})?.value !==
        conditionEvidence(row,{metric:'mktcap'},{day,now})?.value) conflicts.add(row.code);
    if (declaredQuoteConflict(row) ||
        (previous && priorAt === at && finite(previous.price) && finite(row.price) && previous.price !== row.price)) {
      conflicts.add(row.code);
    }
  }
  return {rows: [...unique.values()], conflicts};
}
function themesOf(row) {
  return [...new Set([row.sector, row.industry, ...(Array.isArray(row.themes) ? row.themes : []),
    ...(Array.isArray(row.concepts) ? row.concepts : [])].filter(value => typeof value === 'string' && value.trim()))];
}
function themeMatch(row, theme) {
  if (!theme) return true;
  const keys = theme === '芯片' ? ['芯片', '半导体', '集成电路'] : [theme];
  return themesOf(row).some(value => keys.some(key => value.toLocaleLowerCase().includes(key.toLocaleLowerCase())));
}
function ownFunds(row, day, now) {
  const source = row.fundsSource, method = row.fundsMethod, at = row.fundsSourceTimestamp;
  const received = row.fundsRetrievedAt, unit = row.fundsUnit || row.unit;
  const aliases=[row.fundsSource,row.upstream,...(row.source===row.quoteSource?[]:[row.source])].filter(v=>v!=null);
  const units=[row.fundsUnit,row.unit].filter(v=>v!=null);
  if(aliases.some(v=>typeof v!=='string'||v!==source)||units.some(v=>v!=='CNY')||
    [row.mainInflowYuan,row.netInflowYuan].filter(v=>v!=null).some(v=>!finite(v)||v!==row.mainInflow)||
    /simulat|mock|fixture|synthetic|demo|import/i.test(source||'')||
    ['simulated','mock','fixture','synthetic','imported','fundsConflict','fundsSourceConflict'].some(k=>row[k]===true)||
    row.sourceTimestamp!=null&&row.sourceTimestamp!==at||row.retrievedAt!=null&&row.retrievedAt!==received||
    row.fundsTradeDate!=null&&dayOf(row.fundsTradeDate)!==day)return null;
  if (!finite(row.mainInflow) || typeof source !== 'string' || !source.trim() ||
      method !== 'vendor-order-size-estimate' || unit !== 'CNY' ||
      !Number.isSafeInteger(at) || at <= 0 || at > now || dayOf(new Date(at + 28800000).toISOString().slice(0, 10)) !== day ||
      !Number.isSafeInteger(received) || received < at || received > now ||
      day===dayOf(new Date(now+28800000).toISOString().slice(0,10))&&now-at>15000) return null;
  return {value: row.mainInflow, source, knownAt: received, from: day, to: day, days: 1};
}
function historyFunds(code, context, days, day, now) {
  if (!context || context.day !== day || context.days !== days || !Array.isArray(context.expectedDays) || context.expectedDays.length !== days) return null;
  const dates = context.expectedDays;
  if (dates.at(-1) !== day || !dates.every((date, i) => dayOf(date) === date && (!i || dates[i - 1] < date))) return null;
  const rows = context.flowHistory?.[code];
  if (!Array.isArray(rows)) return null;
  const selected = dates.map(date => rows.filter(row => row?.date === date));
  if (selected.some(matches => matches.length !== 1)) return null;
  const window = selected.map(matches => matches[0]);
  if (window.some(row => !finite(row.main) || row.unit !== 'CNY' || row.fundsMethod !== 'vendor-order-size-estimate' ||
      typeof row.source !== 'string' || !row.source.trim() || /synthetic|fixture|mock|demo/i.test(row.source) ||
      !Number.isSafeInteger(row.knownAt) || row.knownAt <= 0 || row.knownAt > now || row.knownAt !== row.retrievedAt ||
      row.knownAt < Date.parse(row.date + 'T00:00:00+08:00') ||
      (row.sourceTimestamp != null && (!Number.isSafeInteger(row.sourceTimestamp) || row.sourceTimestamp <= 0 || row.sourceTimestamp > row.knownAt ||
        new Date(row.sourceTimestamp + 28800000).toISOString().slice(0, 10) !== row.date)))) return null;
  if (new Set(window.map(row => row.source)).size !== 1) return null;
  const value = window.reduce((total, row) => total + row.main, 0);
  if (!finite(value)) return null;
  return {value, source: window[0].source, knownAt: Math.max(...window.map(row => row.knownAt)), from: dates[0], to: day, days};
}
function resonanceValue(row, day, resonanceByCode) {
  const record = resonanceByCode instanceof Map ? resonanceByCode.get(row.code) : resonanceByCode?.[row.code];
  if (!record || record.day !== day || !Array.isArray(record.strategies)) return null;
  const strategies = [...new Set(record.strategies.filter(item => item?.day === day && typeof item.id === 'string' && item.id).map(item => item.id))];
  if (!strategies.length || record.count !== strategies.length) return null;
  return {value: strategies.length, strategies, source: '同日独立策略命中'};
}

function conditionEvidence(row,filter,{day,now,resonanceByCode,frame,context}){
  const metric=filter.metric;
  if(metric==='score'){
    if(!finite(row.score)||row.score<0||row.score>100)return null;
    if([row.strategyAt,row.receivedAt].some(t=>t!=null&&(!Number.isSafeInteger(t)||t<=0||t>now)))return null;
    return {value:row.score,source:'原候选精选评分',sourceAt:row.strategyAt??row.quoteAt,knownAt:row.receivedAt??null};
  }
  if(metric==='resonance')return resonanceValue(row,day,resonanceByCode);
  if(cachedFields[metric]){
    const fact=context?.day===day&&context.byCode?.[row.code]?.[metric];
    if(!fact||!Number.isSafeInteger(fact.knownAt)||fact.knownAt<=0||fact.knownAt>now||!fact.source||fact.unit!==filter.unit)return null;
    if(fact.conflict===true||fact.sourceConflict===true)return fact;
    return finite(fact.value)?fact:null;
  }
  if(metric==='flow'){const funds=ownFunds(row,day,now);return funds?{...funds,unit:'元'}:null;}
  if(archiveMetrics.has(metric)){
    if(!frame||frame.day!==day||!Number.isSafeInteger(frame.at)||frame.at>now||!Number.isSafeInteger(row.quoteAt)||
       Math.abs(frame.at-row.quoteAt)>15000||!Number.isSafeInteger(row.receivedAt)||row.receivedAt>now||row.receivedAt<row.quoteAt)return null;
    const group=frame.groups.find(g=>g.name===row.sector);
    const value=metric==='marketMean'?frame.mean:metric==='sectorMean'?group?.mean:finite(group?.mean)&&finite(row.pct)?row.pct-group.mean:null;
    return finite(value)?{value,unit:filter.unit,source:'同批原行情等权样本',sourceAt:frame.at}:null;
  }
  if(metric==='lots'){
    if(!Number.isSafeInteger(row.volume)||row.volume<0||row.volumeUnit!=='lots'&&!(row.volumeUnit==null&&row.quoteSource==='eastmoney'&&row.quoteMode==='public-live-unverified'))return null;
    const price=conditionEvidence(row,{metric:'price',unit:'元'},{day,now});
    return price?{...price,value:row.volume,unit:'手'}:null;
  }
  if(metric==='notST')return typeof row.name==='string'&&row.name.trim()||typeof row.isST==='boolean'?
    {value:!(row.isST===true||/^(?:S\*?ST|\*+\s*ST|ST)|退市/i.test(row.name||'')),source:row.quoteSource,sourceAt:row.quoteAt}:null;
  if(metric==='notHalted')return typeof row.suspended==='boolean'||typeof row.halt==='boolean'||['normal','trading','suspended','halted'].includes(row.tradeStatus)?
    {value:row.suspended!==true&&row.halt!==true&&!['suspended','halted'].includes(row.tradeStatus),source:row.quoteSource,sourceAt:row.quoteAt}:null;
  if(!['pct','turnover','price','amount','mktcap'].includes(metric)||!finite(row[metric])||
    !Number.isSafeInteger(row.quoteAt)||row.quoteAt<=0||row.quoteAt>now||new Date(row.quoteAt+28800000).toISOString().slice(0,10)!==day||
    !Number.isSafeInteger(row.receivedAt)||row.receivedAt<row.quoteAt||row.receivedAt>now)return null;
  if(metric==='price'&&row.price<=0||['turnover','amount','mktcap'].includes(metric)&&row[metric]<0)return null;
  if(metric==='mktcap'&&(row.mktcap===0||row.mktcapConflict===true||row.floatCap>row.mktcap||
      row.totalCap!=null&&row.totalCap!==row.mktcap))return null;
  if(['amount','mktcap'].includes(metric)){
    const unit=row[metric+'Unit'];
    if(unit!=null?unit!=='CNY':!(/^(eastmoney|tencent|sina)$/.test(row.quoteSource||'')&&row.quoteMode==='public-live-unverified'))return null;
  }
  return {value:row[metric],source:row.quoteSource,sourceAt:row.quoteAt,knownAt:row.receivedAt,unit:filter.unit};
}
const compares=(value,filter)=>filter.op==='exclude'?value===true:filter.op==='>'?value>filter.value:filter.op==='>='?value>=filter.value:
 filter.op==='<'?value<filter.value:filter.op==='<='?value<=filter.value:filter.op==='='?value===filter.value:false;

export function evaluateSelectionCommand(command, {state = {}, flowContext = null, frame = null, context = null, day = selectionCommandDay(state), now = Date.now(), resonanceByCode = null} = {}) {
  const query = typeof command === 'string' ? parseSelectionCommand(command) : command?.tree ? parseSelectionCommand(command.raw) : command;
  if (!query?.ok) return {...query, items: []};
  if (!dayOf(day) || day > new Date(now + 28800000).toISOString().slice(0, 10))
    return {ok: false, status: 'data-missing', query, day: null, items: [], message: '当前没有可核实的候选交易日。'};
  if (query.explicitAllMarket) return {ok:false,status:'unsupported-scope',query,day,items:[],message:'全市场覆盖尚未接入本工作台；请明确改为当前候选池后执行。',canTrade:false};
  const missingConditions={},filters=Array.isArray(query.filters)?query.filters:[];
  const {rows, conflicts} = candidateRows(state, day, now, filters.some(f=>f.metric==='mktcap'));
  const matched = rows.filter(row => themeMatch(row, query.theme));
  let missing = 0,filtered = 0,conflicting = 0;
  const ranked = [];
  for (const row of matched) {
    if(conflicts.has(row.code)){conflicting++;continue;}
    const checked=filters.map(filter=>({filter,evidence:conditionEvidence(row,filter,{day,now,resonanceByCode,frame,context})}));
    if(checked.some(c=>c.evidence?.conflict===true||c.evidence?.sourceConflict===true)){
      conflicting++;continue;
    }
    for(const check of checked)check.satisfied=check.evidence?compares(check.evidence.value,check.filter):null;
    const mandatory=checked.filter(c=>c.filter.op==='exclude'),numeric=checked.filter(c=>c.filter.op!=='exclude');
    const hits=numeric.filter(c=>c.satisfied===true).length;
    const need=query.minimum??numeric.length;
    const unknown=numeric.filter(c=>c.satisfied===null).length;
    const truth=query.tree?treeTruth(query.tree,checked):hits>=need?true:hits+unknown<need?false:null;
    if(mandatory.some(c=>c.satisfied===false)||truth===false){filtered++;continue;}
    if(truth===null||mandatory.some(c=>!c.evidence)){
      missing++;for(const {filter} of checked.filter(c=>!c.evidence))missingConditions[filterLabels[filter.metric]]=(missingConditions[filterLabels[filter.metric]]||0)+1;
      continue;
    }
    let evidence;
    if (query.metric === 'flow') evidence = historyFunds(row.code, flowContext, query.days, day, now) ||
      (query.days === 1 ? ownFunds(row, day, now) : null);
    else if (query.metric === 'score') evidence = conditionEvidence(row,{metric:'score'},{now});
    else evidence = resonanceValue(row, day, resonanceByCode);
    if (!evidence) { missing++; continue; }
    if (query.metric === 'flow' && evidence.value <= 0) continue;
    const themes = themesOf(row), label = query.metric === 'flow' ? `近 ${query.days} 个交易日主力净流入` : metricNames[query.metric];
    const amount = query.metric === 'flow' ? money(evidence.value) + ' 元' : String(evidence.value) + (query.metric === 'score' ? ' 分' : ' 个策略');
    const conditionReasons=checked.map(({filter,evidence,satisfied})=>!evidence?filter.label+'（未知）':filter.label+'（'+(satisfied?'成立':'不成立')+'，实际 '+evidence.value+(evidence.unit||'')+'；'+evidence.source+
      (evidence.sourceAt?'；原时点 '+dateTime(evidence.sourceAt):'')+'）');
    const reason = [query.tree&&query.raw.slice(query.raw.indexOf('】')+1),query.theme && '题材命中：' + themes.join(' / '),
      label + ' ' + amount, evidence.from && evidence.from + ' 至 ' + evidence.to, evidence.source,...conditionReasons].filter(Boolean).join(' · ');
    ranked.push({...row, poolDay: day, selectionWhy: reason, commandEvidence: evidence, commandMetric: query.metric,
      commandConditions:checked.map(({filter,evidence,satisfied})=>({condition:filter,satisfied,...evidence})),
      commandValue: evidence.value, commandDay: day, canTrade: false, commandObservation: true});
  }
  ranked.sort((a, b) => b.commandValue - a.commandValue || a.code.localeCompare(b.code));
  const items = ranked.slice(0, query.limit);
  const status = !rows.length ? 'data-missing' : items.length ? (missing || conflicting ? 'partial' : 'observed') : conflicting ? 'evidence-conflict' : missing ? 'data-missing' : 'no-match';
  const base = `${day} · 已接收候选 ${rows.length} 只 · 题材匹配 ${matched.length} 只 · 依据完整 ${matched.length - missing - conflicting} 只`;
  const missingText = missing ? `；${missing} 只缺少${Object.keys(missingConditions).length?Object.keys(missingConditions).join('、')+'的原值、单位或时点':query.metric === 'flow' ? '完整 ' + query.days + ' 个交易日的资金日期、数值或来源' : metricNames[query.metric] + '依据'}` : '';
  return {ok: true, status, query, day, items, coverage: {observed: rows.length, matched: matched.length, missing, conflicting, filtered,missingConditions,ranked: ranked.length},
    message: !rows.length ? day+' · 尚无可核验的同日候选，无法判断命中或生成排名。' : base + missingText + (conflicting ? `；${conflicting} 只存在报价证据冲突，已排除` : '') +(filters.length?'；已逐项核对 '+filters.length+' 个附加条件，排除 '+filtered+' 只':'')+ (items.length ? `；在依据完整的样本中返回前 ${items.length} 只。` : missing || conflicting ? '，暂不生成排名。' : '；没有满足本次条件的标的。'),
    scope: '当前已接收候选池，非全市场排名', canTrade: false};
}

// Reads a bounded, independently dated cache. Never feed this selection back
// into state.pool, a live strategy, a paper account, or a notification.
export function closedDailyRows(data,day,now=Date.now()){
 const allowed=r=>r?.canTrade===false&&r.canNotify===false&&r.canTrain===false;
 const valid=n=>Number.isSafeInteger(n)&&n>=0;
 if(!dayOf(day)||dayOf(day)!==day||data?.ok!==true||data.day!==day||!allowed(data)||
    data.scope!=='closed-daily-cache'||data.retrospective!==true||!valid(data.asOf)||data.asOf>now||
    ![data.listed,data.stored,data.reviewed].every(valid)||data.stored>data.listed||data.reviewed>data.stored||
    !Array.isArray(data.items)||data.items.length>data.reviewed||
    new Set(data.items.map(x=>x?.code)).size!==data.items.length)throw Error('日线范围或日期未核对，未显示筛选结果。');
 const reasons=['history','identity','session','excluded'].map(k=>data.gaps?.[k]);
 if(!reasons.every(valid)||reasons.reduce((a,b)=>a+b,0)+data.items.length!==data.reviewed)
  throw Error('缺项与可判数量不一致。');
 return data.items.map(x=>{
   const r=x.risk,provider={tx:'腾讯',em:'东财',ths:'同花顺'}[x.src];
   if(!allowed(x)||!eligiblePick(x)||!provider||x.tradeDate!==day||x.priceBasis!=='qfq'||
      !valid(x.receivedAt)||x.receivedAt>Date.parse(day+'T23:59:59.999+08:00')||
      x.receivedAt<Date.parse(day+'T15:10:00+08:00')||x.receivedAt>data.asOf||
      ![x.price,x.ma5,x.ma10,x.ma20,x.priorMa20].every(v=>finite(v)&&v>0)||
      r?.through!==day||!dayOf(r.from)||r.from>=day||![r.amp20,r.maxUp,r.maxDown].every(finite)||
      r.amp20<0||r.maxDown>r.maxUp||!valid(r.swingDays)||r.swingDays>20||
      typeof r.gentle!=='boolean'||typeof r.strong!=='boolean')
     throw Error('证券、价格口径或波动依据不一致，未采用该批结果。');
   const above5=x.price>x.ma5,above10=x.price>x.ma10,rising=x.ma20>x.priorMa20;
   const direction='前复权收盘 '+x.price+' 元 · '+(above5?'高于':'不高于')+' MA5 '+x.ma5+' · '+
      (above10?'高于':'不高于')+' MA10 '+x.ma10+' · MA20 '+x.priorMa20+' → '+x.ma20+'（'+(rising?'上行':'未上行')+'）';
   const risk='近20日风险 · 日均振幅 '+r.amp20+'% · 单日最低涨跌幅 '+r.maxDown+'% · 涨跌幅绝对值达 5% 的有 '+r.swingDays+' 天。温和通道'+
      (r.gentle?'触发':'未触发')+'波动排除，强势及 V 反通道'+(r.strong?'触发':'未触发')+'波动排除。';
   return {...x,above5,above10,rising,direction,riskText:risk,commandDay:day,commandObservation:true,
    poolDay:day,src:provider+'前复权日线',selectionWhy:day+' 收盘初筛 · '+provider+'接收于 '+dateTime(x.receivedAt)+'。'+direction+'。'+risk+'仅供历史观察，未核对账户风险，不代表正式入池。'};
 });
}
function dailyFilter(ctx){
 const status=h('div',{class:'fy-stack','aria-live':'polite'}),panel=h('details',{class:'fy-details','data-closed-daily':true},
   h('summary',{},'收盘选股与风险'),note('只读已有日线。筛选范围与正式候选池分开，不触发买卖。'),status);
 let turn=0;
 panel.addEventListener('toggle',async()=>{
   const current=++turn;
   if(!panel.open){status.replaceChildren();return;}
   const day=selectionCommandDay(ctx.state),active=()=>current===turn&&!ctx.signal?.aborted&&day===selectionCommandDay(ctx.state);
   if(!day){status.replaceChildren(note('未取得交易日。'));return;}
   status.replaceChildren(note('正在核对 '+day+' 的日线和证券名册…'));
   try{
     const data=await ctx.api('/api/selection-command/context?view=closed-daily&day='+day,{signal:ctx.signal});
     if(!active())return;
     const rows=closedDailyRows(data,day),list=h('div',{class:'fy-stack'});
     const g=data.gaps;
     const apply=(label,filter)=>{
       if(!active())return;
       const subset=rows.filter(filter);
       list.replaceChildren(note(label+' · '+subset.length+' / '+rows.length+' 只可核股票。'+(!rows.length?'缺少可核日线，无法判断。':'')),
        ...subset.map(row=>h('button',{type:'button',class:'fy-stock-card fy-command-stock','data-code':row.code,
          onClick:event=>{if(active())ctx.selectStock(row.code,row,event.currentTarget);}},
          h('strong',{},row.name+' · '+row.code),h('span',{},row.direction),h('span',{},row.riskText),
          h('small',{},row.src+' · 接收 '+dateTime(row.receivedAt)+' · 查看 K 线及条件'))));
     };
     const choices=[['全部可核',()=>true],['高于 MA5',r=>r.above5],['高于 MA10',r=>r.above10],['MA20 上行',r=>r.rising],['温和通道波动排除',r=>r.risk.gentle]];
     status.replaceChildren(note(day+' · 名册 '+data.listed+' 只，日线缓存 '+data.stored+' 只，本批核对 '+data.reviewed+' 只。仅限缓存样本。'),
       note('日期或历史不足 '+g.history+' · 身份待核 '+g.identity+' · 连续性或数据异常 '+g.session+' · 范围排除 '+g.excluded+'。'),
       h('div',{class:'fy-inline'},...choices.map(([label,fn])=>button(label,()=>apply(label,fn)))),
       h('details',{},h('summary',{},'风险判据与计算时点'),note('计算于 '+dateTime(data.asOf)+'。近 20 个交易日按每日高低差除以前收计算振幅。温和通道在日均振幅超过 5.5%、至少 4 日涨跌幅绝对值达 5%、或同时出现单日涨幅至少 7% 与跌幅至少 7% 时排除。强势及 V 反通道在单日跌幅达 7% 时排除。未触发不代表安全。')),list);
     apply(...choices[0]);
   }catch(error){if(active())status.replaceChildren(note(error.message||'日线核对暂不可用，请收起后重试。'));}
 });
 return panel;
}

export function createCommandSelection(ctx,{templatesOnly=false}={}) {
  const result = h('div', {class: 'fy-command-results', 'aria-live': 'polite'});
  const input = h('input', {type: 'text', maxlength: '160', placeholder: '近5日主力净流入前5的芯片股，评分至少80且涨幅小于5%', 'aria-label': '一句话选股指令'});
  const run = h('button', {type: 'submit', class: 'fy-button primary'}, '筛选股票');
  const preview = h('div',{class:'fy-stack','aria-live':'polite','data-selection-preview':'true'});
  const memory = ctx.viewMemory || {};
  const saved = h('div',{class:'fy-inline'});
  const sharedStatus=h('small',{class:'fy-muted','aria-live':'polite'},'共享模板由原研究服务器保存；主动读取。');
  let shared=[],removedTemplates=[],templateTurn=0,sharedReady=false,templateBusy=false;
  const templateAllowed=()=>ctx.role==='edit'&&!ctx.signal?.aborted;
  let hadTemplatePermission=templateAllowed();
  const templateId=t=>typeof t?.id==='string'&&/^[a-f0-9]{64}$/.test(t.id);
  const revisionValid=t=>Number.isSafeInteger(t?.revision)&&t.revision>0;
  const requestId=()=>globalThis.crypto?.randomUUID?.()||'cmd-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  function clearShared(){
    templateTurn++;shared=[];removedTemplates=[];sharedReady=false;
    memory.commandTemplates=[];saved.replaceChildren();
  }
  async function readShared(){
    if(!templateAllowed())return false;
    const turn=++templateTurn;
    try{
      const reply=await ctx.api('/api/research/evidence-workbench?mode=templates',{signal:ctx.signal});
      if(!templateAllowed()||turn!==templateTurn)return false;
      const r=reply.result,removed=r?.removed??[];
      if(!reply.ok||r?.researchOnly!==true||r.canTrade!==false||!Array.isArray(r.templates)||r.templates.length>50||
        !Array.isArray(removed)||removed.length>2000||removed.some(t=>!templateId(t)||!revisionValid(t)))throw Error('共享模板合同无效');
      if(r.templates.some(t=>!templateId(t)||typeof t.raw!=='string'||!parseSelectionCommand(t.raw).ok||!revisionValid(t))||
        new Set([...r.templates,...removed].map(t=>t.id)).size!==r.templates.length+removed.length)
        throw Error('共享模板身份、内容或版本异常，请核对原档案');
      shared=r.templates;
      removedTemplates=removed;sharedReady=true;
      // The authoritative read replaces stale device-local shortcuts.
      memory.commandTemplates=shared.map(t=>t.raw).slice(0,6);
      sharedStatus.textContent='服务器已保存 '+shared.length+' 项模板；双端同源。';paintSaved();
      return true;
    }catch(error){
      if(turn===templateTurn&&templateAllowed()){
        clearShared();paintSaved();sharedStatus.textContent='共享模板未就绪：'+error.message;
      }
      return false;
    }
  }
  const readTemplates=button('读取共享模板',readShared,'quiet');readTemplates.disabled=!templateAllowed();
  function busyState(value){
    templateBusy=value;save.disabled=value||!templateAllowed();readTemplates.disabled=value||!templateAllowed();
    paintSaved();
  }
  async function expectedFor(raw){
    const prior=shared.find(x=>x.raw===raw);
    if(prior)return prior.revision;
    if(removedTemplates.length&&globalThis.crypto?.subtle&&typeof TextEncoder==='function'){
      const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(raw)));
      const id=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
      return removedTemplates.find(x=>x.id===id)?.revision||0;
    }
    return 0;
  }
  const save=button('保存本次条件',async()=>{
    const q=parseSelectionCommand(input.value);if(!q.ok||q.explicitAllMarket){preview.replaceChildren(note(q.error||'全市场范围未接通'));return;}
    if(!templateAllowed()||templateBusy){if(!templateAllowed())sharedStatus.textContent='保存共享模板需要编辑权限。';return;}
    busyState(true);
    try{
      if(!sharedReady&&!(await readShared()))throw Error('请先核对服务器模板');
      const turn=++templateTurn,expectedRevision=await expectedFor(q.raw);
      if(!templateAllowed()||turn!==templateTurn)return;
      const reply=await ctx.api('/api/research/evidence-workbench',{method:'POST',body:{action:'save-template',raw:q.raw,expectedRevision,requestId:requestId()},signal:ctx.signal});
      if(!templateAllowed()||turn!==templateTurn)return;
      if(!reply.ok||reply.result?.raw!==q.raw||reply.result.canTrade!==false||!templateId(reply.result)||
        reply.result.revision!==expectedRevision+1)throw Error('保存回执未核验');
      if(await readShared())sharedStatus.textContent=shared.some(t=>t.id===reply.result.id&&t.raw===q.raw&&t.revision===reply.result.revision)
        ?'已取得服务器持久化回执；另一设备可读取。':'保存回执与当前列表不同，请核对另一设备的修改。';
    }catch(error){if(templateAllowed()&&templatesOnly)clearShared();if(templateAllowed())sharedStatus.textContent='保存未完成：'+error.message+'；请读取服务器模板后重试。';}
    finally{busyState(false);}
  },'quiet');save.disabled=!templateAllowed();
  async function removeTemplate(template){
    if(!templateAllowed()||templateBusy||!sharedReady||!templateId(template)||
      !shared.some(t=>t.id===template.id&&t.revision===template.revision))return;
    busyState(true);
    const turn=++templateTurn;
    try{
      const reply=await ctx.api('/api/research/evidence-workbench',{method:'POST',body:{action:'delete-template',id:template.id,
        expectedRevision:template.revision,requestId:requestId()},signal:ctx.signal});
      if(!templateAllowed()||turn!==templateTurn)return;
      if(!reply.ok||reply.result?.id!==template.id||reply.result.removed!==true||reply.result.canTrade!==false||
        reply.result.revision!==template.revision+1)throw Error('删除回执未核验');
      shared=shared.filter(t=>t.id!==template.id);
      memory.commandTemplates=shared.map(t=>t.raw).slice(0,6);
      paintSaved();
      if(await readShared())sharedStatus.textContent=removedTemplates.some(t=>t.id===template.id&&t.revision===reply.result.revision)
        ?'已删除共享模板；另一设备重新读取后同步，原审计记录保留。':'删除回执与当前列表不同，请核对另一设备的修改。';
    }catch(error){if(templateAllowed()&&templatesOnly)clearShared();if(templateAllowed())sharedStatus.textContent='删除未完成或结果未知：'+error.message+'；请重新读取，不自动重试。';}
    finally{busyState(false);}
  }
  function setCommand(value){input.value=value;invalidateCommand();input.focus?.();}
  function paintSaved(){
    if(!templateAllowed()){saved.replaceChildren();return;}
    saved.replaceChildren(...shared.map(template=>{
      const use=button(template.raw,()=>setCommand(template.raw),'quiet');
      const remove=button('删除模板',()=>removeTemplate(template),'quiet');
      remove.setAttribute('aria-label','删除 '+template.raw);remove.disabled=templateBusy||!sharedReady||!templateId(template);
      const q=parseSelectionCommand(template.raw);
      const copies=q.ok&&q.templateName?[button('编辑条件',()=>editCombination(q,false),'quiet'),button('复制组合',()=>editCombination(q,true),'quiet')]:[];
      return h('div',{class:'fy-inline','data-command-template':template.id||''},use,...copies,remove);
    }));
  }
  function previewCommand(){
    const q=parseSelectionCommand(input.value);
    if(!q.ok){preview.replaceChildren(note(q.error));return;}
    const day=selectionCommandDay(ctx.state||{});
    const clauses=digits(q.templateName?q.raw.slice(q.raw.indexOf('：')+1):q.raw).trim().replace(/[。！!？?]+$/g,'').split(/并且|而且|同时|且|[，,；;]/).filter(Boolean);
    const cards=q.templateName?[]:clauses.map((clause,index)=>{
      const editor=h('input',{type:'text','aria-label':'条件 '+(index+1),maxlength:'160'});
      editor.value=clause;
      editor.addEventListener('input',()=>{
        clauses[index]=editor.value;input.value=clauses.join('且');
        generation++;lastQuery=null;run.disabled=false;result.replaceChildren();
      });
      editor.addEventListener('change',()=>setCommand(clauses.join('且')));
      return h('label',{class:'fy-field'},h('span',{},'条件 '+(index+1)),editor);
    });
    preview.replaceChildren(note((day||'交易日未知')+' · '+(q.explicitAllMarket?'全市场未就绪，不执行候选池替代':'当前已接收候选池，非全市场')+
      ' · '+metricNames[q.metric]+'降序 · '+q.days+'个交易日 · 前'+q.limit+'只 · 题材：'+(q.theme||'不限')),
      ...((q.filters||[]).map(f=>h('small',{class:'fy-muted'},f.label))),...cards);
  }
  function invalidateCommand(){generation++;lastQuery=null;run.disabled=false;result.replaceChildren();previewCommand();}

  const fields=h('div'),label=h('input',{maxlength:20,'aria-label':'组合名称',placeholder:'组合名称'}),mode=h('select',{'aria-label':'满足条件数'},groupModes.map(x=>h('option',{value:x},x)));
  const ranking=h('select',{'aria-label':'排序规则'},['精选评分前10','共振分前10','主力净流入前10'].map(x=>h('option',{value:x},x)));
  const metricUnits={...Object.fromEntries(Object.values(cachedFields)),成交量:'手',主力净额:'元',个股超额:'百分点',板块涨幅:'%',市场样本涨幅:'%',股价:'元',涨幅:'%',换手率:'%',成交额:'元',总市值:'元',精选评分:'分',共振分:'次'};
  const serial=new WeakMap();
  const room=()=>fields.querySelectorAll('[data-condition-node]').length<treeLimits.nodes-1;
  const pack=box=>[...box.children].map(child=>serial.get(child)());
  function addClause(initial,box=fields){
    if(!room()||box.children.length>=6||fields.querySelectorAll('[data-condition-leaf]').length>=treeLimits.leaves){
      sharedStatus.textContent='最多六个指标条件、三层分组。';return;
    }
    const metric=h('select',{'aria-label':'条件指标'},Object.keys(metricUnits).map(v=>h('option',{value:v},v)));
    const op=h('select',{'aria-label':'比较符'},['>=','<=','>','<','='].map(v=>h('option',{value:v},v)));
    const amount=h('input',{type:'number',step:'any','aria-label':'条件数值'});
    const unit=h('span',{},metricUnits[metric.value]);metric.onchange=()=>unit.textContent=metricUnits[metric.value];
    if(initial&&filterLabels[initial.metric]&&initial.op!=='exclude'){
      metric.value=filterLabels[initial.metric];op.value=initial.op;amount.value=initial.value;unit.textContent=metricUnits[metric.value];
    }
    const line=h('div',{class:'fy-inline','data-condition-leaf':'1','data-condition-node':'1'},metric,op,amount,unit,button('移除',()=>line.remove(),'quiet'));
    serial.set(line,()=>metric.value+op.value+amount.value+metricUnits[metric.value]);box.append(line);
  }
  const groupLabel=node=>node.op==='count'?'至少'+node.n+'项':({all:'全部',any:'任一',not:'取反'})[node.op];
  function addGroup(parent,depth,node=null,parsed=[]){
    if(!room()||depth>treeLimits.depth||parent.children.length>=6){sharedStatus.textContent='最多六个指标条件、三层分组。';return;}
    const select=h('select',{'aria-label':'组内判断'},[...groupModes,'取反'].map(v=>h('option',{value:v},v)));
    select.value=node?groupLabel(node):'任一';
    const children=h('div',{class:'fy-stack'});
    const group=h('fieldset',{'data-condition-node':'1',class:'fy-stack'},h('legend',{},'条件分组'),select,children,
      h('div',{class:'fy-inline'},button('组内添加条件',()=>addClause(null,children),'quiet'),
      ...(depth<treeLimits.depth?[button('组内添加分组',()=>addGroup(children,depth+1),'quiet')]:[]),
      button('移除分组',()=>group.remove(),'quiet')));
    serial.set(group,()=>select.value+'（'+pack(children).join('、')+'）');parent.append(group);
    if(node){for(const child of node.children){if(child.op==='leaf')addClause(parsed[child.index],children);else addGroup(children,depth+1,child,parsed);}}
    else addClause(null,children);
  }
  const noST=h('input',{type:'checkbox'}),noHalt=h('input',{type:'checkbox'});
  const builder=h('details',{class:'fy-details'},h('summary',{},'图形化组合条件'),label,ranking,mode,fields,button('添加条件',()=>addClause(),'quiet'),button('添加条件分组',()=>addGroup(fields,2),'quiet'),
    h('label',{},noST,'排除ST'),h('label',{},noHalt,'排除停牌'),button('应用组合',()=>{
     const clauses=pack(fields);
     if(noST.checked)clauses.push('排除ST');if(noHalt.checked)clauses.push('排除停牌');
     setCommand('组合【'+(label.value.trim()||'我的观察')+'】'+mode.value+'：'+[ranking.value,...clauses].join('且'));
    }));
  function editCombination(q,copy){
    const text=q.raw.slice(q.raw.indexOf('：')+1),originalRank=q.rankingRaw||text.split(/并且|而且|同时|且|[，,；;]/).find(c=>parseRankingCommand(c).ok);
    if(!originalRank)return;
    if(![...ranking.options].some(o=>o.value===originalRank))ranking.append(h('option',{value:originalRank},originalRank));
    ranking.value=originalRank;label.value=copy?q.templateName.slice(0,17)+' 副本':q.templateName;
    mode.value=q.raw.slice(q.raw.indexOf('】')+1,q.raw.indexOf('：'));
    fields.replaceChildren();noST.checked=q.filters.some(f=>f.metric==='notST');noHalt.checked=q.filters.some(f=>f.metric==='notHalted');
    if(q.tree){
      for(const child of q.tree.children){
        if(child.op==='leaf')addClause(q.filters[child.index]);
        else addGroup(fields,2,child,q.filters);
      }
    }else for(const f of q.filters)if(f.op!=='exclude')addClause(f);
    builder.open=true;label.focus();
    sharedStatus.textContent='修改后点击「应用组合」和「保存本次条件」。原模板及审计记录继续保留。';
  }
  builder.ontoggle=()=>{if(builder.open&&!fields.children.length)addClause();};
  const form = h('form', {class: 'fy-toolbar', onSubmit: event => {event.preventDefault();submit();}}, input, run);
  const host = h('details', {class: 'fy-details fy-command-selection'}, h('summary', {}, '一句话选股'),
    h('p', {class: 'fy-muted'}, '在已接收候选中排序，可用“且”连接评分、共振、涨幅、换手率、股价、成交额、市值及排除ST/停牌条件。图形化条件可分组、按项数判断或取反。取反后缺失依据仍为未知，排除条件作用于整个组合。'), form, builder,
    h('div', {class: 'fy-inline'}, ...['近5日主力净流入前5的芯片股', '精选评分前3且涨幅小于5%', '共振分前3且评分至少80'].map(example => button(example, () => setCommand(example), 'quiet')),readTemplates,save),sharedStatus,saved, preview, result);
  if(templatesOnly){
    host.replaceChildren(h('summary',{},'共享选股条件模板'),
      note('此处管理研究用选股条件。点击已保存的模板可查看条件，删除后保留历史记录。'),
      input,h('div',{class:'fy-toolbar'},readTemplates,save),sharedStatus,saved,preview);
    if(ctx.signal)globalThis.addEventListener('offline',()=>{
      clearShared();input.value='';preview.replaceChildren();
      sharedStatus.textContent='连接已断开，联网后请重新读取共享模板。';
    },{signal:ctx.signal});
  }else if(ctx.api&&ctx.selectStock)host.append(dailyFilter(ctx));
  let generation = 0, lastQuery = null, history = null, historyAt = 0, frame=null, context=null;
  const alive = () => !ctx.signal?.aborted;
  input.addEventListener('input',invalidateCommand);paintSaved();
  function paint(query) {
    const state = {...(ctx.state || {}), ...(ctx.decisionPools ? {decisionPools: ctx.decisionPools} : {})};
    const value = evaluateSelectionCommand(query, {state, frame, context, flowContext: history, resonanceByCode: ctx.decisionResonance});
    host.dataset.commandStatus = value.status || 'unsupported';
    if (!value.ok) {result.replaceChildren(note(value.error || value.message));return;}
    // selection-command/context 已取得时呈现其覆盖/缺项（字段存在才显），
    // 与候选结果分开，不把上下文覆盖冒充全市场命中。
    const contextRows=[...selectionContextRows(history),...selectionContextRows(context)];
    result.replaceChildren(note(value.message), h('small', {class: 'fy-muted'}, value.scope + ' · 观察结果，执行仍需原门禁'),
      ...contextRows.map(([label,text])=>h('small',{class:'fy-muted'},label+'：'+text)),
      ...value.items.map(row => h('button', {type: 'button', class: 'fy-stock-card fy-command-stock', 'data-code': row.code, 'data-date': value.day,
        onClick: event => ctx.selectStock(row.code, row, event.currentTarget)},
      h('strong', {}, row.name || row.code), h('small', {}, row.code), h('span', {}, row.selectionWhy))));
  }
  async function submit() {
    const query = parseSelectionCommand(input.value), turn = ++generation;
    run.disabled = false;
    lastQuery = query;previewCommand();
    if (!query.ok || query.explicitAllMarket) {paint(query);return;}
    if ((query.metric === 'resonance'||query.filters?.some(filter=>filter.metric==='resonance')) && !ctx.decisionResonance && ctx.loadDecisionCenter) {
      run.disabled = true;result.replaceChildren(note('正在核对同日策略共振…'));
      try {
        await ctx.loadDecisionCenter();
        if (!alive() || turn !== generation)return;
      } catch (error) {
        if (alive() && turn === generation) {paint(query);result.prepend(note('共振回执读取未完成：' + error.message));}return;
      } finally {if (turn === generation) run.disabled = false;}
    }
    if(query.filters?.some(f=>cachedFields[f.metric])){
      context=null;const day=selectionCommandDay(ctx.state);
      if(day){
        run.disabled=true;
        const queryString=new URLSearchParams({view:'conditions',day,financials:query.filters.some(f=>financialMetrics.has(f.metric))?'1':'0'});
        try{const r=await ctx.api('/api/selection-command/context?'+queryString,{signal:ctx.signal});
          if(!alive()||turn!==generation)return;
          if(r.ok&&r.day===day)context=r;
        }catch{if(!alive()||turn!==generation)return;}finally{if(turn===generation)run.disabled=false;}
      }
    }
    if(query.filters?.some(f=>archiveMetrics.has(f.metric))){
      const selected=selectionCommandDay(ctx.state);frame=null;
      if(selected){
        run.disabled=true;
        try{const r=await ctx.api('/api/opportunity-radar?view=market-frame&day='+selected,{signal:ctx.signal});
          if(!alive()||turn!==generation)return;
          if(r.ok&&r.frame?.day===selected)frame=r.frame;
        }catch{if(!alive()||turn!==generation)return;}finally{if(turn===generation)run.disabled=false;}
      }
    }
    if (query.metric !== 'flow') {paint(query);return;}
    const day = selectionCommandDay(ctx.state || {}), now = Date.now();
    if (!day) {paint(query);return;}
    if (history?.day === day && history.days === query.days && now - historyAt < 60000) {paint(query);return;}
    run.disabled = true;result.replaceChildren(note('正在核对已有逐日资金回执…'));
    try {
      const response = await ctx.api('/api/selection-command/context?days=' + query.days, {signal: ctx.signal});
      if (!alive() || turn !== generation) return;
      if (!response?.ok || response.day !== day) throw Error(response?.error || '资金历史交易日与当前候选不一致。');
      history = response;historyAt = Date.now();paint(query);
    } catch (error) {
      if (!alive() || turn !== generation) return;
      history = null;paint(query);result.prepend(note('资金回执读取未完成：' + error.message));
    } finally {if (turn === generation) run.disabled = false;}
  }
  ctx.onState?.(() => {
    const allowed=templateAllowed();
    if(!allowed){
      if(hadTemplatePermission||sharedReady||shared.length||removedTemplates.length||memory.commandTemplates?.length)clearShared();
      save.disabled=true;readTemplates.disabled=true;sharedStatus.textContent='共享模板需要编辑权限。';
    }else if(!templateBusy){save.disabled=false;readTemplates.disabled=false;}
    hadTemplatePermission=allowed;
    if (!lastQuery?.ok || !alive() || run.disabled) return;
    if (history && history.day !== selectionCommandDay(ctx.state || {})) history = null;
    if(!preview.matches?.(':focus-within'))previewCommand();paint(lastQuery);
  });
  ctx.signal?.addEventListener('abort', () => {generation++;clearShared();history = null;save.disabled=true;readTemplates.disabled=true;}, {once: true});
  return host;
}
