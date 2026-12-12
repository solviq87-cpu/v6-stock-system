const sampleKlineUrl='/nova/shortline/sample-kline.csv';
// Historical features use bars at or before the observation. Forward labels are
// calculated separately and are never inputs to detection or similarity ranking.
import {settingsAt,blacklistReason} from './settings.mjs';
import {selectSignalWindow} from './signal-window.mjs';
import {analysisSelectors,returnStudy,stressStudies,scopeOptions} from './backtest-analytics.mjs';
import {sampleMatches,isTestSample} from '../sample-quality.mjs';
import {inferEvidence} from './recognize.mjs';
import {addPatternEvidence,parsePatternColumns} from './pattern-evidence.mjs';
import {addIndexEvidence} from './index-evidence.mjs';
import {addPressureRiskFacts} from '../shortline-pressure.mjs';
import {addStockRiskEvidence,riskNumericFields,riskTextFields,selectFrozenRiskPlan,buildChaseRiskResearch} from './stock-risk-evidence.mjs';
import {dictionaryVersion} from '../shortline-factor-dictionary.mjs';
import {buildRulePanel} from '../numeric-factor-model.mjs';

function completeEvidence(input,facts){
  addPatternEvidence(input,facts);
  addIndexEvidence(input,facts);
  addPressureRiskFacts(input.b.pressure,input.b.code,input.asOf,facts);
  addStockRiskEvidence(input,facts);
}
import { emotion, marketAsOf, validate, knownBy, knowledgeCutoff } from './market.mjs';

