import { h, button, note } from './ui.js';
import { linkedPage,sampleFor } from './shortline/context.mjs';
import { activeBook,selectBook,bookHeaders,replaceArchive } from './shortline/book-session.mjs';
import { thsStockLink,thsBoardLink } from './shortline/quote-links.mjs';
import { archivedStockQuote } from './market-evidence.js';
import { onResearchRead } from './automatic-research.js';
import { rowsFrom,recoveryDisclosure,selectResearchPicks } from './market.js';
import {attachStationCards} from './station-cards.mjs';

const endpoint='/api/research/shortline';
const pages={
  overview:'短线研究总览',new:'自动战法校验',checks:'校验记录',library:'战法因子库',trades:'交易样本学习',
  backtest:'K线样本回测',review:'结构化复盘',mistakes:'交易纪律与错题',versions:'参数验证与审批',setup:'开始使用与账户',settings:'研究参数与黑名单',import:'数据导入向导',journal:'复盘日志与导出',structure:'题材梯队与高标',pressure:'公告压力与筹码',dictionary:'因子代号词典'
};
const writeRequired='当前为研究副本，请在主实例保存或同步。';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stockCode=v=>/^\d{6}$/.test(String(v||'')) ? String(v) : '';
function day(v){
  const s=String(v||'').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)))return '';
  return new Date(s).toISOString().slice(0,10)===s?s:'';
}
export function researchTarget(ctx,archive){
  const native=ctx.state||{};
  const pools=[
    [native.pool,native.snapshotFieldDays?.pool],
    [native.dashboard?.rows,native.snapshotFieldDays?.dashboard||native.dashboard?.snapshotDay],
    [native.trendPool,native.snapshotFieldDays?.trendPool]
  ].flatMap(([pool,sourceDay])=>rowsFrom(pool).map(row=>({...row,sourceDay})));
  const selected=stockCode(ctx.stock), chosen=selected?pools.find(r=>r.code===selected):pools[0];
  const code=selected||selectResearchPicks(native).items[0]?.code||chosen?.code||stockCode(archive.checks?.at(-1)?.code)||stockCode(archive.bars?.find(b=>b.role==='stock')?.code);
  const codeDay=day(chosen?.tradeDate)||day(chosen?.quoteDate)||day(chosen?.poolDay);
  return {code,date:day(native.closeSession?.day)||(code===chosen?.code?codeDay||day(chosen?.sourceDay):'')||(!chosen?day(native.snapshotDay):''),name:chosen?.name||''};
}
function storedOn(state,code,date) {
  const source=state.v6Observation;
  if(!source||source.code!==code)return false;
  if(date&&source.day!==date)return false;
  const age=Date.now()-Number(source.observedAtMs);
  return Number.isFinite(age)&&age>=0&&age<60_000;
}
// Store only request timestamps. Evidence, account records and authentication remain in V6.
const retryWindow=60_000;
export function createResearchSession(ctx,state,book=activeBook()){
  const inFlight=new Map(),recentLoads=new Map();
  function active(){
    if(ctx.signal?.aborted)throw new DOMException('已离开研究页面','AbortError');
    if(!ctx.canEdit)throw Error('当前设备需要研究编辑授权');
  }
  function accept(incoming){
    if(!incoming||incoming.book?.id!==undefined&&incoming.book.id!==book||
       incoming.permissions?.role!==undefined&&incoming.permissions.role!=='edit'||
       state.book?.id===book&&(!Number.isSafeInteger(incoming.revision)||incoming.book?.id!==book))
      throw Error('研究档案的账户或版本不匹配，请重新读取。');
    if(!Number.isSafeInteger(state.revision)||incoming.revision>=state.revision)replaceArchive(state,incoming);
  }
  // A page change can leave the previous read briefly occupying the worker.
  // Retry only a refused GET, never a mutation or an authorization failure.
  async function readArchive(headers=bookHeaders(book)){
    for(let attempt=0;;attempt++){
      active();
      try{
        const data=await ctx.api(endpoint,{signal:ctx.signal,headers,retryWorkspaceBusy:false});
        active();
        return data;
      }catch(error){
        if(attempt>=4||error.status!==503||error.body?.code!=='WORKSPACE_BUSY')throw error;
        active();
        await new Promise((resolve,reject)=>{
          const cancel=()=>{clearTimeout(timer);reject(new DOMException('已离开研究页面','AbortError'));};
          const timer=setTimeout(()=>{
            ctx.signal?.removeEventListener('abort',cancel);
            resolve();
          },150*2**attempt);
          ctx.signal?.addEventListener('abort',cancel,{once:true});
        });
      }
    }
  }
  async function refresh(){
    const data=await readArchive();
    accept(data.state);
    return state;
  }
  async function save(action,payload,attempt=0,isCurrent=()=>true){
    active();
    if(!state.permissions?.canWrite)throw Error(writeRequired);
    const revision=state.revision;
    try{
      const data=await ctx.api(endpoint,{method:'POST',signal:ctx.signal,headers:bookHeaders(book),body:{revision:state.revision,action,payload}});
      active();
      if(action==='review:note'&&(data?.ok!==true||data.state?.revision!==revision+1||
        data.state.book?.id!==book||data.result?.text!==String(payload.text??'').trim().slice(0,4000)||
        !data.result?.id||!data.state?.notes?.some(n=>n.id===data.result.id&&n.date===payload.date&&
          n.kind===payload.kind&&n.text===data.result.text)))throw Error('批注回执无法核对。');
      accept(data.state);
      if(data.maintenance?.length)ctx.notify?.('档案已保存。'+data.maintenance.join('、'));
      return data.result;
    }catch(error){
      // Keep an obsolete automatic selection from replaying after a newer manual sync.
      if(error.status===409){await refresh();if(action==='v6:sync'&&attempt<2&&state.permissions?.canWrite&&isCurrent())return save(action,payload,attempt+1,isCurrent);throw Error('另一台设备已更新档案，已重读最新版本，请重新核对后保存。');}
      // Lost acknowledgements are ambiguous. A second POST could duplicate a note.
      if(action==='review:note'&&error.name!=='AbortError'&&(!error.status||error.status>=500)){
        active();
        let recovered=false;
        try{await refresh();recovered=true;}
        catch(readError){
          if([401,403].includes(readError.status)||readError.name==='AbortError')throw readError;
        }
        throw Object.assign(Error(recovered?
          '批注保存结果未确认，已重读当前账户。请关闭窗口核对复盘归档，未自动重发。':
          '批注保存结果未确认，请先恢复连接并刷新研究档案，未自动重发。'),
          {uncertainNote:true,recovered});
      }
      throw error;
    }
  }
  async function loadEvidence(code,date,force=false,isCurrent=()=>true){
    active();
    if(!stockCode(code)||date&&!day(date))throw Error('请输入六位股票代码与有效交易日');
    if(book==='demo')return {code,day:date,reused:true};
    const key=code+'/'+(date||'latest'),now=Date.now();
    if(inFlight.has(key))return inFlight.get(key);
    if(!force && (storedOn(state,code,date)||state.v6Observation?.code===code&&(!date||state.v6Observation.day===date)&&recentLoads.has(key)&&now-recentLoads.get(key)<retryWindow))return {code,day:date||state.v6Observation?.day,reused:true};
    if(!state.permissions?.canWrite)return {code,day:date,replica:true,reused:true};
    const request=save('v6:sync',{code,...(date?{day:date}:{})},0,isCurrent).then(result=>{
      for(const [k,t] of recentLoads)if(now-t>=retryWindow)recentLoads.delete(k);
      recentLoads.set(key,Date.now());
      return result;
    }).finally(()=>inFlight.delete(key));
    inFlight.set(key,request);
    return request;
  }
  async function readView(view){
    const data=await readArchive({...bookHeaders(book),'X-V6-Research-View':view});
    return data.result;
  }
  return {refresh,readView,save,loadEvidence};
}
export async function stockCheckAt(ctx,code,row,signal,chartDay){
  if(!ctx.canEdit||!stockCode(code)||signal.aborted)return null;
  // A public quote drawer is never hydrated from the synthetic workbook.
  if(activeBook()==='demo')return {code,date:day(row?.poolDay)||day(row?.tradeDate)||day(row?.quoteDate),demo:true};
  const state={},scoped=Object.create(ctx);
  Object.defineProperty(scoped,'signal',{value:signal});
  const api=createResearchSession(scoped,state);
  await api.refresh();
  const sourceDate=day(row?.poolDay)||day(row?.tradeDate)||day(row?.quoteDate)||day(chartDay);
  // The daily archive cannot be synchronised until the server's 15:10 close gate.
  // The intraday drawer reads existing research without writing or starting a second collection.
  const unfinished=sourceDate&&Date.parse(sourceDate+'T15:10:00+08:00')>Date.now();
  const result=unfinished?{code,day:sourceDate,reused:true,replica:!state.permissions?.canWrite}:await api.loadEvidence(code,sourceDate);
  if(signal.aborted)return null;
  const checkedDay=sourceDate||day(result?.day)||(state.v6Observation?.code===code?day(state.v6Observation.day):'');
  // A read-only replica can display its latest dated assessment for this stock.
  const records=(state.checks||[]).filter(c=>c.code===code&&(!checkedDay||c.date===checkedDay));
  const record=records.sort((a,b)=>b.date.localeCompare(a.date)||String(b.createdAt||'').localeCompare(String(a.createdAt||'')))[0];
  const previousRecord=record?null:(state.checks||[]).filter(c=>c.code===code&&day(c.date)&&c.date<checkedDay&&
    c.status&&c.createdAt&&Number.isFinite(Date.parse(c.createdAt))&&Date.parse(c.createdAt)<=Date.now())
    .sort((a,b)=>b.date.localeCompare(a.date)||Date.parse(b.createdAt)-Date.parse(a.createdAt))[0];
  const quote=archivedStockQuote(state.bars,code,checkedDay||undefined);
  const obs=state.v6Observation?.code===code&&state.v6Observation.day===checkedDay?state.v6Observation:null;
  return {code,date:checkedDay||record?.date||'',minuteBars:obs?.minuteBars||[],themes:obs?.stock?.themes||[],record,previousRecord,quote,recovery:state.marketRecovery,missing:result?.missing||[],replica:!!result?.replica};
}
function download(name,content,type){
  const url=URL.createObjectURL(new Blob([content],{type:type||'text/plain;charset=utf-8'}));
  const a=h('a',{href:url,download:name});a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function modalFor(ctx,session,wrap){
  return (title,html,submit)=>{
    if(ctx.signal.aborted)return;
    if(submit&&!session.permissions?.canWrite){ctx.notify(writeRequired,'error');return;}
    wrap.querySelector('dialog')?.remove();
    const dialog=h('dialog',{class:'fy-shortline-modal','aria-label':title}),error=note('','error');
    const close=()=>dialog.close();
    const fields=h('div',{class:'fy-shortline-fields'});
    fields.innerHTML=html;
    const confirm=submit?h('button',{class:'fy-button primary',type:'submit'},'确认保存'):null;
    const form=h('form',{},h('header',{class:'fy-inline'},h('h2',{},title),button('关闭',close,'quiet')),fields,error,
      h('div',{class:'fy-inline'},submit?button('取消',close,'quiet'):null,confirm));
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(!submit||confirm.disabled)return;
      confirm.disabled=true;
      try{await submit(new FormData(form));if(dialog.open)dialog.close();}
      catch(e){
        if(!ctx.signal.aborted)error.textContent=e.message;
        if(e.uncertainNote)confirm.dataset.uncertain='true';
      }
      finally{confirm.disabled=confirm.dataset.uncertain==='true';}
    });
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.append(form);wrap.append(dialog);dialog.showModal();
  };
}
async function renderer(page){
  if(page==='setup')return (await import('./shortline/preflight.mjs')).renderPreflight;
  if(page==='dictionary')return (await import('./shortline/preflight.mjs')).renderDictionary;
  if(page==='settings')return (await import('./shortline/settings.mjs')).renderSettings;
  if(page==='import')return (await import('./shortline/import-wizard.mjs')).renderImport;
  if(page==='journal')return (await import('./shortline/journal.mjs')).renderJournal;
  if(page==='structure')return (await import('./shortline/structure.mjs')).renderStructure;
  if(page==='pressure')return (await import('./shortline/pressure.mjs')).renderPressure;
  if(page==='overview')return (await import('./shortline/overview.mjs')).renderOverview;
  if(['new','checks','library'].includes(page)){
    const {renderMarket}=await import('./shortline/market.mjs');
    return ui=>renderMarket(ui,page==='checks'?'check':page);
  }
  if(page==='backtest'){
    const {renderBacktest}=await import('./shortline/backtest.mjs');
    return renderBacktest;
  }
  if(['trades','versions'].includes(page)){
    const {renderLearning}=await import('./shortline/learning.mjs');
    return ui=>renderLearning(ui,page);
  }
  const {renderReview}=await import('./shortline/review.mjs');
  return ui=>renderReview(ui,page);
}
export async function renderShortline(route,ctx){
  const page=route.sub.replace(/^shortline-/,''),state={};
  if(!ctx.canEdit||!Object.hasOwn(pages,page))throw Error('该研究入口需要编辑权限');
  const book=activeBook(),session=createResearchSession(ctx,state,book);
  const [render]=await Promise.all([renderer(page),session.refresh()]);
  const wrap=h('section',{class:'fy-stack fy-shortline-space'}),body=h('div',{class:'fy-shortline-sheet'});
  const shadow=body.attachShadow({mode:'open'}),root=h('div',{class:'sheet-body'});
  if(page==='overview'){root.classList.add('shortline-overview');shadow.append(h('link',{rel:'stylesheet',href:'/nova/shortline/overview.css'}));}
  shadow.append(h('link',{rel:'stylesheet',href:'/nova/shortline-sheet.css'}),h('link',{rel:'stylesheet',href:'/nova/shortline-theme.css'}),root);
  attachStationCards(root,{route:'lab/shortline-'+page,scope:'shadow',signal:ctx.signal});
  const target=stockCode(route.code)?{code:route.code,date:day(route.date)}:book==='demo'?{code:state.bars?.find(b=>b.role==='stock')?.code||'',date:state.market?.at(-1)?.date||''}:researchTarget(ctx,state);
  if(day(route.date))target.date=day(route.date);
  if(page==='overview'&&!day(route.date)&&day(state.marketRecovery?.referenceDay))target.date=state.marketRecovery.referenceDay;
  const syncStatus=note(''),statusText=(message)=>{if(!ctx.signal.aborted)syncStatus.textContent=message;};
  const recoveryBox=h('div',{},recoveryDisclosure(state));
  const updateRecovery=()=>{if(ctx.signal.aborted)return;const open=recoveryBox.firstChild?.open;const replacement=recoveryDisclosure(state);replacement.open=!!open;recoveryBox.replaceChildren(replacement);};
  const ui={state,root,stock:target.code,date:target.date,sampleFilter:sampleFor(book,route.sample),strategy:route.strategy||'',factor:route.factor||'',ref:route.ref||'',esc,download,
    setSample(value){ui.sampleFilter=sampleFor(book,value);},modal:modalFor(ctx,state,wrap),
    switchBook(id,page='overview'){selectBook(id);ctx.navigate('lab','shortline-'+page);},
    readView:session.readView,
    async demo(){
      try{
        const archive={},practice=createResearchSession(ctx,archive,'demo');
        await practice.refresh();if(!archive.demoVersion)await practice.save('book:demo',{});
        ui.switchBook('demo','overview');
      }catch(e){if(!ctx.signal.aborted)ui.toast(e.message);}
    },
    async save(action,payload){
      try{const result=await session.save(action,payload);updateRecovery();return result;}
      catch(error){
        if(error.uncertainNote&&error.recovered&&!ctx.signal.aborted){updateRecovery();render(ui);}
        throw error;
      }
    },
    open(page,options={}){
      if(Object.hasOwn(pages,page))ctx.navigate('lab',linkedPage(page,{code:ui.stock,date:ui.date,sample:ui.sampleFilter,...options}));
    },
    toast:(message)=>{if(!ctx.signal.aborted)ctx.notify(message);},
    async refresh(){await session.refresh();if(!ctx.signal.aborted){updateRecovery();render(ui);}},
    async loadEvidence(code,date,force=false){
      const turn=selectionTurn,result=await session.loadEvidence(code,date,force,()=>turn===selectionTurn);
      if(!ctx.signal.aborted&&turn===selectionTurn){
        updateRecovery();
        const retrieved=day(result?.day)||day(date);
        if(!ui.date&&retrieved)ui.date=retrieved;
        statusText(evidenceStatus(code,retrieved,result));
      }
      return result;
    }};
  function evidenceStatus(code,retrieved,result){
    return [code,retrieved,result?.degraded?'行情源重试中，显示已归档证据':result?.replica?'只读副本':result?.reused?'使用已读取的档案':'已读取同期研究档案',codeField.value!==code?'输入尚未同步':''].filter(Boolean).join(' · ');
  }
  const codeField=h('input',{type:'text',inputmode:'numeric',maxlength:6,pattern:'[0-9]{6}',value:target.code,placeholder:'六位股票代码','aria-label':'同步行情代码'});
  let syncing=false,selectionTurn=0,manualTarget=null;
  const sync=button('重新同步行情',async()=>{
    if(syncing||ctx.signal.aborted||!ctx.canEdit||!state.permissions?.canWrite)return;
    const code=codeField.value,date=ui.date;
    if(!stockCode(code)){statusText('请输入六位股票代码');codeField.focus();return;}
    syncing=true;sync.disabled=true;const turn=++selectionTurn;
    try{
      const result=await ui.loadEvidence(code,date,true);
      if(ctx.signal.aborted||turn!==selectionTurn)return;
      ui.stock=code;ui.date=day(result?.day)||date;manualTarget={code,date:ui.date};
      updateStockLinks();render(ui);
    }
    catch(e){statusText(e.message);}
    finally{syncing=false;sync.disabled=!ctx.canEdit||!state.permissions?.canWrite;}
  },'quiet');
  sync.disabled=!state.permissions?.canWrite||book==='demo';
  const reload=button('刷新研究档案',async()=>{reload.disabled=true;try{await ui.refresh();statusText('已读取当前服务保存的研究档案');}catch(e){statusText(e.message);}finally{reload.disabled=false;}},'quiet');
  const select=h('select',{'aria-label':'当前研究账户'},(state.books||[]).map(b=>h('option',{value:b.id},b.name)));
  select.value=book;select.addEventListener('change',()=>ui.switchBook(select.value,page));
  const controls=h('div',{class:'fy-inline'},select,...(book==='demo'?[]:[codeField,sync]),reload,button('账户与初始化',()=>ui.open('setup'),'quiet'));
  wrap.append(h('header',{class:'fy-card fy-shortline-head'},h('div',{},h('h1',{},pages[page]),syncStatus),h('details',{class:'fy-details'},h('summary',{},'切换标的或账户'),controls)),recoveryBox,body);
  statusText(state.permissions?.canWrite?[target.code,target.date,'V6 自动同步'].filter(Boolean).join(' · '):'当前副本提供已保存档案的只读核查。');
  if(book==='demo'){
    recoveryBox.hidden=true;
    statusText('教学演示 · 此账户的记录和绩效独立保存');
  }
  if(page==='setup'&&(!state.trades?.length||!state.bars?.length)){
    const guide=h('details',{class:'fy-details fy-shortline-guide'},h('summary',{},'旧资料、个人交易与教学演示'),
      button('导入 K 线或同花顺数据',()=>ui.open('import'),'quiet'),button('录入交易样本',()=>ui.open('trades'),'quiet'),
      state.permissions?.canWrite?button('载入独立演示库',()=>ui.demo(),'quiet'):null);
    wrap.insertBefore(guide,body);
  }
  root.addEventListener('click',e=>{
    if(e.target.closest?.('[data-read-research-notices]'))import('./shortline/web-notices.mjs').then(m=>m.readNotices(ui,ctx,book)).catch(err=>ui.toast(err.message));
  });
  let stockLinks=null;
  function updateStockLinks(){
    if(!ui.stock||!['new','structure','backtest','pressure','review','journal','trades'].includes(page))return;
    const links=[['new','战法校验'],['structure','题材梯队'],['backtest','历史回测'],['pressure','公告与筹码'],['journal','交易与复盘日志']];
    const obs=state.v6Observation,stock=obs?.code===ui.stock&&obs.day===ui.date?obs.stock:null;
    const theme=stock?.theme&&{name:stock.theme,refs:stock.themeRefs,kind:/行业/.test(stock.themeBasis)?'industry':'theme'};
    const quotes=book==='demo'?[]:[thsStockLink(ui.stock),theme&&thsBoardLink(theme)].filter(Boolean);
    if(!stockLinks){stockLinks=h('nav',{class:'fy-inline','aria-label':'同一标的联动'});wrap.insertBefore(stockLinks,body);}
    stockLinks.replaceChildren(h('strong',{},ui.stock),
      ...links.filter(([k])=>k!==page).map(([k,label])=>button(label,()=>ui.open(k),'quiet')),
      ...quotes.map(q=>h('a',{href:q.url,target:'_blank',rel:'noopener noreferrer'},q.label)));
  }
  updateStockLinks();
  if(!ui.date)ui.date=day(state.market?.at(-1)?.date)||'';
  if(!ctx.signal.aborted)render(ui);
  // Render the archive and cold-start actions first. A slow provider may finish
  // after the researcher has already started editing or moved to another page.
  if(book!=='demo'&&!ctx.signal.aborted){
    let running=false,editing=false;
    root.addEventListener('input',()=>{editing=true;});
    root.addEventListener('change',()=>{editing=true;});
    onResearchRead(ctx,async()=>{
      if(running||syncing||editing||ctx.signal.aborted||wrap.querySelector('dialog[open]'))return;
      const focused=shadow.activeElement;
      if(focused?.matches('input,textarea,select,[contenteditable]'))return;
      const targetNow=manualTarget||(stockCode(route.code)?target:researchTarget(ctx,state));
      const turn=selectionTurn,inputAtStart=codeField.value;
      if(!targetNow.code)return;
      running=true;
      try{
        const result=await ui.loadEvidence(targetNow.code,targetNow.date);
        if(ctx.signal.aborted||turn!==selectionTurn||editing||wrap.querySelector('dialog[open]')||shadow.activeElement?.matches('input,textarea,select,[contenteditable]'))return;
        ui.stock=targetNow.code;ui.date=day(result?.day)||targetNow.date;
        if(!manualTarget&&codeField.value===inputAtStart)codeField.value=ui.stock;
        updateStockLinks();statusText(evidenceStatus(ui.stock,ui.date,result));
        if(!result?.reused&&!result?.degraded)render(ui);
      }catch(error){if(!ctx.signal.aborted&&turn===selectionTurn)statusText('已保留本次档案，联网后自动重读 · '+error.message);}
      finally{running=false;}
    });
  }
  return wrap;
}
