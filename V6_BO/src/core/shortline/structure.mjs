import * as shared from '../shortline-structure.js';
import {asTime,highEvents,classifyBreak,sectorIdsFor,styleRotation} from './structure-events.mjs';
import {signals} from './backtest.mjs';
import {sampleMatches,isTestSample} from '../sample-quality.mjs';

const {references,groupPool,canonicalTheme}=shared.default||globalThis.V6ShortlineStructure;
const wall=t=>new Date(t+28800000).toISOString().slice(0,16).replace('T',' ');
const codeOK=code=>typeof code==='string'&&/^\d{6}$/.test(code);
const validDate=day=>typeof day==='string'&&/^\d{4}-\d\d-\d\d$/.test(day)&&Number.isFinite(asTime(day))&&new Date(day).toISOString().slice(0,10)===day;
function imported(batch){
  return {date:batch.tradeDate,knownAt:batch.knownAt,provider:batch.provider,source:batch.source,scope:batch.scope,complete:false,id:batch.id,totalCount:null,
    sealed:(batch.rows||[]).filter(r=>r.tradeDate===batch.tradeDate&&codeOK(r.code)).map(r=>({...r,level:r.streak,firstSealTime:r.firstSeal,lastSealTime:r.lastSeal,
      refs:references(r.theme,{provider:batch.provider,boardCode:r.boardCode})})),broken:[],brokenComplete:false};
}
export function datedPools(state,day,at=Date.now(),sampleSet='all'){
  const cutoff=asTime(at);if(!validDate(day)||!Number.isFinite(cutoff))return [];
  const frameId=p=>JSON.stringify([p.date,p.provider,p.scope,p.id||'']);
  const byId=new Map();
  function add(p){
    if(!p||!Array.isArray(p.sealed)||!validDate(p.date)||p.date>day||!Number.isFinite(asTime(p.knownAt))||asTime(p.knownAt)>cutoff||
      sampleSet!=='all'&&(sampleSet==='test')!==isTestSample(p))return;
    const key=frameId(p),prior=byId.get(key);if(!prior||asTime(prior.knownAt)<=asTime(p.knownAt))byId.set(key,p);
  }
  for(const row of [...(state.marketHistory||[]),...(state.market||[])]){
    if(!validDate(row.date)||row.date>day)continue;
    const structure=row.structurePools||[];
    for(const p of structure)if(p.date===row.date)add(p);
    if(!structure.length&&row.themes?.length){
      const atKnown=asTime(row.knownAt??row.availableAt);if(!(atKnown<=cutoff))continue;
      const members=[];
      for(const g of row.themes)for(const m of g.members||[]){
        const kind=/行业/.test(g.classification)?'industry':'theme';
        members.push({...m,refs:references(g.refs?.length?g.refs:[g.name],{provider:g.classification||row.source,kind})});
      }
      add({date:row.date,previousDay:row.previousDay,knownAt:atKnown,provider:'legacy',source:row.source,scope:'历史复盘中列出的题材成员',complete:false,sealed:members,broken:[]});
    }
  }
  for(const batch of state.importedLimitPools||[])add(imported(batch));
  return [...byId.values()].sort((a,b)=>a.date.localeCompare(b.date)||String(a.scope).localeCompare(String(b.scope)));
}
function knownMembership(state,frames,code,day,at){
  const refs=[];
  for(const f of frames)if(f.date===day)for(const row of f.sealed)if(row.code===code)refs.push(...references(row.refs||[],{provider:f.source}));
  const observed=state.v6Observation;
  if(observed?.code===code&&observed.day===day&&asTime(observed.observedAtMs??observed.observedAt)<=at){
    refs.push(...references(observed.stock?.themeRefs||[]));
    if(observed.stock?.industry)refs.push(...references(observed.stock.industry,{provider:'V6逐股行业',kind:'industry'}));
  }
  for(const bar of state.bars||[])if((!bar.role||bar.role==='stock')&&bar.code===code&&bar.date===day&&asTime(bar.knownAt??bar.availableAt)<=at){
    if(bar.theme||bar.themeRefs)refs.push(...references(bar.themeRefs||bar.theme,{provider:bar.source||'归档逐股题材'}));
    if(bar.industry)refs.push(...references(bar.industry,{provider:bar.source||'归档逐股行业',kind:'industry'}));
  }
  return references(refs);
}
export function structureForStock(state,code,day,at=Date.now()){
  if(!codeOK(code))return [];
  const frames=datedPools(state,day,at),seen=new Map(),refs=knownMembership(state,frames,code,day,asTime(at));
  for(const f of frames.filter(p=>p.date===day)){
    const prev=frames.find(p=>p.date===f.previousDay&&p.provider===f.provider&&p.scope===f.scope);
    for(const g of groupPool(f,prev)){
      const matches=refs.filter(r=>r.name===g.name&&r.kind===g.kind);
      if(!g.members.some(m=>m.code===code)&&!matches.length)continue;
      const key=[f.provider,f.scope,f.id||'',g.key].join('/');
      seen.set(key,{...g,stockReferences:matches,peers:g.members.filter(m=>m.code!==code),verification:thsBoardLink(g)});
    }
  }
  return [...seen.values()];
}
export function structureDemo(){
  const days=['2025-07-16','2025-07-17','2025-07-18','2025-07-21'];
  const codes=['600101','600102','600103','600104'];
  return days.map((date,i)=>{
    const knownAt=asTime(date+' 15:15'),s=(j,level,time,name='算力')=>({code:codes[j],name:'教学标的'+(j+1),level,firstSealTime:time,close:11+j,upLimit:11+j,change:9.99,refs:references(name,{provider:'demo'}),sampleSet:'test'});
    const sealed=[[s(0,2,'09:38'),s(1,1,'10:15','AI算力')],[s(0,3,'09:40'),s(2,1,'13:02','AI算力')],[s(2,2,'09:52','AI算力'),s(3,1,'13:16','芯片')],[s(0,1,'10:16'),s(3,2,'09:55','半导体')]][i];
    return {date,previousDay:days[i-1],knownAt,provider:'demo',source:'教学演示',scope:'合成教学股票池',sampleSet:'test',complete:true,totalCount:sealed.length,sealed,
      broken:i===2?[s(0,null,'09:35')]:[],brokenComplete:true,outcomes:i===2?{[codes[0]]:{sealed:false,change:-7.11,knownAt,source:'教学演示'}}:{}};
  });
}