const HORIZONS = [1, 2, 3, 5, 10];
const DIMENSIONS = ['shape', 'volume', 'turnover', 'indexTrend', 'themeCycle'];
const DIM_NAMES = ['K线形态', '量能', '换手', '全A趋势', '题材周期'];
const SIMILAR_EXTRA = [['position','位置'],['amountState','成交额'],['relativeStrength','相对强弱'],['auctionState','竞价'],['intradayState','盘中结构'],['knownNews','当时已知消息']];
const band=(v,negative=-1,positive=1)=>!Number.isFinite(v)?'缺失':v<negative?'偏弱':v>positive?'偏强':'平稳';
const MISSING = '缺失';
const allTime = '9999-12-31';
const mean = a => a.length ? a.reduce((n, v) => n + v, 0) / a.length : null;
const pct = (x, y) => (x / y - 1) * 100;
const rounded = n => Number.isFinite(n) ? Math.round(n * 10000) / 10000 : null;
const display = (n, unit = '%') => Number.isFinite(n) ? n.toFixed(2) + unit : '—';
const stamp = s => s.length === 10 ? s + ' 15:00' : s;
const ceilingMinute=t=>new Date(Math.ceil(t/60000)*60000+8*36e5).toISOString().slice(0,16).replace('T',' ');
const actualAvailability=b=>b.knownAt!=null?ceilingMinute(Math.max(knowledgeCutoff(b.knownAt),knowledgeCutoff(b.availableAt||b.date))):stamp(b.availableAt||b.date);
// Legacy CSV imports recorded their declared observation date but no server
// receipt. Their OHLCV remains archived until a verifiable receipt is present.
const officialReceipt=(state,b)=>state.scope!=='live'||(b.knownAt!=null&&Number.isFinite(knowledgeCutoff(b.knownAt)));
const cutoff = s => s.length === 10 ? s + ' 23:59' : s;
const uniq = a => [...new Set(a.filter(Boolean))];
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const truth = x => ['1','true','是','有'].includes(String(x).trim().toLowerCase());
const split = s => String(s || '').split(/[|；;、]/).map(v=>v.trim()).filter(Boolean);
const esc = x => String(x ?? '').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const datePattern = /^\d{4}-\d{2}-\d{2}(?: (?:[01]\d|2[0-3]):[0-5]\d)?$/;
const validDate = s => {
  if (!datePattern.test(s)) return false;
  const d = new Date(s.slice(0,10)+'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0,10) === s.slice(0,10);
};
const barKey = b => [b.role||'stock', b.code, b.period || (b.date.length>10?'分时':'日K'), b.date].join('/');
const label = (s,n) => s && s !== MISSING ? n+s : '';
const isBlack = v => v === true || Boolean(v && !['0','false','否','无'].includes(String(v).trim().toLowerCase()));
const HEADER = {日期:'date',时间:'date',代码:'code',标的代码:'code',名称:'name',标的名称:'name',开盘:'open',开盘价:'open',最高:'high',最高价:'high',最低:'low',最低价:'low',收盘:'close',收盘价:'close',成交量:'volume',成交量单位:'volumeUnit',成交额:'amount',换手率:'turnover',全A趋势:'indexTrend',题材:'sector',题材周期:'themeCycle',样本集:'sampleSet',样本来源:'sampleSource',数据来源:'source',黑天鹅:'blackSwan',极端行情:'extreme',周期:'period',数据类型:'role',可用时间:'availableAt'};
export function parseKCsv(csv) {
  if (typeof csv !== 'string' || new TextEncoder().encode(csv).byteLength > 2*1024*1024) throw Error('每次导入上限为 2 MiB');
  csv=csv.replace(/^\uFEFF/,'');
  let fields=[], value='', quote=false, rows=[];
  for(let i=0;i<csv.length;i++){
    const c=csv[i];
    if(c==='"'){
      if(quote && csv[i+1]==='"'){value+='"';i++;} else quote=!quote;
    } else if(c===',' && !quote){fields.push(value.trim());value='';}
    else if((c==='\r' || c==='\n') && !quote){
      if(c==='\r' && csv[i+1]==='\n')i++;
      fields.push(value.trim());if(fields.some(Boolean)) rows.push(fields);fields=[];value='';
    } else value+=c;
  }
  if(quote)throw Error('CSV 引号未闭合');
  fields.push(value.trim());if(fields.some(Boolean))rows.push(fields);
  if(rows.length<2 || rows.length>20001)throw Error('每次需要导入 1 至 20,000 根 K 线');
  const headers=rows.shift().map(k=>HEADER[k]||k);
  if(new Set(headers).size!==headers.length)throw Error('表头列名重复');
  for(const k of ['date','code','open','high','low','close','volume'])if(!headers.includes(k))throw Error('缺少列 '+k);
  return rows.map((r,i)=>{
    const fail=msg=>{throw Error('第 '+(i+2)+' 行：'+msg);};
    if(r.length!==headers.length)fail('列数与表头不一致');
    const p=Object.fromEntries(headers.map((k,i)=>[k,r[i]]));
    const role=({个股:'stock',全A:'index',板块:'sector'})[p.role]||p.role||'stock';
    if(!['stock','index','sector'].includes(role))fail('role 只接受 stock、index、sector');
    if(!validDate(p.date) || (p.availableAt && (!validDate(p.availableAt)||stamp(p.availableAt)<stamp(p.date))))fail('日期或数据可用时间无效');
    if((p.name||'').length>60 || (p.period||'').length>20)fail('名称或周期字段过长');
    if(!p.code || p.code.length>48 || (role==='stock'&&!/^\d{6}$/.test(p.code)))fail('个股代码需为六位数字');
    let b={role,date:p.date,code:p.code,name:p.name||p.code,period:p.period||(p.date.length>10?'分时':'日K'),availableAt:p.availableAt||p.date};
    for(const k of ['open','high','low','close','volume','amount','turnover','lockedRatio','sectorAssists','themeAge','chipPeak','limitUp','limitDown','streak','sealRatio','auctionRatio','auctionAmount','sectorAuctionUpPct','floatCap','listingDays','unlockPct30d','sectorBreakPct',...riskNumericFields]){
      if(p[k]==null || p[k]===''){if(['open','high','low','close','volume'].includes(k))fail(k+' 缺值');continue;}
      const n=Number(String(p[k]).replace(/%$/,''));
      if(!Number.isFinite(n)||n<0||(['open','close','low','high'].includes(k)&&n===0))fail(k+' 数值无效');
      b[k]=n;
    }
    for(const k of ['auctionGap','auctionNetBuy','first15mChange','last30mChange','netActiveBuy']){
      if(p[k]!=null&&p[k]!==''){const n=Number(p[k]);if(!Number.isFinite(n))fail(k+' 数值无效');b[k]=n}
    }
    if(b.high<Math.max(b.open,b.low,b.close)||b.low>Math.min(b.open,b.close)||b.turnover>100||b.lockedRatio>100)fail('价格或百分比范围异常');
    for(const k of ['indexTrend','sector','themeCycle','indexVolume','breadth','resonance','indexLevel','ladder','sectorLeader','blackSwan','risks','selected','events','quality','chipExchange','indexCode','announcementType','regulationStatus','newsStatus','sessionOpen','sessionClose',...riskTextFields]){
      if(p[k]){if(p[k].length>800)fail('字段过长');b[k]=p[k];}
    }
    const classification=({'测试':'test','教学':'test','真实':'real'})[p.sampleSet]||p.sampleSet;
    if(classification && !['real','test'].includes(classification))fail('样本集须为 real 或 test');
    if(p.priceBasis){
      if(!['unadjusted','未复权'].includes(p.priceBasis))fail('价格须使用当日未复权口径');
      b.priceBasis='unadjusted';
    }
    for(const k of ['isST','newsCoverageComplete'])if(p[k]){
      if(!['true','false','1','0','是','否'].includes(p[k]))fail(k+' 布尔值无效');
      b[k]=truth(p[k]);
    }
    for(const k of ['statusKnownAt','nameKnownAt','unlockKnownAt','regulationKnownAt','reportKnownAt','newsPublishedAt','newsKnownAt']){
      if(p[k]){if(!Number.isFinite(knowledgeCutoff(p[k])))fail(k+' 时点无效');b[k]=p[k];}
    }
    if(p.reportDate){if(!validDate(p.reportDate)||p.reportDate.length!==10)fail('财报日期无效');b.reportDate=p.reportDate;}
    for(const k of ['source','sampleSource','extreme','reportSource','newsSource'])if(p[k]){
      if(p[k].length>160)fail(k+' 字段过长');
      b[k]=p[k];
    }
    b.sampleSet=isTestSample({...b,sampleSet:classification})||/^合成教学样本/.test(b.name)?'test':classification||'real';
    b.sampleSource=b.sampleSource||b.source||'CSV 导入';
    return Object.assign(b,parsePatternColumns(p));
  });
}

export function backtestAction(state,action,payload={}){
  if(action==='k:import'){
    const incoming=parseKCsv(payload.csv);
    if(state.scope==='live' && incoming.some(isTestSample))throw Error('教学数据或测试行情请导入演示库，正式行情库使用真实样本');
    const firstReceipt=Date.now();
    for(const b of incoming){
      if(state.scope==='live'){
        if(knowledgeCutoff(stamp(b.date))>firstReceipt)throw Error('正式库不能导入尚未结束的 K 线');
        b.knownAt=firstReceipt;
      }
      if(!b.priceBasis && payload.priceBasis==='unadjusted')b.priceBasis='unadjusted';
    }
    if(state.scope==='demo')for(const b of incoming)b.sampleSet='test';
    const allowed=new Set((state.catalog||[]).flatMap(c=>c.factors.map((_,i)=>c.id+':'+i)));
    for(const b of incoming)if(split(b.selected).some(x=>!allowed.has(x)))throw Error('包含未知因子编号：'+b.code+' '+b.date);
    const storageKey=b=>(state.scope==='live'?(isTestSample(b)?'test/':'real/'):'')+barKey(b);
    const existing=new Map((state.bars||[]).map(b=>[storageKey(b),b]));
    let count=0;
    for(const b of incoming){
      const id=storageKey(b), prev=existing.get(id);
      if(prev){
        // Old CSV rows predate source and sample classifications. Retain their
        // exact stored identity when the same original file is imported again.
        const normalized={...prev,sampleSet:prev.sampleSet||(isTestSample(prev)?'test':'real'),sampleSource:prev.sampleSource||prev.source||'CSV 导入'};
        const legacy=state.scope==='live'&&!officialReceipt(state,prev);
        if(legacy&&b.priceBasis==='unadjusted'&&prev.priceBasis==null)normalized.priceBasis='unadjusted';
        if(Object.keys({...normalized,...b}).some(k=>k!=='knownAt' && JSON.stringify(normalized[k])!==JSON.stringify(b[k])))throw Error('同一时点数据冲突：'+b.code+' '+b.date+'；原始行情已保留');
        if(legacy)existing.set(id,{...normalized,knownAt:firstReceipt});
      } else {existing.set(id,b);count++;}
    }
    if(existing.size>50000)throw Error('当前研究库上限为 50,000 根 K 线');
    state.bars=[...existing.values()];
    return {count,duplicates:incoming.length-count};
  }
  if(action==='k:correct'){
    if(state.scope==='live'&&payload.sampleSet==='test')throw Error('测试时序仅供预览');
    const b=(state.bars||[]).find(b=>(state.scope!=='live'||!isTestSample(b))&&barKey(b)===payload.id && (!b.role||b.role==='stock'));
    if(!b)throw Error('找不到原始 K 线');
    const strategy=String(payload.strategy||'').trim(), reason=String(payload.reason||'').trim();
    if(!reason || reason.length>500 || strategy.length>60)throw Error('请填写 1–500 字修正依据');
    if(!['撤销信号','更正信号','补记信号'].includes(payload.mode))throw Error('修正类型无效');
    if(payload.mode!=='撤销信号' && !strategy)throw Error('请选择更正后的战法');
    // The server assigns knowledge time. Retroactive annotations cannot appear
    // in an earlier as-of query or in the causal training view.
    const now=ceilingMinute(Date.now());
    if(strategy && ![...(state.catalog||[]).filter(c=>c.kind==='strategy').map(c=>c.name),'放量突破观察','缩量回踩观察','低位承接观察','放量加速观察','高位兑现观察'].includes(strategy))throw Error('请选择已定义的战法或技术形态');
    const entry={id:payload.id,date:b.date,mode:payload.mode,strategy,reason,recordedAt:now};
    (state.corrections||=[]).push(entry);return entry;
  }
  throw Error('未知 K 线操作');
}

function groups(bars){
  const map=new Map();
  for(const b of bars){
    const key=[b.role||'stock',b.code,b.period||(b.date.length>10?'分时':'日K')].join('/');
    if(!map.has(key))map.set(key,[]);map.get(key).push(b);
  }
  for(const arr of map.values())arr.sort((a,b)=>compare(a.date,b.date));
  return map;
}
// Sorted original series lookup: avoid scanning a full leader archive for
// every historical observation. Keep all same-date versions for conflict checks.
function researchRowsAt(series,date){
  if(!Array.isArray(series)||typeof date!=='string')return [];
  let lo=0,hi=series.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(series[mid].date<date)lo=mid+1;else hi=mid;}
  const out=[];
  for(let i=lo;i<series.length&&series[i].date===date;i++)out.push(series[i]);
  return out;
}
// Bounded daily research lookup. Build once per historical traversal and
// retain all visible same-day versions, including different period aliases.
function researchBenchmarkMaps(bars){
  const codes=new Map(),sectors=new Map();
  for(const r of bars){
    if(!['index','sector'].includes(r.role)||typeof r.date!=='string'||r.date.length!==10)continue;
    const key=r.role+'/'+r.code;
    if(!codes.has(key))codes.set(key,[]);codes.get(key).push(r);
    if(r.role==='sector'){
      const label=r.sector||r.code;
      if(!sectors.has(label))sectors.set(label,[]);sectors.get(label).push(r);
    }
  }
  for(const map of [codes,sectors])for(const arr of map.values())arr.sort((a,b)=>compare(a.date,b.date));
  function window(series,date,point){
    if(!Array.isArray(series))return [];
    let lo=0,hi=series.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(series[mid].date<=date)lo=mid+1;else hi=mid;}
    const out=[],days=new Set();
    // More than 240 inspected rows is an ambiguous bounded input, not
    // permission to silently select a subset of conflicting revisions.
    let inspected=0;
    for(let i=lo-1;i>=0;i--){
      const r=series[i];
      if(!days.has(r.date)&&days.size>=60)break;
      days.add(r.date);
      if(++inspected>240)return null;
      if(knownBy(r,point))out.push(r);
    }
    return out;
  }
  return (b,point)=>{
    if(typeof b.date!=='string'||b.date.length!==10)return {};
    const sector=window(sectors.get(b.sector),b.date,point);
    let sectorRows=[];
    if(sector){
      const identities=[...new Set(sector.filter(r=>r.date===b.date).map(r=>r.code))];
      if(identities.length===1){
        const sameCode=window(codes.get('sector/'+identities[0]),b.date,point);
        if(sameCode)sectorRows=[...new Set([...sector,...sameCode])];
      }
    }
    const indexRows=b.indexCode?window(codes.get('index/'+b.indexCode),b.date,point)||[]:[];
    return {sectorRows,indexRows};
  };
}
function extract(b,history,ctx,settings={}){
  history=history.slice(-20);
  const prev=history.at(-1), closes=history.map(v=>v.close), prices=[...closes,b.close];
  const ma=n=>Number.isFinite(b.close)&&prices.length>=n ? mean(prices.slice(-n)) : null;
  const ma5=ma(5), ma10=ma(10), ma20=ma(20);
  const range=b.high-b.low, body=b.close-b.open, change=prev ? pct(b.close,prev.close):null;
  const prevVol=history.length>=5?mean(history.slice(-5).map(x=>x.volume)):null;
  const vr=Number.isFinite(b.volume)&&prevVol>0?b.volume/prevVol:null;
  const turn=b.turnover == null?MISSING:b.turnover<(settings.turnoverMin??2)?'低换手':b.turnover>(settings.turnoverMax??20)?'巨量换手':'健康换手';
  const shape=![b.open,b.close,b.high,b.low].every(Number.isFinite)?MISSING:prev && b.low>prev.high?'跳空高开':prev && b.high<prev.low?'跳空低开':!range||Math.abs(body)<=range*.1?'十字星':b.high-Math.max(b.open,b.close)>range*.55?'长上影':Math.min(b.open,b.close)-b.low>range*.55?'长下影':Math.abs(pct(b.close,b.open))>=3?(body>0?'大阳线':'大阴线'):(body>=0?'小阳线':'小阴线');
  const max20=history.length>=20?Math.max(...history.map(x=>x.high)):null, min20=history.length>=20?Math.min(...history.map(x=>x.low)):null;
  const zone = Number.isFinite(b.close) && max20!=null && max20!==min20?(b.close-min20)/(max20-min20):null;
  const structure=max20==null||![b.close,b.low].every(Number.isFinite)?MISSING:b.close>max20?'突破':b.close<min20?'破位':ma10 && b.low<=ma10*1.01 && b.close>=ma10?'回踩':max20/min20<1.12?'横盘箱体':'区间整理';
  const volume=vr==null?MISSING:vr>=2.5?'爆量':vr>=1.3?'放量':vr<=.75?'缩量':'平量';
  const vseq=history.slice(-2).concat(b).map(i=>i.volume);
  const amounts=history.slice(-5).map(i=>i.amount),amountMean=amounts.length===5&&amounts.every(Number.isFinite)?mean(amounts):null;
  const amountRatio=Number.isFinite(b.amount)&&amountMean>0?b.amount/amountMean:null;
  const indexChange=Number.isFinite(ctx.indexChange)?ctx.indexChange:null;
  const time=stamp(b.date).slice(11,16),intraday=[];
  if(time>='09:45'&&Number.isFinite(b.first15mChange))intraday.push('早盘'+band(b.first15mChange));
  if(time>='15:00'&&Number.isFinite(b.last30mChange))intraday.push('尾盘'+band(b.last30mChange));
  return {shape,position:zone==null?MISSING:zone<.33?'低位':zone>.67?'高位':'中位',volume,turnover:turn,indexTrend:b.indexTrend||ctx.indexTrend||MISSING,themeCycle:b.themeCycle||ctx.themeCycle||MISSING,maState:ma20==null?MISSING:ma5>ma10&&ma10>ma20?'多头排列':ma5<ma10&&ma10<ma20?'空头排列':'缠绕震荡',ma5,ma10,ma20,
    amountState:amountRatio==null?MISSING:amountRatio>=1.3?'放额':amountRatio<=.75?'缩额':'平额',relativeStrength:change!=null&&indexChange!=null?band(change-indexChange):MISSING,
    auctionState:time>='09:25'?band(b.auctionGap):MISSING,intradayState:intraday.join(' / ')||MISSING,knownNews:[b.announcementType,b.newsStatus].filter(Boolean).join(' / ')||MISSING,
    d5:ma5?rounded(pct(b.close,ma5)):null,d10:ma10?rounded(pct(b.close,ma10)):null,d20:ma20?rounded(pct(b.close,ma20)):null,
    structure,ratio:rounded(vr),change:rounded(change),relation:prev&&[b.close,b.volume,prev.close,prev.volume].every(Number.isFinite)?'价'+(b.close>=prev.close?'涨':'跌')+'量'+(b.volume>=prev.volume?'增':'缩'):MISSING,
    volumeRun:vseq.length<3||!vseq.every(Number.isFinite)?MISSING:vseq[0]<vseq[1]&&vseq[1]<vseq[2]?'持续放量':vseq[0]>vseq[1]&&vseq[1]>vseq[2]?'持续缩量':'交替',
    indexVolume:b.indexVolume||ctx.indexVolume||MISSING,breadth:b.breadth||ctx.breadth||MISSING,resonance:b.resonance||ctx.resonance||MISSING,indexLevel:b.indexLevel||ctx.indexLevel||MISSING,
    sectorAssists:b.sectorAssists??ctx.sectorAssists??null,themeAge:b.themeAge??ctx.themeAge??null,ladder:b.ladder||ctx.ladder||MISSING,sectorLeader:b.sectorLeader||ctx.sectorLeader||MISSING,
    chipPeak:b.chipPeak??null,lockedRatio:b.lockedRatio??null,chipExchange:b.chipExchange||MISSING};
}
function classify(f,b,catalog,ids=new Set(),settings={}){
  const matched=ids.size?catalog.filter(c=>c.kind==='strategy'&&c.factors.length&&c.factors.every((_,i)=>ids.has(c.id+':'+i))).map(c=>c.name):[];
  if(matched.length)return {strategy:matched[0],strategies:matched,type:'确认信号'};
  // These are partial technical setups, never full discretionary strategy matches.
  let setup='',type='试错信号';
  if(f.structure==='突破'&&f.ratio>=(settings.breakoutVolumeRatio??1.3)){setup='放量突破观察';type='确认信号';}
  else if(f.structure==='回踩' && f.maState==='多头排列' && f.volume==='缩量')setup='缩量回踩观察';
  else if(f.shape==='长下影' && f.position==='低位' && f.ratio>=1)setup='低位承接观察';
  else if(f.shape==='大阳线' && f.ratio>=2 && f.maState==='多头排列'){setup='放量加速观察';type='加速信号';}
  else if(f.shape==='长上影' && f.position==='高位' && f.ratio>=1.5){setup='高位兑现观察';type='兑现信号';}
  return {strategy:setup,strategies:setup?[setup]:[],type};
}
function dailyGroups(series){
  const sessions=[], indices=new Map();
  for(const b of series){
    const day=b.date.slice(0,10);
    let s=sessions.at(-1);
    if(s?.day!==day){s={day,open:b.open,close:b.close,high:b.high,low:b.low,events:new Set(),available:actualAvailability(b),black:false};indices.set(day,sessions.length);sessions.push(s);}
    s.fullOpen ??= b.date.length===10 || truth(b.sessionOpen) || ['09:30','09:31'].includes(b.date.slice(11));
    s.fullClose ||= b.date.length===10 || truth(b.sessionClose) || b.date.endsWith('15:00');
    s.limitUp=b.limitUp ?? s.limitUp;s.limitDown=b.limitDown ?? s.limitDown;
    s.close=b.close;s.high=Math.max(s.high,b.high);s.low=Math.min(s.low,b.low);
    s.black ||= isBlack(b.blackSwan)||sampleMatches(b,'blackSwan');
    s.test ||= isTestSample(b);
    s.extreme ||= sampleMatches(b,'extreme');s.available=[s.available,actualAvailability(b)].sort().at(-1);
    split(b.events).forEach(e=>s.events.add(e));

  }
  sessions.forEach((today,i)=>{
    const yesterday=sessions[i-1],prior=sessions[i-2];
    if(today.limitUp>0 && today.close===today.limitUp)today.events.add('封板');
    if(today.limitUp>0 && today.high===today.limitUp && today.close<today.limitUp)today.events.add('炸板');
    if(yesterday?.limitUp>0 && yesterday.close===yesterday.limitUp && today.limitUp>0 && today.close<today.limitUp)today.events.add('断板');
    if(prior?.limitUp>0 && prior.close===prior.limitUp && yesterday.events.has('断板') && today.events.has('封板') && today.close>yesterday.high)today.events.add('反包');
    if(yesterday?.limitUp>0 && yesterday.close===yesterday.limitUp && today.limitDown>0 && today.open===today.limitDown && today.close===today.limitDown)today.events.add('核按钮');
  });
  return {sessions,indices};
}
function labels(days,b,until,decisionAt=stamp(b.date)){
  const i=days.indices.get(b.date.slice(0,10)), result={};
  for(const h of HORIZONS){
    const segment=days.sessions.slice(i+1,i+h+1), first=segment[0],last=segment.at(-1);
    // End-of-day labels are unavailable during an incomplete intraday session.
    if(segment.length!==h || first.day+' 09:30'<=decisionAt || stamp(last.day)>until || segment.some(s=>s.available>until || !s.fullClose) || !first.fullOpen || first.high===first.low){
      result[h]=null;continue;
    }
    result[h]={close:rounded(pct(last.close,first.open)),high:rounded(pct(Math.max(...segment.map(x=>x.high)),first.open)),low:rounded(pct(Math.min(...segment.map(x=>x.low)),first.open)),
      entry:first.day,end:last.day, availableAt:[stamp(last.day),...segment.map(s=>s.available)].sort().at(-1),events:uniq(segment.flatMap(x=>[...x.events])),blackSwan:segment.some(s=>s.black),extreme:segment.some(s=>s.extreme),sampleSet:segment.some(s=>s.test)?'test':'real'};
  }
  return result;
}
function contextMaps(state,by){
  const indices=new Map(),sectors=new Map(),market=new Map(),versions=[...(state.marketHistory||[]),...(state.market||[])];
  for(const day of versions){
    if(!market.has(day.date))market.set(day.date,[]);market.get(day.date).push(day);
  }
  for(const series of by.values()){
    if(!['sector','index'].includes(series[0].role))continue;
    for(let i=0;i<series.length;i++){
      const b=series[i],point=stamp(b.date), period=b.period||'日K';
      if(!knownBy(b,point))continue;
      const prior=[];
      for(let j=i-1;j>=0&&prior.length<20;j--)if(knownBy(series[j],point))prior.push(series[j]);
      prior.reverse();
      const f=extract(b,prior,{});
      const info={...b,change:f.change,derivedMA:f.maState};
      if(b.role==='index'){
        if(!b.indexTrend && f.ma20!=null)info.indexTrend=f.maState==='多头排列'?'多头':f.maState==='空头排列'?'空头':'震荡';
        if(!b.indexVolume && f.ratio!=null && f.change!=null)info.indexVolume=(f.ratio>=1.3?'放量':f.ratio<=.75?'缩量':'平量')+(f.change>=0?'上涨':'下跌');
        const k=period+'/'+b.date;
        if(!indices.has(k))indices.set(k,[]);indices.get(k).push(info);
      }else sectors.set([b.sector||b.code,period,b.date].join('/'),info);
    }
  }
  return {indices,sectors,market,versions};
}
function intradayGroups(bars){
  const bySession=new Map();
  for(const row of bars){
    if(row.date.length<=10 || row.role==='index')continue;
    const key=[row.date.slice(0,10),row.role||'stock',row.role==='sector'?(row.sector||row.code):row.code].join('/');
    if(!bySession.has(key))bySession.set(key,[]);
    bySession.get(key).push(row);
    if((row.role||'stock')==='stock' && row.sector){
      const peers=row.date.slice(0,10)+'/peers/'+row.sector;
      if(!bySession.has(peers))bySession.set(peers,[]);
      bySession.get(peers).push(row);
    }
  }
  return bySession;
}
function sessionRows(bySession,b){
  const day=b.date.slice(0,10);
  const stocks=bySession.get(day+'/stock/'+b.code)||[];
  const sector=bySession.get(day+'/sector/'+b.sector)||[];
  const peers=(bySession.get(day+'/peers/'+b.sector)||[]).filter(r=>r.code!==b.code);
  return [...stocks,...sector,...peers];
}
function decisionMarket(rows,day,point){
  const recent=rows.slice(-4);
  const prior=recent.findLast(r=>r.date<day);
  const previousStage=prior?emotion(rows,prior.date,point).stage:'未判定';
  return {stage:emotion(recent,day,point).stage,
    series:recent.map(r=>r===prior?{...r,stage:previousStage}:r)};
}
function planAt(plans,code,day,decision){
  return selectFrozenRiskPlan(plans,code,day,knowledgeCutoff(decision));
}
function newsAt(row,at){
  if(!row.announcementType&&!row.newsStatus)return row;
  const published=knowledgeCutoff(row.newsPublishedAt),received=knowledgeCutoff(row.newsKnownAt),point=knowledgeCutoff(at);
  const visible=typeof row.newsSource==='string'&&row.newsSource.trim()&&Number.isFinite(published)&&Number.isFinite(received)&&
    published<=received&&received<=point && new Date(published+8*36e5).toISOString().slice(0,10)===row.date.slice(0,10);
  const b={...row};
  if(!visible)delete b.announcementType;
  if(!visible||row.newsCoverageComplete!==true)delete b.newsStatus;
  return b;
}
// Partition the source records before assembling history, context, outcome
// sessions, archived decisions or cooldown. The symbol is a local view marker,
// never a client-controlled archive property. The isolated demo keeps its
// legacy unmarked fixtures and native sample identities.
const researchPartition=Symbol('backtest sample partition');
function purposeArchive(state,requested=state[researchPartition]||'real'){
  if(state.scope!=='live'||state[researchPartition]===requested)return state;
  const wantTest=requested==='test',matches=r=>isTestSample(r)===wantTest;
  const slice={...state,[researchPartition]:requested};
  for(const field of ['bars','market','marketHistory','plans','trades','corrections','pressureHistory'])
    slice[field]=(state[field]||[]).filter(matches);
  slice.checks=(state.checks||[]).filter(c=>(isTestSample(c)||isTestSample(c.capture))===wantTest);
  const obs=state.v6Observation;
  slice.v6Observation=obs&&(isTestSample(obs)||isTestSample(obs.stock))===wantTest?
    {...obs,minuteBars:(obs.minuteBars||[]).filter(matches)}:null;
  return slice;
}
export function observations(state,asOf,options={}){
  state=purposeArchive(state,options.sampleSet);
  const until=cutoff(asOf), raw=(state.bars||[]).filter(b=>officialReceipt(state,b)&&stamp(b.date)<=until&&knownBy(b,until)), by=groups(raw), context=contextMaps(state,by), result=[];
  const archived=new Map(),stages=new Map(),minutes=intradayGroups(raw),benchmarks=researchBenchmarkMaps(raw);
  for(const check of state.checks||[]){
    if(!check.capture||!check.createdAt||!check.matches?.length)continue;
    const registered=new Date(check.createdAt).getTime();
    if(!Number.isFinite(registered))continue;
    const registeredAt=ceilingMinute(registered);
    const time=[registeredAt,check.asOf].sort().at(-1);
    const key=check.code+'/'+check.date;
    if(time<=until&&(!archived.has(key)||archived.get(key).time>time))archived.set(key,{check,time});
  }
  const edits=new Map();
  for(const c of state.corrections||[])if(c.recordedAt<=until && (!options.causal||c.recordedAt<=stamp(c.date)) &&
    (!edits.has(c.id)||c.recordedAt>=edits.get(c.id).recordedAt))edits.set(c.id,c);
  for(const series of by.values()){
    if((series[0].role && series[0].role!=='stock') || (options.code && series[0].code!==options.code))continue;
    const days=dailyGroups(series);
    for(let i=0;i<series.length;i++){
      const point=stamp(series[i].date), b=newsAt(series[i],point);
      const frozen=b.date.length===10&&!knownBy(b,point)&&archived.get(b.code+'/'+b.date);
      if(frozen){
        const {check,time}=frozen;
        const visibleBar=knownBy(b,time)?b:{};
        const repeated=new Set((check.suppressedStrategies||[]).map(r=>r.strategy));
        const matches=check.matches.filter(name=>!repeated.has(name));
        if(!matches.length&&!options.all)continue;
        const type=check.position>0?'确认信号':'受限观察';
        result.push({id:barKey(b),date:b.date,decisionAt:time,code:b.code,name:check.name,period:b.period||(b.date.length>10?'分时':'日K'),sector:check.theme||MISSING,
          sampleSet:isTestSample(check)||isTestSample(visibleBar)?'test':'real',sampleSource:check.sampleSource||visibleBar.sampleSource||visibleBar.source||'冻结校验',originalKnownAt:visibleBar.knownAt??null,extreme:sampleMatches(check,'extreme')||sampleMatches(visibleBar,'extreme'),factors:check.factors||[],features:check.capture.features,context:check.capture.context,strategy:matches[0]||'',strategies:matches,type,originalStrategy:check.matches[0],originalType:type,
          risks:check.risks,gate:{status:check.status,position:check.position,eligible:check.eligible},blackSwan:isBlack(check.blackSwan)||isBlack(visibleBar.blackSwan)||sampleMatches(visibleBar,'blackSwan'),quality:check.quality||visibleBar.quality||'标准样本',outcomes:labels(days,b,until,time),edit:null});
        continue;
      }
      if(!knownBy(b,point))continue;
      const day=b.date.slice(0,10),period=b.period||'日K';
      const market=marketAsOf({market:context.market.get(day)||[]},day,point).at(-1)||{};
      const indices=context.indices.get(period+'/'+b.date)||[];
      const index=indices.find(x=>x.code===b.indexCode)||(indices.length===1?indices[0]:{});
      const sector=context.sectors.get([b.sector||'',period,b.date].join('/'))||{};
      const ctx={indexTrend:index.indexTrend||market.trend,indexVolume:index.indexVolume||market.volume,indexLevel:index.indexLevel||market.indexPosition,breadth:market.breadth||index.breadth,...sector,indexChange:index.change??market.indexChange};
      if(!ctx.resonance && Number.isFinite(index.change) && Number.isFinite(sector.change)){
        if(index.change>0 && sector.change>0)ctx.resonance='题材指数共振';
        if(index.change<0 && sector.change>0)ctx.resonance='题材独立背离';
      }
      const history=[];
      for(let j=i-1;j>=0&&history.length<60;j--)if(knownBy(series[j],point))history.push(series[j]);
      history.reverse();
      const settings=settingsAt(state,point);
      const features=extract(b,history,ctx,settings);
      if(!stages.has(point))stages.set(point,decisionMarket(marketAsOf({market:context.versions},day,point),day,point));
      const {stage,series:marketSeries}=stages.get(point);
      const inferred=inferEvidence(b,history,features,market,stage,sector,state.catalog||[],settings);
      const frozenPlan=planAt(state.plans,b.code,day,point+':00');
      const leaderSeries=by.get(['stock',b.sectorLeader,period].join('/'))||[];
      features.chaseRiskResearch=buildChaseRiskResearch({b,history,market,sector,asOf:point,plan:frozenPlan,
        currentRows:researchRowsAt(series,b.date),...benchmarks(b,point),
        leaderRows:[...researchRowsAt(leaderSeries,history.at(-1)?.date),...researchRowsAt(leaderSeries,b.date)]});
      completeEvidence({b:{...b,frozenPlan},history,f:features,market,stage,sector,catalog:state.catalog||[],intraday:sessionRows(minutes,b),marketSeries,asOf:point},inferred.facts);
      const keys=new Set([...inferred.facts].filter(([,v])=>v.pass).map(([k])=>k));
      let {strategy,strategies,type}=classify(features,b,state.catalog||[],keys,settings);
      const complete=(state.catalog||[]).some(c=>c.kind==='strategy'&&c.name===strategy);
      const originalStrategy=strategy, originalType=type;
      const id=barKey(b), edit=edits.get(id);
      let gate=null;
      if(strategy && complete && b.date.length>10){gate={status:'盘中仅观察，收盘后校验',position:0,eligible:[],risks:['日线盘面尚未确认']};}
      if(strategy && complete && b.date.length===10){
        const trades=(state.trades||[]).filter(t=>!t.createdAt||new Date(Date.parse(t.createdAt)+8*36e5).toISOString().slice(0,16).replace('T',' ')<=point);
        gate=validate({...state,trades},{date:day,code:b.code,name:b.name,selected:[...keys],theme:b.sector||'',mainline:inferred.main,strongSector:inferred.strong},{skipPrediction:true,asOf:point,stockEvidence:b});
      }
      const blocked=strategy && blacklistReason(settings,{...b,asOf:point});
      if(blocked)gate={status:'黑名单过滤',position:0,eligible:[],risks:uniq([...(gate?.risks||[]),blocked])};
      if(gate && (gate.position<=0 || !gate.eligible?.length))type='受限观察';
      if(edit && (!options.causal || edit.recordedAt<=point)){
        strategy=edit.mode==='撤销信号'?'':edit.strategy;strategies=strategy?[strategy]:[];type='人工标注';
      }
      if(!strategy && !options.all)continue;
      const risks=[...split(b.risks),...(gate?.risks||[])];
      for(const c of state.catalog||[])if(c.kind==='avoid'&&c.factors.some((_,j)=>keys.has(c.id+':'+j)))risks.push(c.name);
      if(features.turnover==='巨量换手')risks.push('换手异常');
      if(features.themeCycle==='退潮')risks.push('题材退潮');
      const isX=isBlack(b.blackSwan)||sampleMatches(b,'blackSwan');
      const extreme=sampleMatches(b,'extreme')||b.quality==='不可复制';
      const factorNames=(state.catalog||[]).flatMap(c=>c.factors.filter((_,j)=>keys.has(c.id+':'+j)));
      result.push({id,date:b.date,decisionAt:point,code:b.code,name:b.name,period:b.period||(b.date.length>10?'分时':'日K'),sector:b.sector||MISSING,strategy,strategies,type,originalStrategy,originalType,features,context:{indexClose:index.close??null,indexChange:index.change??null,sectorClose:sector.close??null,sectorChange:sector.change??null},gate:gate?{status:gate.status,position:gate.position,eligible:gate.eligible}:null,risks:uniq(risks),factors:uniq(factorNames),blackSwan:isX,extreme,sampleSet:isTestSample(b)?'test':'real',sampleSource:b.sampleSource||b.source||'历史行情',originalKnownAt:b.originalKnownAt??b.knownAt??null,quality:isX?'黑天鹅':extreme?'极端行情':'标准样本',outcomes:labels(days,b,until),edit:edit && (!options.causal||edit.recordedAt<=point)?edit:null});
    }
  }
  return canonicalRows(state,result,by,options).sort((a,b)=>compare(b.date,a.date)||compare(a.code,b.code));
}
function canonicalRows(state,rows,by,options){
  const timelines=new Map(), output=[];
  for(const row of rows.sort((a,b)=>compare(a.decisionAt||stamp(a.date),b.decisionAt||stamp(b.date))||compare(a.id,b.id))){
    const key=['stock',row.code,row.period||'日K'].join('/');
    if(!row.strategy){if(options.all)output.push(row);continue;}
    if(!timelines.has(key)){
      const series=by.get(key);
      if(!series)continue;
      timelines.set(key,{series,index:new Map(series.map((b,i)=>[b.date,i])),accepted:new Map(),watched:new Map()});
    }
    const {series,index,accepted,watched}=timelines.get(key);
    const point=row.decisionAt||stamp(row.date),width=settingsAt(state,point).debounceBars;
    const allowed=row.gate?.eligible;
    const tradable=row.type!=='受限观察';
    const names=tradable&&Array.isArray(allowed)?row.strategies.filter(s=>allowed.includes(s)):row.strategies;
    const {keep,suppressed}=selectSignalWindow(names,index.get(row.date),series,tradable?accepted:watched,point,width,knownBy);
    if(!keep.length&&!options.all)continue;
    const gate=row.gate&&tradable?{...row.gate,eligible:keep,
      ...(keep.length?{}:{position:0,status:'重复信号，暂缓开仓'})}:row.gate;
    output.push({...row,gate,strategy:keep[0]||'',strategies:keep,suppressedStrategies:suppressed,debounceBars:width});
  }
  return output;
}
export function applyLiveSignalWindow(state,result,at){
  state=purposeArchive(state,'real');
  if(!result?.matches?.length||!result.eligible?.length||result.position<=0)return result;
  const code=result.code,day=result.date,width=settingsAt(state,at).debounceBars;
  const series=(state.bars||[]).filter(b=>(!b.role||b.role==='stock')&&b.code===code && b.date.length===10 &&
    b.date<=day && officialReceipt(state,b) && knownBy(b,at)).sort((a,b)=>compare(a.date,b.date));
  const index=new Map(series.map((b,i)=>[b.date,i]));
  if(!index.has(day))return result;
  // Only earlier official observations can consume the current slot. Reopening
  // or saving the same day's form again keeps its identity and original result.
  const until=ceilingMinute(knowledgeCutoff(at));
  const recentDays=new Set(series.slice(-width).map(b=>b.date));
  const prior=observations(state,until,{causal:true,code}).filter(r=>r.date<day && recentDays.has(r.date) &&
    (r.period||'日K')==='日K' && r.type!=='受限观察' && knowledgeCutoff(r.decisionAt||stamp(r.date))<=knowledgeCutoff(at));
  const accepted=new Map();
  for(const row of prior.reverse())for(const name of row.strategies)accepted.set(name,index.get(row.date));
  const {keep,suppressed}=selectSignalWindow(result.eligible,index.get(day),series,accepted,at,width,knownBy);
  if(!suppressed.length)return result;
  const reason='重复信号 · '+suppressed.map(s=>s.strategy+' 首次 '+s.first+'，已过 '+s.barsSince+'/'+s.window+' 根 K 线').join('、');
  return {...result,eligible:keep,risks:uniq([...(result.risks||[]),reason]),suppressedStrategies:suppressed,debounceBars:width,
    ...(keep.length?{}:{position:0,status:'重复信号，暂缓开仓'})};
}

