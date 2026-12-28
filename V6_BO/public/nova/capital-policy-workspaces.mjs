import {monthlyFacts} from './etf-monthly-facts.mjs';
import {h, section, field, empty, note, table, dateTime, money, button, safeLink, updateReadout} from './ui.js';
import {policyTimeline} from './phoenix-card-readouts.mjs';
import {newsRows} from './market-evidence.js';

const endpoint='/api/research/deep/capital-policy';
const array=value=>Array.isArray(value)?value:[];
const known=(n,now)=>Number.isSafeInteger(n) && n>0 && n<=now;
const knownTime=value=>typeof value==='number'?value:typeof value==='string'?Date.parse(value):NaN;
const cnDay=time=>new Date(time+8*3600000).toISOString().slice(0,10);
const archiveStates={unconfigured:'尚未配置本地月报档案',unavailable:'月报档案待核验','missing-archive':'尚未取得本地月报档案',
  empty:'本地档案尚无该截点的记录',partial:'该档案仅部分范围通过核验',available:'本次可见范围内暂无 ETF 月报'};
const stageNames={consultation:'征求意见',announced:'文件发布','effective-reported':'原文声明生效','disbursement-reported':'原文声明拨付',
  'effect-reported':'原文声明效果','issuer-retrospective':'主体事后说明',delayed:'延期',withdrawn:'撤回'};
