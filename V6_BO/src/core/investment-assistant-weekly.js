'use strict';

const {aShareCalendarDate,isAShareCalendarDate,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const text=(value,max=200)=>typeof value==='string'?value.trim().replace(/[\r\n\t]+/g,' ').slice(0,max):'';
const instant=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const dayAtOffset=(day,offset)=>new Date(Date.parse(day+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
const sourceRef=at=>({kind:'research',source:'original-shortline-research-archive',sourceAt:at,tradeDate:aShareCalendarDate(at)});

// Calendar coverage is read from the same original calendar as the scheduler.
// A weekday alone never establishes that the exchange opens on that date.
function assistantWeekWindow(day,calendar){
  if(!isAShareCalendarDate(day)||new Date(day+'T00:00:00Z').getUTCDay()!==0)return null;
  const inspect=(from,to)=>{
    const openDays=[],closedDays=[],unknownDays=[];
    for(let i=0;i<7;i++){
      const date=dayAtOffset(from,i);if(date>to)break;
      try{
        const open=calendar?.isOpen(date);
        if(typeof open!=='boolean')throw Error('calendar unavailable');
        (open?openDays:closedDays).push(date);
      }catch{unknownDays.push(date);}
    }
    return {from,to,openDays,closedDays,unknownDays,calendarKnown:unknownDays.length===0};
  };
  return {week:inspect(dayAtOffset(day,-6),day),nextWeek:inspect(dayAtOffset(day,1),dayAtOffset(day,7))};
}

// Input records have already passed the original private archive reader and
// sample/time checks. This projection does not rerun models or calculate a
// win rate. It keeps archived prose explicitly historical and plans conditional.
function projectAssistantWeeklyArchive({day,now,reviews=[],plans=[],calendar}={}){
  const window=assistantWeekWindow(day,calendar);
  if(!window||!instant(now)||aShareCalendarDate(now)!==day)throw Error('周研究观察时点无效');
  if(!Array.isArray(reviews)||!Array.isArray(plans)||reviews.length>10000||plans.length>10000)
    throw Error('周研究档案范围无效');
  const entries=[],reviewDays=new Set();
  const current=reviews.filter(row=>isAShareCalendarDate(row?.date)&&row.date>=window.week.from&&row.date<=day&&
    ['day','week'].includes(row.period)&&['brief','deep'].includes(row.kind)&&instant(row.sourceAt)&&row.sourceAt<=now&&
    typeof row.text==='string'&&row.text.length<=200000&&row.sampleSetFilter==='research');
  const latest=new Map();
  for(const row of current){
    const key=row.period+':'+row.date,previous=latest.get(key);
    if(!previous||row.sourceAt>previous.sourceAt)latest.set(key,row);
    else if(row.sourceAt===previous.sourceAt&&row.text!==previous.text)latest.set(key,{...row,text:''});
  }
  const ordered=[...latest.values()].sort((a,b)=>b.date.localeCompare(a.date)||b.sourceAt-a.sourceAt);
  for(const row of ordered){
    const heading=row.period==='week'?'情绪与主线时间轴':'盘面与指数';
    const section=row.text.split('\n## ').find(value=>value.startsWith(heading+'\n'));
    const lines=section?.split('\n').filter(value=>value.startsWith('- ')).map(value=>text(value.slice(2),150))||[];
    let contributed=false;
    for(const line of lines.slice(0,2)){
      if(!line||/暂无|没有盘面|未录入/.test(line))continue;
      entries.push({line:'原'+(row.period==='week'?'周':'日')+'复盘 '+row.date+'：'+line,
        center:'market',kind:'summary',contentCategories:['market','sector'],codes:[],sectors:[],unscopedText:true,
        sourceRefs:[{...sourceRef(row.sourceAt),receivedAt:now}]});
      contributed=true;
    }
    if(contributed&&row.period==='day')reviewDays.add(row.date);
    if(entries.length>=4)break;
  }
  // Different frozen plans for the same security and intended day may disagree.
  // They cannot be selected by array order or relabelled with current holdings.
  const grouped=new Map();let planConflicts=0,eligiblePlanCount=0;
  for(const row of plans){
    if(!isAShareCalendarDate(row?.intendedDate)||row.intendedDate<window.nextWeek.from||row.intendedDate>window.nextWeek.to||
      !/^\d{6}$/.test(row.code||'')||!instant(row.sourceAt)||row.sourceAt>now||row.sampleSet!=='real')continue;
    const key=row.code+':'+row.intendedDate;
    if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(row);
  }
  for(const rows of grouped.values()){
    if(rows.length!==1){planConflicts++;continue;}
    const row=rows[0];
    if(!window.nextWeek.openDays.includes(row.intendedDate)||!text(row.name,40)||!text(row.logic)||
      ![row.entryMax,row.stop,row.target].every(value=>typeof value==='number'&&Number.isFinite(value)&&value>0)||
      !(row.stop<row.entryMax&&row.entryMax<row.target))continue;
    eligiblePlanCount++;
    if(eligiblePlanCount>3)continue;
    entries.push({line:'下周原冻结计划 '+row.intendedDate+' '+text(row.name,40)+'（'+row.code+'）：'+text(row.logic,80)+
      '；原上限 '+row.entryMax+' / 失效参考 '+row.stop+'，须重新核验。',
      center:'stock',kind:'research',contentCategories:['stock','research'],codes:[row.code],sectors:[],unscopedText:true,
      requiresStrategyHorizon:true,sourceRefs:[{...sourceRef(row.sourceAt),receivedAt:now}]});
  }
  const covered=window.week.openDays.filter(date=>reviewDays.has(date));
  return {schemaVersion:1,day,window,entries,
    coverage:{status:'partial-not-certified',reviewDays:[...reviewDays].sort(),coveredOpenDays:covered,
      missingOpenDays:window.week.openDays.filter(date=>!reviewDays.has(date)),
      newsCoverage:'not-certified',completeWeekCertified:false},
    nextWeek:{eligiblePlanCount,planConflicts,calendarKnown:window.nextWeek.calendarKnown,
      nextOpenDay:window.nextWeek.openDays[0]||null},
    performance:{matureWinRate:null,reason:'original-mature-outcomes-not-evaluated-here'},
    canTrade:false,authorizesDelivery:false};
}

function assistantWeeklyPresentation(day,weekly){
  const fallback=assistantWeekWindow(day);
  if(!fallback)return null;
  const valid=weekly?.schemaVersion===1&&weekly.day===day&&weekly.window?.week?.from===fallback.week.from&&
    weekly.window.week.to===day&&Array.isArray(weekly.entries)&&weekly.entries.length<=12;
  const data=valid?weekly:null,range=fallback.week.from+' 至 '+day;
  const next=data?.nextWeek;
  return {title:'本周总结与下周观察',from:fallback.week.from,to:day,
    conclusion:'本周 '+range+'。资料覆盖未完整核验；仅汇总可核对的原记录，缺失部分保持未知。',
    conditions:[next?.calendarKnown?(next.nextOpenDay?'下周首个已知交易日 '+next.nextOpenDay+'，仍须以届时原行情和风险条件复核。':'原日历显示下周休市，不据旧行情提出参与建议。'):
      '下周交易日历待核实；未取得可核对的下周原计划时保持观察。',
      '下周仅列原冻结且日期明确的观察计划；缺计划不强行推荐，原计划不等于当前批准。'],
    risks:['原复盘仅作历史研究，资料日期不等于当前报价时点。',
      '成熟推送效果未在本摘要重新计算；费用、滑点、T+1和涨跌停限制仍以原研究/账本为准。'],
    entries:data?.entries||[],sourceAvailable:!!data};
}

module.exports={assistantWeekWindow,projectAssistantWeeklyArchive,assistantWeeklyPresentation};