export function deriveCheckInput(state,input){
 state=purposeArchive(state,'real');
 const code=String(input.code||''),date=String(input.date||'');
 if(!/^\d{6}$/.test(code)||!validDate(date)||date.length!==10)throw Error('请选择六位标的代码和有效交易日');
 const obs=state.v6Observation||{},current=obs.code===code&&obs.day===date;
 const wall=String(obs.observedAt||'').replace('T',' ').slice(0,16);
 const asOf=current&&obs.latestClosed===true&&validDate(wall)&&wall>=stamp(date)?wall:stamp(date);
 const point=current&&obs.latestClosed===true&&wall===asOf&&Number.isFinite(obs.observedAtMs)?obs.observedAtMs:asOf;
 const raw=(state.bars||[]).filter(b=>b.date.length===10&&b.date<=date&&officialReceipt(state,b)&&knownBy(b,point));
 const stocks=raw.filter(b=>(!b.role||b.role==='stock')&&b.code===code).sort((a,b)=>compare(a.date,b.date));
 const history=stocks.filter(b=>b.date<date).slice(-60),bar=stocks.find(b=>b.date===date);
 const marketRows=marketAsOf(state,date,point),market=marketRows.find(r=>r.date===date)||{},{stage,series:marketSeries}=decisionMarket(marketRows,date,point);
 const stock=current&&obs.latestClosed&&wall<=asOf&&obs.stock?.code===code?obs.stock:{};
 const b=newsAt({...bar,date,code,name:bar?.name||stock.name||code},point);
 for(const [key,value] of Object.entries({close:stock.price,turnover:stock.turnover,sector:stock.theme||stock.sector,amount:stock.amount,sectorAssists:stock.sectorAssists,sectorLeader:stock.sectorLeader,ladder:stock.ladder,ladderComplete:stock.ladderComplete,announcements:stock.announcements,pressure:stock.pressure,firstSealTime:stock.firstSealTime,auctionGap:stock.auctionGap,breakCount:stock.breakCount,resonance:stock.resonance,limitUp:stock.limitUp,streak:stock.consecutiveLimits,sealRatio:stock.sealRatio})){
  if(value!=null&&b[key]==null)b[key]=value;
 }
 const sectorRows=raw.filter(r=>r.role==='sector'&&b.sector&&(r.sector||r.code)===b.sector).sort((a,b)=>compare(a.date,b.date));
 const sector=sectorRows.at(-1)?.date===date?{...sectorRows.at(-1)}:{};
 if(sector.close&&sectorRows.length>=2)sector.change=pct(sector.close,sectorRows.at(-2).close);
 if(Number.isFinite(stock.sectorChange))sector.change=stock.sectorChange;
 const settings=settingsAt(state,point);
 const f=extract(b,history.slice(-20),{...sector,indexTrend:market.trend,themeCycle:sector.themeCycle,indexChange:market.indexChange},settings);
 const {facts,main,strong}=inferEvidence(b,history,f,market,stage,sector,state.catalog,settings);
 const seconds=typeof point==='number'?new Date(point+8*36e5).toISOString().slice(0,19).replace('T',' '):asOf+':00';
 b.frozenPlan=planAt(state.plans,code,date,seconds);
  f.chaseRiskResearch=buildChaseRiskResearch({b,history,market,sector,asOf:point,
    currentRows:stocks.filter(r=>r.date===date),...researchBenchmarkMaps(raw)(b,point),
    leaderRows:raw.filter(r=>(!r.role||r.role==='stock')&&r.code===b.sectorLeader)});
 const minutes=[...(state.bars||[]),...(current?obs.minuteBars||[]:[])].filter(r=>officialReceipt(state,r) && r.date.length>10 && r.date.slice(0,10)===date &&
   (r.role==='sector'?(r.sector||r.code)===b.sector:(!r.role||r.role==='stock')&&(r.code===code||b.sector&&r.sector===b.sector)));
 completeEvidence({b,history,f,market,stage,sector,catalog:state.catalog,intraday:minutes,marketSeries,asOf:point},facts);
 // Derived upstream only from the trusted V6 close snapshot, never the submitted check request.
 for(const key of stock.selected||[]){if(!facts.has(key))facts.set(key,{pass:true,source:'V6 同期收盘池与梯队记录'})}
 const selected=[...facts].filter(([,fact])=>fact.pass).map(([k])=>k);
 const candidates=[],evidence=[],missing=[];
 for(const item of state.catalog){
  const gaps=[],failed=[],hits=[];
  item.factors.forEach((name,i)=>{const fact=facts.get(item.id+':'+i);
   if(!fact)gaps.push(name);else if(!fact.pass)failed.push(name);else{hits.push(name);evidence.push(item.name+' · '+name+'：'+fact.source)}
  });
  if(item.kind==='strategy'&&hits.length)candidates.push({name:item.name,matched:hits.length,total:item.factors.length,missing:gaps,failed});
 }
 candidates.sort((a,b)=>Number(a.failed.length>0)-Number(b.failed.length>0)||b.matched/b.total-a.matched/a.total);
 if(!bar)missing.push('当日可见的完整日 K');if(history.length<20)missing.push('至少 20 根之前的日 K');
 if(!knownFeature(b.sector))missing.push('标的所属题材');if(!market.date)missing.push('同日市场收盘快照');
 if(!selected.length)missing.push('足以识别战法的盘面证据');
 const ruleInputs=[...history,...(bar?[bar]:[]),...marketSeries.map(row=>({...row,role:'market'})),...sectorRows,
   ...minutes.filter(row=>knownBy(row,point)).map(row=>(!row.role||row.role==='stock')&&row.code!==code?
     {...row,role:'sector-peer',subjectCode:code,sector:b.sector}:row)];
 if(Object.keys(stock).length)ruleInputs.push({role:'trusted-close-snapshot',code,date,
   source:'V6 已接收的同日收盘池与研究证据',knownAt:obs.observedAtMs});
 const ruleObservations=buildRulePanel({catalog:state.catalog,facts,code,day:date,cutoff:knowledgeCutoff(point),
   dictionaryVersion,inputs:ruleInputs,settingsVersion:settings.version??null,settings});
 return {code,date,stockEvidence:b,name:b.name,theme:b.sector||'',selected,mainline:stock.mainline??main,strongSector:stock.strongSector??strong,asOf,observedAtMs:typeof point==='number'?point:null,
 capture:current&&obs.latestClosed===true&&bar?{features:f,context:{sectorChange:sector.change??null,indexChange:market.indexChange??null}}:null,
 recognition:{chaseRiskResearch:f.chaseRiskResearch,evidence:[...new Set([...(current?obs.evidence||[]:[]),...evidence])],missing:[...new Set([...missing,...(current&&Array.isArray(obs.missing)?obs.missing:[])])],candidates:candidates.slice(0,8),ruleObservations}};
}
function knownFeature(v){return v!=null&&v!==''&&v!==MISSING}

