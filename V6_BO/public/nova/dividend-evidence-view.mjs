import {h,field,note,dateTime,safeLink} from './ui.js';
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x),hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const text=x=>typeof x==='string'&&x.trim()?x.slice(0,2000):null;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x?x:null;
const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const sourceUrl=(value,symbol)=>{try{const u=new URL(value),keys=new Set(['sortColumns','sortTypes','pageSize','pageNumber','reportName','columns','source','client','filter']);return u.origin+u.pathname==='https://datacenter-web.eastmoney.com/api/data/v1/get'&&!u.username&&!u.password&&!u.hash&&u.href.length<=2048&&[...u.searchParams.keys()].every(key=>keys.has(key))&&u.searchParams.get('reportName')==='RPT_SHAREBONUS_DET'&&u.searchParams.get('filter')==='(SECURITY_CODE="'+symbol+'")'?u.href:null;}catch{return null;}};
export function projectArchivedDividends(reply,{symbol,provider,now=Date.now()}={}){
 const unknown=reason=>({status:'unknown',reason,rows:[],canTrade:false,canNotify:false});
 const instant=x=>Number.isSafeInteger(x)&&x>0&&x<=now;
 if(!/^\d{6}$/.test(symbol||'')||!['eastmoney','tencent'].includes(provider)||!instant(now))return unknown('证券、档案来源或查看时点无效');
 const result=reply?.result;
 if(reply?.ok!==true||!record(result)||!instant(result.asOf))return unknown('原档案回执或查看截点未通过核验');
 if(result.status==='empty'&&result.stock===null)return {status:'empty',reason:'该来源尚无已归档观察，不代表不存在分红事项',rows:[],canTrade:false,canNotify:false};
 const bundle=result.evidenceBundle,status=bundle?.stockStatus,group=status?.dividendEvents;
 if(result.stock?.symbol!==symbol||result.stock?.provider!==provider||!record(bundle)||bundle.mode!=='research-evidence-bundle'||
  bundle.symbol!==symbol||bundle.provider!==provider||bundle.researchOnly!==true||bundle.canTrade!==false||bundle.canNotify!==false||bundle.verifiedLive!==false||!hash(bundle.hash)||
  !instant(bundle.decisionAt)||!instant(bundle.recordedAt)||bundle.decisionAt>bundle.recordedAt||bundle.recordedAt>result.asOf)
  return unknown('原封存证券、来源、身份或可知时点不匹配');
 if(!record(status)||status.source!=='public-stock-status-evidence'||status.symbol!==symbol||status.researchOnly!==true||status.canTrade!==false||status.canNotify!==false||status.verifiedLive!==false||
  !instant(status.startedAt)||!instant(status.observedAt)||status.startedAt>status.observedAt||status.observedAt>bundle.decisionAt||!record(group))
  return unknown('封存分红来源或实际取得时点不可核对');
 const input=Array.isArray(group.records)?group.records:null;
 if(input&&input.length>4000)return unknown('分红记录超过原有界展示预算');
 const refs=(Array.isArray(bundle.sourceRefs)?bundle.sourceRefs:[]).filter(r=>r?.source==='eastmoney:dividendEvents'&&hash(r.sha256)&&instant(r.receivedAt)&&r.receivedAt<=bundle.decisionAt)
  .map(r=>({sha256:r.sha256,receivedAt:r.receivedAt,url:sourceUrl(r.url,symbol)}));
 if(input?.length&&!refs.length)return unknown('原始分红报告引用缺失，未仅凭数字形成结论');
 const rows=[];
 for(const item of input||[]){
  if(!record(item)||item.symbol!==symbol||!hash(item.sourceRecordId)||!instant(item.knownAt)||item.knownAt<status.startedAt||item.knownAt>status.observedAt||item.knownAt>result.asOf)
   return unknown('分红记录证券、原行身份或首次取得时点不匹配');
  if(rows.length<50)rows.push({sourceRecordId:item.sourceRecordId,knownAt:item.knownAt,planText:text(item.planText),progress:text(item.progress),
   reportDate:day(item.reportDate),planNoticeDate:day(item.planNoticeDate),noticeDate:day(item.noticeDate),publishDate:day(item.publishDate),
   equityRecordDate:day(item.equityRecordDate),exDividendDate:day(item.exDividendDate),
   pretaxBonusRmb:typeof item.pretaxBonusRmb==='number'&&Number.isFinite(item.pretaxBonusRmb)?item.pretaxBonusRmb:null});
 }
 return {status:group.status==='observed-unverified'&&group.coverage?.complete===true?'archived-unverified':group.status==='partial'?'partial':'unknown',
  reason:'仅本次封存供应商资料；当前适用、完整公司行动范围与实际到账均未认证',rows,rowCount:input?.length??null,
  declaredCount:count(group.coverage?.declaredCount),fetchedCount:count(group.coverage?.fetchedCount),complete:group.coverage?.complete===true,
  viewedAt:result.asOf,decisionAt:bundle.decisionAt,recordedAt:bundle.recordedAt,observedAt:status.observedAt,bundleHash:bundle.hash,refs,
  provider,source:'eastmoney',canTrade:false,canNotify:false};
}
const facts=entries=>h('dl',{class:'fy-facts'},entries.map(([label,value])=>h('div',{class:'fy-fact'},h('dt',{},label),h('dd',{},value===null?'未知':String(value)))));
export function archivedDividendPanel(ctx,{symbol,signal,isCurrent=()=>true}={}){
 const details=h('details',{class:'fy-details','data-dividend-evidence':symbol}),output=h('div',{class:'fy-stack','aria-live':'polite'}),status=note('展开后只读取已归档资料；不补采行情或公告。');
 const provider=h('select',{'aria-label':'分红证据档案来源'},h('option',{value:'eastmoney'},'东方财富档案（默认）'),h('option',{value:'tencent'},'腾讯历史档案'));
 let generation=0,request=null;
 const allowed=()=>ctx.role==='edit'&&!signal?.aborted&&isCurrent()&&details.isConnected;
 function clear(message){generation++;request?.abort();request=null;output.replaceChildren();if(message)status.textContent=message;}
 function paint(view){
  output.replaceChildren(note(view.reason));
  if(!view.bundleHash)return;
  const shown=x=>x===null?'未知':String(x);
  output.append(facts([['归档路径',view.provider==='eastmoney'?'东方财富':'腾讯历史'],['分红报告供应商','东方财富 · 未独立核实 · 非实时'],
   ['原证据决策截点',dateTime(view.decisionAt)],['原封存时间',dateTime(view.recordedAt)],['实际取得报告',dateTime(view.observedAt)],
   ['本次查询截点',dateTime(view.viewedAt)],['报告范围',view.complete?'供应商声明范围内完整，非所有公司行动':'不完整或未知'],
   ['已取 / 声明记录',shown(view.fetchedCount)+' / '+shown(view.declaredCount)],['当前适用与实际现金到账','未知，不与登记日或除权日混同']]),
   h('p',{class:'fy-muted'},'封存证据 '+view.bundleHash));
  for(const row of view.rows)output.append(h('article',{class:'fy-item'},h('strong',{},row.planText||'分红计划文本未知'),
   facts([['供应商进度原文',row.progress],['报告期原日期',row.reportDate],['计划公告原日期',row.planNoticeDate],['公告原日期',row.noticeDate],['披露原日期',row.publishDate],
    ['计划权益登记日',row.equityRecordDate],['计划除权除息日',row.exDividendDate],['系统首次取得本行',dateTime(row.knownAt)],
    ['税前分红原字段 PRETAX_BONUS_RMB',row.pretaxBonusRmb===null?null:String(row.pretaxBonusRmb)]]),
   note('这里只展示供应商日期标签（YYYY-MM-DD），未认证精确发布时间；未来计划日期不是未来已知信息。税前数值保留原数值，计量基数未认证，不换算总额或每股金额；计划、实施字样与账户现金到账分别核验。'),
   h('small',{class:'fy-muted'},'原行指纹 '+row.sourceRecordId)));
  if(!view.rows.length)output.append(note(view.complete&&view.rowCount===0?'该供应商返回范围内为0条；不证明不存在分红或其他公司行动。':'尚无可展示记录；缺证不解释为0或没有分红。'));
  if(view.rowCount>view.rows.length)output.append(note('显示前 '+view.rows.length+' / '+view.rowCount+' 条归档记录，其余未在本面板展开。'));
  output.append(h('details',{class:'fy-details'},h('summary',{},'原报告来源与指纹'),...view.refs.map(ref=>h('p',{},dateTime(ref.receivedAt)+' · '+ref.sha256+' · ',ref.url?safeLink(ref.url,'查看原供应商查询来源'):h('span',{},'来源地址未通过公开地址核验')))));
 }
 async function read(){
  clear();if(!details.open)return;
  if(!allowed()){status.textContent='需要当前原编辑身份才能读取私人研究档案。';return;}
  const turn=generation,selected=provider.value;request=new AbortController();const activeRequest=request;
  status.textContent='正在读取 '+(selected==='eastmoney'?'东方财富':'腾讯历史')+' 路径的既有档案…';
  try{
   const reply=await ctx.api('/api/research/stock-observations?'+new URLSearchParams({symbol,provider:selected}),{signal:activeRequest.signal});
   if(!allowed()||!details.open||generation!==turn||selected!==provider.value||activeRequest.signal.aborted)return;
   const view=projectArchivedDividends(reply,{symbol,provider:selected});paint(view);status.textContent=view.status==='empty'?'该路径尚无已归档资料。':view.status==='unknown'?'分红证据未知，请查看原核验原因。':view.status==='partial'?'原归档范围不完整，请核对覆盖。':'已读取原封存资料；不是新采集或实时结论。';
  }catch(error){if(generation===turn&&!activeRequest.signal.aborted&&details.isConnected){output.replaceChildren();status.textContent=allowed()?'原档案读取失败，请重新核验；未沿用旧结论。':'当前授权已失效，原分红详情已清空。';}}
 }
 details.addEventListener('toggle',()=>{if(details.open)void read();else clear('已收起并清空详情，未发起任何采集或结算。');});
 provider.addEventListener('change',()=>{if(details.open)void read();else clear();});
 signal?.addEventListener('abort',()=>clear('原观察已关闭或授权变化，详情已清空。'),{once:true});
 details.append(h('summary',{},'已归档分红事项'),field('研究档案来源（不是实时行情源）',provider),status,output);
 return details;
}