const declarationNames={'current-declaration':'当前来源声明','superseded-or-withdrawn-source':'历史声明 · 来源已修订或撤回',unbound:'原文引用待核验'};
const fact=(label,value)=>h('div',{class:'fy-fact'},h('dt',{},label),h('dd',{},value));
const detail=(title,...children)=>h('details',{class:'fy-details'},h('summary',{},title),...children);
function officialLink(url,label){
  try{const u=new URL(url);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?safeLink(u.href,label):null;}catch{return null;}
}
function overview(report, now){
  return report?.mode==='capital-policy-readout-v1' && known(report.asOf,now) &&
    report.canTrade===false && report.canNotify===false && report.researchOnly===true;
}
function etfPanels(report,ctx){
  const windows=array(report.windows).filter(r=>known(report.reportAt,report.asOf)&&known(r?.startAt,report.reportAt)&&
    r.endAt===r.startAt+300000&&r.endAt<=report.reportAt&&typeof r.source==='string'&&r.source.trim()&&
    [r.broadFunds,r.industryFunds].every(n=>Number.isSafeInteger(n)&&n>0)&&
    [r.broadAmountCny,r.industryAmountCny].every(n=>Number.isFinite(n)&&n>=0)&&
    r.amountUnit==='CNY'&&r.estimated!==true&&r.amountEstimated!==true&&
    (r.amountMethod===undefined||r.amountMethod==='reported')&&
    (r.firstKnownAt==null||known(r.firstKnownAt,report.reportAt)&&r.firstKnownAt>=r.endAt));
  const latest=windows[0];
  const available=r=>r.firstKnownAt==null?'未判定':dateTime(r.firstKnownAt);
  const share=r=>{
    const total=r.broadAmountCny+r.industryAmountCny;
    return r.firstKnownAt!=null&&Number.isFinite(total)&&total>0&&r.industryAmountShare===+(r.industryAmountCny/total).toFixed(8)?
      (r.industryAmountShare*100).toFixed(2)+'%':'未判定';
  };
  const minute=latest?h('div',{class:'fy-stack'},
    h('dl',{class:'fy-facts'},fact('宽基 ETF 成交额',money(latest.broadAmountCny)+' 元'),fact('行业 ETF 成交额',money(latest.industryAmountCny)+' 元'),
      fact('行业 ETF 成交占比',share(latest)),fact('覆盖基金',latest.broadFunds+' 只宽基 / '+latest.industryFunds+' 只行业')),
    note(latest.source+' · '+dateTime(latest.startAt)+' — '+dateTime(latest.endAt)+' · 最早可知 '+available(latest)),
    note('占比按同一窗口内已核对的宽基和行业 ETF 成交总额计算，仅代表所列样本。'),
    detail('对照已披露份额变化',
      array(latest.shares).length?table([{label:'基金',key:'fund'},{label:'相邻交易日份额变化（份）',key:'change'}],latest.shares):empty('同期份额披露待取得'),
      note('一级净申赎及交易主体待独立证据。')),
    windows.length>1?detail('其他可比窗口',table([{label:'窗口结束',value:r=>dateTime(r.endAt)},{label:'宽基（元）',value:r=>money(r.broadAmountCny)},
      {label:'行业（元）',value:r=>money(r.industryAmountCny)},{label:'行业成交占比',value:share},
      {label:'来源',key:'source'},{label:'最早可知',value:available}],windows.slice(1))):null):
    empty('尚无可比的五分钟成交窗口','等待同一来源、同一时段的宽基和行业 ETF 成交记录。');
  const months=array(report.monthly),changes=monthlyFacts(report);
  return h('div',{class:'fy-stack'},
    section('宽基与行业资金','五分钟二级成交 · 仅研究',minute),
    changes.length?section('相邻月份成交额','深交所月报 · 同一基金及跟踪指数，仅反映二级市场成交，净申赎未知。',...changes.map(line=>note(line))):null,
    section('ETF 月度档案','按原披露期展示深交所证券成交月报。',months.length?months.map(m=>
      detail(m.month+' 月报 · '+m.records.length+' 条观察记录',
        note('原始发布时间未知 · 首次可知 '+(known(m.firstKnownAt,m.availableAt)?dateTime(m.firstKnownAt):'未判定')+' · 本地入档 '+dateTime(m.availableAt)),
        m.records.length?table([{label:'基金',value:r=>[r.symbol,r.name].filter(Boolean).join(' ')},
          {label:'跟踪指数',value:r=>r.index||'未知'},{label:'成交额（万元）',value:r=>r.turnoverWan??'未知'}],m.records):empty('本报告期未列入所选基金'),
        m.documentId?safeLink('https://docs.static.szse.cn/www/market/periodical/month/'+m.documentId,'查看深交所月报原表'):null)):
      empty(archiveStates[report.archiveStatus]||'月报档案待核验')),
    h('div',{class:'fy-actions'},button('板块与主线',()=>ctx.navigate('pulse','sectors')),
      button('深度研究档案',()=>ctx.navigate('lab','desk'))));
}
function securityLinks(codes,ctx){
  const valid=[...new Set(array(codes).filter(code=>typeof code==='string' && /^\d{6}$/.test(code)))];
  return valid.length?h('div',{class:'fy-tagline'},h('small',{},'当前个股研究'),valid.slice(0,12).map(code=>
    button(code,event=>ctx.selectStock(code,ctx.findStock?.(code),event.currentTarget),'quiet'))):null;
}
function policyPanels(report,ctx){
  const {stages,rejected}=policyTimeline(report);
  return section('政策进展','按归档时点核对发布、执行、延期与撤回。',
    rejected?note('政策阶段时点或字段未核平，相关记录未展示。'):null,stages.length?stages.map(s=>
    detail((stageNames[s.stage]||'阶段待核验')+' · '+s.policyId,
      h('dl',{class:'fy-facts'},fact('来源状态',declarationNames[s.status]||'未知'),fact('来源',s.source||'未知'),
        fact('原文首发',s.originalPublishedAt?dateTime(s.originalPublishedAt):'未知'),
        fact('本版发布',s.publishedAt?dateTime(s.publishedAt):'未知'),
        fact('本版接收',s.sourceReceivedAt?dateTime(s.sourceReceivedAt):'未知'),
        fact('资讯入档',s.newsRecordedAt?dateTime(s.newsRecordedAt):'未知'),
        fact('声明归档',dateTime(s.declaredAt)),fact('原文生效日期',s.effectiveDate||'未知')),
      s.status==='current-declaration'?securityLinks(s.securities,ctx):null,officialLink(s.url,'核对原文'))):
    empty('政策实施证据待核验','取得原文、可知时间与关联证券后，显示政策进展。'),
    button('核对原研究档案',()=>ctx.navigate('lab','desk')));
}
function authorized(ctx){return ctx.canEdit===true && ctx.role==='edit' && !ctx.signal?.aborted;}
function newsPanel(ctx){
  const results=h('div',{class:'fy-stack'});
  const date=h('input',{type:'date','aria-label':'资讯发布日期'});
  const query=h('input',{type:'search',placeholder:'标题、来源或证券代码','aria-label':'筛选事件'});
  const paint=()=>{
    if(ctx.signal?.aborted)return;
    const now=Date.now(),term=query.value.trim().toLowerCase();
    const rows=newsRows(ctx.state||{},'news',{now}).filter(r=>{
      const at=knownTime(r.publishedAt??r.t??r.time);
      if (!Number.isNaN(at) && !known(at,now)) return false;
      return (!date.value || known(at,now)&&cnDay(at)===date.value) &&
        (!term || [r.title,r.text,r.name,r.source,...array(r.codes)].some(v=>String(v||'').toLowerCase().includes(term)));
    }).slice(0,50);
    updateReadout(results,...(rows.length?rows.map(r=>{
      const at=knownTime(r.publishedAt??r.t??r.time),title=r.title||r.name||r.text||'待核对事件';
      return h('article',{class:'fy-news-item'},h('div',{class:'fy-item-head'},h('time',{},known(at,now)?dateTime(at):'原始时点未知'),
        h('span',{class:'fy-tag'},r.source||'来源待核验')),h('h3',{},officialLink(r.url||r.sourceUrl,title)||title),
        r.text&&r.text!==title?h('p',{},r.text):null,
        array(r.sectors).length?note('关联板块 '+r.sectors.join('、')):null,securityLinks([...array(r.codes),r.code],ctx));
    }):[empty('当前范围内暂无可列事件','可调整日期或关键词，仍以来源与原始时间为准。')]));
  };
  date.addEventListener('input',paint);query.addEventListener('input',paint);ctx.onState?.(paint);paint();
  return section('事件与公告','市场快照内的原始资讯线索，支持按发布日期查阅。',
    h('div',{class:'fy-toolbar'},field('发布日期',date),field('查找',query)),results);
}
export function renderCapitalPolicy(route,ctx){
  const etf=route.sub==='etf',root=h('div',{class:'fy-stack','data-capital-workspace':route.sub});
  root.append(h('header',{class:'fy-view-heading'},h('h1',{},etf?'ETF 与大资金':'政策与事件')));
  if(!etf)root.append(newsPanel(ctx));
  const content=h('div',{class:'fy-stack'}),status=note('');
  let pending=false,request=0,denied=false;
  const blocked=()=>{
    denied=true;request++;pending=false;
    status.textContent='';content.replaceChildren(empty('研究档案仅对已授权的编辑者开放'));
  };
  const load=async()=>{
    if (!authorized(ctx))return blocked();
    if (denied || pending)return;
    pending=true;refresh.disabled=true;const id=++request;
    status.textContent='正在读取本地已存证据…';
    try {
      const response=await ctx.api(endpoint,{signal:ctx.signal,timeoutMs:15000});
      if(id!==request || ctx.signal?.aborted)return;
      if(!authorized(ctx))return blocked();
      const report=response.result;
      if(!overview(report,Date.now()))throw Error('回执时间或研究权限待重新核验');
      content.replaceChildren(etf?etfPanels(report,ctx):policyPanels(report,ctx));
      status.textContent='档案读取 '+dateTime(report.asOf)+(report.reportAt?' · 已存研究报告 '+dateTime(report.reportAt):' · 尚无已存研究报告');
    } catch(error) {
      if(id!==request || ctx.signal?.aborted)return;
      if(!authorized(ctx) || error?.status===403 || error?.status===401)return blocked();
      content.replaceChildren(empty('研究档案暂不可用','可稍后重试。'));status.textContent='';
    } finally {
      if(id===request && !ctx.signal?.aborted){pending=false;refresh.disabled=false;}
    }
  };
  const refresh=button('重新读取档案',load,'secondary');
  root.append(status,content);
  if(authorized(ctx)){root.append(h('div',{class:'fy-toolbar'},refresh));void load();}else blocked();
  ctx.onState?.(()=>{if(!ctx.signal?.aborted && !authorized(ctx) && !denied){refresh.disabled=true;blocked();}});
  return root;
}