export function signals(state,asOf=allTime,{sampleSet}={}){return observations(state,asOf,{causal:true,sampleSet});}
// Isolated hypothetical replay of original unadjusted prices. Whitelist bar
// fields rather than erasing known future tags one by one. Projected release
// times exist only inside this replay and never enter the official state.
export function ohlcvReplayState(state,reviewedAt=Date.now(),sampleSet){
  state=purposeArchive(state,sampleSet);
  const bars=[];
  for(const b of state.bars||[]){
    if(b.priceBasis!=='unadjusted' || !knownBy(b,reviewedAt))continue;
    const row={date:b.date,code:b.code,name:b.code,role:b.role||'stock',period:b.period||'日K',
      open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume,availableAt:stamp(b.date),
      sampleSet:isTestSample(b)?'test':'real',sampleSource:b.sampleSource||b.source||'未注明来源',
      originalKnownAt:b.knownAt??null,priceBasis:'unadjusted'};
    for(const key of ['amount','sessionOpen','sessionClose'])if(b[key]!=null)row[key]=b[key];
    bars.push(row);
  }
  return {scope:'ohlcvReplay',catalog:[],market:[],bars,checks:[],trades:[],corrections:[]};
}
export function ohlcvReplaySignals(state,asOf=allTime,reviewedAt=Date.now(),{sampleSet}={}){
  return signals(ohlcvReplayState(state,reviewedAt,sampleSet),asOf).map(s=>({...s,studyMode:'ohlcvReplay'}));
}
function causalFactors(s){
  const f=s.features;
  return uniq([...(s.strategies||[s.strategy]),...(s.factors||[]),label(f.shape,'形态·'),label(f.volume,'量能·'),label(f.turnover,'换手·'),label(f.indexTrend,'指数·'),label(f.themeCycle,'周期·'),label(f.resonance,'共振·'),...s.risks]);
}
function withOutcomeQuality(s,o){
  return {blackSwan:Boolean(s.blackSwan||o?.blackSwan),extreme:Boolean(s.extreme||o?.extreme),
    sampleSet:isTestSample(s)||isTestSample(o||{})?'test':'real'};
}
export function kLearningRows(state,asOf=allTime,{includeTests=false,quality='standard'}={}){
  if(state.scope==='ohlcvReplay')return [];
  const rows=signals(state,asOf);
  if(includeTests&&state.scope==='live'&&!state[researchPartition])
    rows.push(...signals(state,asOf,{sampleSet:'test'}));
  return rows.flatMap(s=>{
    const o=s.outcomes[5];
    if(!o || ['兑现信号','受限观察'].includes(s.type))return [];
    const flags=withOutcomeQuality(s,o);
    if(!includeTests&&flags.sampleSet==='test'||!sampleMatches(flags,quality))return [];
    return [{...flags,id:s.id,date:s.date.slice(0,10),decisionAt:s.decisionAt,exitTime:o.availableAt,exitDate:o.availableAt.slice(0,10),
      quality:flags.blackSwan?'黑天鹅':flags.extreme?'极端行情':'标准样本',sampleSource:s.sampleSource,code:s.code,name:s.name,
      strategy:s.strategy,strategies:s.strategies,pnl:o.close,factors:causalFactors(s),indexTrend:s.features.indexTrend,environment:s.features.indexTrend}];
  });
}

