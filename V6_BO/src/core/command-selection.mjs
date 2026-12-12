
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