function distribution(values){
  const a=values.filter(Number.isFinite).sort((a,b)=>a-b);
  function q(p){if(!a.length)return null;const n=p*(a.length-1),x=Math.floor(n);return rounded(a[x]+(a[Math.ceil(n)]-a[x])*(n-x));}
  const gain=mean(a.filter(x=>x>0)),loss=mean(a.filter(x=>x<0));
  return {n:a.length,ratio:gain && loss?rounded(gain/Math.abs(loss)):null,winRate:a.length?rounded(100*a.filter(x=>x>0).length/a.length):null,mean:rounded(mean(a)),min:q(0),p25:q(.25),median:q(.5),p75:q(.75),max:q(1)};
}
export function similarCases(state,target,asOf=target?.decisionAt||target?.date){
  if(!target?.date||!validDate(target.date)||!validDate(asOf))throw Error('相似检索需要有效的观测时点');
  const point=target.decisionAt||stamp(target.date);
  if(point>cutoff(asOf))throw Error('查询信号晚于观察截止时点');
  const missing=DIMENSIONS.flatMap((k,i)=>!target.features?.[k] || target.features[k]===MISSING?[DIM_NAMES[i]]:[]);
  const optionalMissing=SIMILAR_EXTRA.filter(([k])=>!knownFeature(target.features?.[k])).map(([,name])=>name);
  const dimensions=[...DIMENSIONS,...SIMILAR_EXTRA.filter(([k])=>knownFeature(target.features?.[k])).map(([k])=>k)];
  const eligible=missing.length?[]:observations(state,point,{causal:true,sampleSet:isTestSample(target)?'test':'real'}).filter(s=>s.id!==target.id&&(s.decisionAt||stamp(s.date))<point && sampleMatches(s,'standard') && isTestSample(s)===isTestSample(target));
  const compared=eligible.filter(s=>DIMENSIONS.every(k=>knownFeature(s.features?.[k]))).map(s=>{
    const comparable=dimensions.filter(k=>knownFeature(s.features[k])),matched=comparable.filter(k=>s.features[k]===target.features[k]);
    // Keep a fixed query-side denominator. A candidate with fewer observations
    // must never obtain a higher rank merely by having missing dimensions.
    return {...s,similarity:matched.length/dimensions.length,similarityCoverage:{matched:matched.length,comparable:comparable.length,total:dimensions.length,missing:dimensions.filter(k=>!knownFeature(s.features[k]))}};
  });
  const candidates=compared.filter(s=>s.similarity>=.6).sort((a,b)=>b.similarity-a.similarity||compare(b.date,a.date)||compare(a.id,b.id));
  // Similarity ranking precedes outcome eligibility. Preserve censored neighbours.
  const matureFor=h=>candidates.filter(s=>s.outcomes[h]!=null&&sampleMatches(withOutcomeQuality(s,s.outcomes[h]),'standard')&&(isTestSample(target)||!isTestSample(s.outcomes[h])));
  const distributions=Object.fromEntries([1,3,5,10].map(h=>[h,distribution(matureFor(h).map(s=>s.outcomes[h].close))]));
  const excursions=Object.fromEntries([1,3,5,10].map(h=>{const rows=matureFor(h);return [h,{n:rows.length,unavailable:candidates.length-rows.length,high:distribution(rows.map(s=>s.outcomes[h].high)),low:distribution(rows.map(s=>s.outcomes[h].low))}];}));
  const mature=matureFor(5),ids=new Set(mature.map(s=>s.id));
  const neighbours=candidates.map(s=>({id:s.id,code:s.code,name:s.name,date:s.date,similarity:s.similarity,coverage:s.similarityCoverage,available:ids.has(s.id),outcome:ids.has(s.id)?s.outcomes[5]:null}));
  return {success:mature.filter(s=>s.outcomes[5].close>0),failure:mature.filter(s=>s.outcomes[5].close<0),neutral:mature.filter(s=>s.outcomes[5].close===0),distributions,missing,optionalMissing,dimensions,coverage:{eligible:eligible.length,comparable:compared.length,incomplete:eligible.length-compared.length,matched:candidates.length,mature:mature.length,unavailable:candidates.length-mature.length},neighbours,excursions,version:'causal-similarity-2'};
}

export function equityStats(rows,horizon=5){
  let funds=1,peak=1,drawdown=0,free='',n=0;
  for(const row of [...rows].sort((a,b)=>compare(a.date,b.date)||compare(a.code,b.code))){
    const outcome=row.outcomes[horizon];
    if(!outcome || row.date.slice(0,10)<free)continue;
    funds*=1+outcome.close/100;peak=Math.max(peak,funds);
    drawdown=Math.min(drawdown,pct(funds,peak));free=outcome.end;n++;
  }
  return {n,drawdown:n?rounded(drawdown):null,totalReturn:n?rounded(pct(funds,1)):null};
}
function factorReport(rows){
  const groups=new Map();
  for(const r of rows){
    const f=causalFactors(r), keys=[...f,r.strategy+' / '+r.features.indexTrend,r.features.shape+' / '+r.features.resonance,[r.features.shape,r.features.volume,r.features.indexTrend,r.features.themeCycle].join(' / ')];
    for(let i=0;i<f.length;i++)for(let j=i+1;j<f.length;j++)keys.push(f[i]+' / '+f[j]);
    for(const key of uniq(keys)){if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  }
  return [...groups].map(([key,list])=>{
    const values=list.map(s=>s.outcomes[5].close),d=distribution(values);
    const win=mean(values.filter(x=>x>0)),loss=mean(values.filter(x=>x<0));
    return {key,...d,ratio:loss && win?Math.abs(win/loss):null,deepLoss:values.filter(x=>x<=-5).length/values.length*100,worst:Math.min(...list.map(x=>x.outcomes[5].low)),distinct:new Set(list.map(x=>x.date.slice(0,10))).size};
  }).sort((a,b)=>b.n-a.n || b.mean-a.mean);
}
