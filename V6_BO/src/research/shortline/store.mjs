import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import evidence from '../../core/bounded-evidence-json.js';
import workspaceStore from '../../core/research-workspace-store.js';
import accountLock from '../../core/account-process-lock.js';
import marketData from '../../core/market-data-center.js';
import archiveCapacity from '../shortline-archive-capacity.js';
import decisionPlans from '../../core/paper-decision-plan.js';
import governance from '../../core/fayo-research-governance.js';
import {mutate} from './engine.mjs';
import minuteArchive from '../shortline-minute-archive.js';
import windowTurnover from '../shortline-window-turnover.js';
import {bookIdOk,booksOf,bookPath,createBook} from './workbooks.mjs';
import {seedDemo} from './demo.mjs';
import {mergePressureHistory} from '../../core/shortline-pressure.mjs';
import {observeDerivedFactors} from '../../core/shortline/derived-factor-observations.mjs';
import {learningSnapshot} from '../../core/shortline/learning.mjs';
import {dictionaryVersion,factorPacket,factorDictionary} from '../../core/shortline-factor-dictionary.mjs';

const catalogFile=fileURLToPath(new URL('../../core/shortline-factor-catalog.json',import.meta.url));
const arrays=['market','marketHistory','checks','plans','trades','explanations','candidates','versions','notes','bars','corrections','checkins'];
const {MAX_ARCHIVE_BYTES:archiveLimit,capacityState,encodeArchive,assertExtendedArchiveHeadroom}=archiveCapacity;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
// Optional internal read evidence stays outside the research state and public
// response. It describes the exact bytes accepted by this native reader.
const readReceipts=new WeakMap(),archiveCapacities=new WeakMap();
const error=(message,httpStatus)=>Object.assign(new Error(message),{httpStatus});
function initial(scope='live'){
  return {scope,revision:0,schemaVersion:1,researchOnly:true,canTrade:false,canNotify:false,...Object.fromEntries(arrays.map(k=>[k,[]]))};
}
function load(root,scope='live',includeReadReceipt=false){
  const file=path.join(workspaceStore.privateRoot(root),'research.json');
  let fd;
  try {
    fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  } catch(e){if(e.code==='ENOENT')return initial(scope);throw e;}
  try{
    const stat=fs.fstatSync(fd);
    if(!stat.isFile()||stat.mode&0o077||stat.size>archiveLimit)throw Error();
    assertExtendedArchiveHeadroom(stat.size,'read');
    const raw=fs.readFileSync(fd),{digest,state}=JSON.parse(raw.toString('utf8'));
    if(hash(state)!==digest||state.schemaVersion!==1||!Number.isSafeInteger(state.revision)||state.revision<1||arrays.some(k=>!Array.isArray(state[k])))throw Error();
    if((state.scope||'live')!==scope)throw Error();
    state.scope=scope;
    attachMinuteBars(root,state);
    archiveCapacities.set(state,capacityState(raw.length));
    if(includeReadReceipt)readReceipts.set(state,Object.freeze({schemaVersion:1,
      sha256:createHash('sha256').update(raw).digest('hex'),bytes:raw.length,revision:state.revision}));
    return state;
  }catch(e){if(e?.code==='SHORTLINE_ARCHIVE_MEMORY_PRESSURE')throw e;throw error('私有研究档案校验失败，请检查受控备份',503);}finally{fs.closeSync(fd);}
}
// Bind the selected day for validation and learning without copying minute
// arrays into research.json, its digest, or unrelated background writes.
function minuteRoot(root,state){
  if(!state.minuteGeneration)return root;
  if(!/^[a-f0-9-]{36}$/.test(state.minuteGeneration))throw error('分钟档案代次无效',503);
  return path.join(root,'minute-generations',state.minuteGeneration);
}
function attachMinuteBars(root,state){
  const obs=state.v6Observation;
  if(!obs)return;
  let rows;
  Object.defineProperty(obs,'minuteBars',{configurable:true,enumerable:false,get(){
    return rows??=minuteArchive.readMinuteBars(minuteRoot(root,state),obs);
  }});
}
function responseState(state,catalog,replica){
  const obs=state.v6Observation;
  return {...state,...(obs?{v6Observation:{...obs,minuteBars:obs.minuteBars||[]}}:{}),catalog,permissions:{role:'edit',replica,canWrite:!replica}};
}
function checkFingerprint(check){
  const {id,createdAt,observedAt,asOf,sourceFingerprint,...facts}=check;
  return hash(facts);
}
async function syncAdapters(){
  const [{default:source},{default:paper}]=await Promise.all([import('../shortline-v6-data.js'),import('../shortline-paper-import.js')]);
  return {applySource:source.applyShortlineV6Source,readSettlements:paper.importSettledPaperTrades};
}
function applySnapshot(state,snapshot,{applySource,readSettlements},root,mainBook,beforeCommit){
  const {minuteBars=[],bars=[],...capture}=snapshot;
  const daily=[],minutes=[...minuteBars];
  for(const row of bars){
    if(['stock','sector'].includes(row.role)&&['1m','5m'].includes(row.period))minutes.push(row);
    else daily.push(row);
  }
  const minuteReport=minutes.length?minuteArchive.saveMinuteBars(minuteRoot(root,state),capture,minutes,{beforeCommit}):{added:0,confirmed:0,conflicts:0};
  const info=applySource(state,{...capture,bars:daily});
  mergePressureHistory(state,capture.stock?.pressure);
  if(minuteReport.conflicts)info.missing=[...(info.missing||[]),'分钟行情与首次冻结值冲突 '+minuteReport.conflicts+' 条，使用首次记录'];
  // Only the account service's sealed fills can create a tagged paper sample.
  // The request cannot choose an account file, inject trades or supply an as-of clock.
  const settlements=mainBook?readSettlements(state):{imported:0,exitDays:[]};
  const {code,day,stock={},name,observedAt,latestClosedDay}=snapshot;
  const latestClosed=snapshot.latestClosed===true&&day===latestClosedDay;
  state.v6Observation={code,day,name:name||stock.name||code,stock,observedAt,observedAtMs:snapshot.observedAtMs,latestClosed,latestClosedDay:latestClosedDay||null,
    asOf:latestClosed?observedAt:day+' 15:00',missing:info.missing||[],evidence:info.evidence||[]};
  attachMinuteBars(root,state);
  const derived=observeDerivedFactors(state,state.v6Observation);
  if(Object.keys(derived).length){
    stock.factorEvidence={...stock.factorEvidence,...derived};
    stock.factorCodes=[...new Set([...(stock.factorCodes||[]),...Object.keys(derived)])];
    state.v6Observation.evidence=[...state.v6Observation.evidence,...Object.values(derived).map(e=>e.text)];
  }
  const record=mutate(state,'check',{date:day,code,name:state.v6Observation.name});
  const fingerprint=checkFingerprint(record);
  const prior=state.checks.slice(0,-1).find(c=>c.sourceFingerprint===fingerprint);
  if(prior)state.checks.pop();
  else record.sourceFingerprint=fingerprint;
  const candidate=mutate(state,'learn:auto-candidate',{});
  for(const exitDay of new Set(settlements.exitDays||[]))if(exitDay!==day)refreshDailyReview(state,exitDay);
  const note=refreshDailyReview(state,day);
  state.v6Observation.windowTurnover=windowTurnover.compareWindowTurnover(minuteRoot(root,state),state.v6Observation,process.env.V6_RESEARCH_CALENDAR_FILE||undefined);
  return {...info,minuteReport,settlements,code,day,name:state.v6Observation.name,stock,missing:state.v6Observation.missing,
    observedAt,checkId:(prior||record).id,reviewId:note.id,candidateId:candidate?.id||null};
}
function refreshDailyReview(state,day){
  const note=mutate(state,'review:generate',{date:day,period:'day',depth:'brief'});
  const previous=state.notes.slice(0,-1).find(n=>n.kind===note.kind&&n.period===note.period&&n.date===day&&n.text===note.text);
  if(previous){state.notes.pop();return previous;}
  note.source='V6 自动复盘';
  return note;
}
function affectedDay(state,action,result){
  if(action==='learn:trade')return result.exitDate;
  if(action==='journal:flat')return result.end||result.endDate||result.date;
  if(action==='import:ths'&&result.count>0)return result.days?.at(-1);
  if(['review:note','review:checkin','check','market'].includes(action))return result.date;
  if(action==='k:correct')return result.date?.slice(0,10);
  // Each CSV is one research batch. Refresh its latest observation day;
  // historical dates and periods remain individually queryable on demand.
  if(action==='k:import'&&result.count>0){
    return state.bars.slice(-result.count).reduce((day,b)=>day>b.date.slice(0,10)?day:b.date.slice(0,10),'');
  }
}
function persist(dir,state,{previousCandidateIds=state.candidates.map(c=>c.id),now=Date.now(),beforeCommit}={}){
  const research={...state,dictionaryVersion};
  governance.registerModelTrials(research,previousCandidateIds,{now});
  governance.closeModelTrials(research,{now});
  delete state.catalog;
  delete state.permissions;
  state.revision++;
  const packet=encodeArchive(state);
  if(beforeCommit)beforeCommit();
  marketData.atomicWrite(path.join(dir,'research.json'),packet.raw,{beforeRename:beforeCommit});
  archiveCapacities.set(state,packet.archiveCapacityState);
}

// An internal projection of V6's append-only manual ledger. Its clock and root
// are supplied by the native service. Browsers cannot submit this operation.
export async function syncManualLedger(root,ledgerRoot,accountDir,{beforeCommit}={}){
  const authorize=()=>{
    try{if(beforeCommit===undefined||typeof beforeCommit==='function'&&beforeCommit()===true)return true;}catch{}
    throw Object.assign(Error('编辑授权或主实例角色已变化，研究投影取消'),{code:'WORKSPACE_AUTHORIZATION',httpStatus:403});
  };
  authorize();
  const manualPresent=fs.existsSync(ledgerRoot);
  if(!manualPresent&&!accountDir)return {changed:false};
  const {importManualDecisionLoop}=await import('../shortline-manual-import.js');
  const {importSettledPaperTrades}=await import('../shortline-paper-import.js');
  authorize();
  const dir=workspaceStore.privateRoot(root,true);
  return accountLock.withAccountLock(path.join(dir,'shortline'),()=>{
    authorize();
    const state=load(dir),previousCandidateIds=state.candidates.map(c=>c.id);
    const result=manualPresent?importManualDecisionLoop(state,{root:ledgerRoot}):{changed:false,imported:0,exitDays:[]};
    const paper=accountDir?importSettledPaperTrades(state,{accountDir}):{imported:0,exitDays:[],issues:[]};
    const changed=result.changed||paper.imported>0||paper.updated>0;
    if(changed){
      state.catalog=JSON.parse(fs.readFileSync(catalogFile,'utf8'));
      for(const day of new Set([...(result.exitDays||[]),...paper.exitDays]))refreshDailyReview(state,day);
      mutate(state,'learn:auto-candidate',{});
      persist(dir,state,{previousCandidateIds,...(beforeCommit!==undefined?{beforeCommit:authorize}:{})});
    }
    return {changed,revision:state.revision,imported:result.imported+paper.imported,updated:paper.updated||0,retry:!!(result.issues?.length||paper.issues.length)};
  });
}
// Market-only recovery also runs when the user's research and candidate pools are empty.
export async function saveRecoveredMarket(root,rows,day,{beforeCommit}={}){
  const {applyShortlineV6Source}=await import('../shortline-v6-data.js');
  // A revoked worker reply alone cannot undo a persisted archive. Use the
  // original permit again after lock acquisition and just before replacement.
  const authorize=()=>{
    try{if(beforeCommit===undefined||typeof beforeCommit==='function'&&beforeCommit()===true)return true;}catch{}
    throw Object.assign(error('主实例角色或收盘日已变化，研究归档取消',403),{code:'WORKSPACE_AUTHORIZATION'});
  };
  authorize();
  const dir=workspaceStore.privateRoot(root,true);
  return accountLock.withAccountLock(path.join(dir,'shortline'),()=>{
    authorize();
    const state=load(dir),previousCandidateIds=state.candidates.map(c=>c.id);
    const changed=applyShortlineV6Source(state,{day,bars:[],market:rows,missing:[],evidence:[],latestClosed:false});
    if(changed.daysAdded||changed.daysRevised){
      state.catalog=JSON.parse(fs.readFileSync(catalogFile,'utf8'));
      const now=Date.now();
      state.marketResearchAsOf={day,knownAt:now};
      refreshDailyReview(state,day);
      persist(dir,state,{previousCandidateIds,beforeCommit:authorize});
    }
    return {revision:state.revision,archiveCapacityState:archiveCapacities.get(state)??null};
  });
}
// The main account keeps its original path. Named books and fixtures can never
// select an upstream ledger or a filesystem path supplied by the client.
export async function shortlineJob({root,book='main',replica=false,input,snapshot,view,knownDictionary,selection='standard',degraded,decisionPlan,centerFeedback,beforeCenterCommit,beforeDecisionCommit,beforeCommit,readProspectiveReview,includeReadReceipt=false}){
  const requirePermission=(callback,optional=false)=>{
    try{if(optional&&callback===undefined||typeof callback==='function'&&callback()===true)return true;}catch{}
    throw Object.assign(error('编辑授权或主实例角色已变化，短线研究写入取消',403),{code:'WORKSPACE_AUTHORIZATION'});
  };
  const authorize=()=>requirePermission(beforeCommit,true);
  const publish=()=>{authorize();if(centerFeedback)requirePermission(beforeCenterCommit);if(decisionPlan)requirePermission(beforeDecisionCommit);return true;};
  if(input)authorize();
  if(!bookIdOk(book))throw error('无效研究账户',400);
  if(includeReadReceipt===true&&(input||view))throw error('原档案读取凭据仅用于完整只读查询',400);
  const scope=book==='demo'?'demo':'live',main=book==='main';
  const master=load(root,'live',includeReadReceipt===true&&main),books=booksOf(master),current=books.find(b=>b.id===book);
  if(!current)throw error('研究账户不存在',404);
  const dir=workspaceStore.privateRoot(bookPath(root,book),Boolean(input)&&!replica);
  const catalog=JSON.parse(fs.readFileSync(catalogFile,'utf8'));
  const present=(state)=>{
    const out=responseState(state,catalog,replica);
    out.book=current;out.books=main?booksOf(state):books;out.dictionaryVersion=dictionaryVersion;
    if(knownDictionary===dictionaryVersion)delete out.catalog;
    return out;
  };
  if(!input){
    const state=main?master:load(dir,scope,includeReadReceipt===true);
    if(view==='model'){
      const packet=factorPacket({...state,catalog});
      if(knownDictionary!==dictionaryVersion)packet.mapping=factorDictionary(catalog).entries;
      return {ok:true,result:packet};
    }
    if(view==='home'){
      const perf=learningSnapshot({...state,catalog},{selection,includeTest:book==='demo'});
      return {ok:true,result:{book:current,revision:state.revision,asOf:perf.asOf,rows:perf.strategyByTrend,
        totals:perf.totals,strategies:catalog.filter(c=>c.kind==='strategy').map(c=>c.name),selection}};
    }
    if(view==='notices'){
      const {noticeView}=await import('./web-notices.mjs');
      return {ok:true,result:noticeView({root,dir,book,state})};
    }
    return {ok:true,state:present(state),...(includeReadReceipt===true?{readReceipt:readReceipts.get(state)||null}:{})};
  }
  if(replica)throw error('副本只读，请在主实例保存研究记录',409);
  if(book==='demo'&&input.action==='v6:sync')throw error('演示库仅使用教学行情',422);
  if(degraded&&input.action==='v6:sync'){
    const state=main?master:load(dir,scope);
    return {ok:true,state:present(state),result:{degraded:true,confidence:0,code:input.payload.code,day:input.payload.day||null,
      missing:['原始行情本次未能核实'],emotion:{stage:'未判定',confidence:0},position:0}};
  }
  if(input.action.startsWith('notice:')){
    // Retired clients can still send registration requests. Audit only the
    // denial, never accept a key, endpoint, token or arbitrary client text.
    const reason='已停用外部设备订阅，仅保留本人私密飞书';
    if(typeof beforeCommit==='function'){
      try{
        accountLock.withAccountLock(path.join(dir,'shortline'),()=>{
          authorize();
          const at=Date.now(),day=new Date(at).toISOString().slice(0,10);
          const file=path.join(dir,'denied-notices-'+day+'.json');
          const maxBytes=2*1024*1024,operations=['key','subscribe','unsubscribe','other'];
          let rows=[];
          try{rows=evidence.readBoundedJson(file,{maxBytes,localOnly:true,rejectPublic:true,requireMode600:true});}
          catch(e){if(e.code!=='ENOENT')throw e;}
          if(!Array.isArray(rows)||rows.some(r=>!r||Object.keys(r).length!==3||r.status!==403||
            !operations.includes(r.operation)||!Number.isSafeInteger(r.at)||r.at>at||
            new Date(r.at).toISOString().slice(0,10)!==day))throw Error('审计原件异常');
          const key=input.action.slice(7);
          rows.push({at,operation:operations.includes(key)?key:'other',status:403});
          const raw=JSON.stringify(rows)+'\n';
          if(Buffer.byteLength(raw)>maxBytes)throw Error('审计容量不足');
          marketData.atomicWrite(file,raw,{beforeRename:authorize});
        });
      }catch(e){
        if(e.code==='WORKSPACE_AUTHORIZATION')throw e;
        throw error(reason+'。拒绝记录未写入，请核对本机私有审计目录',403);
      }
    }
    throw error(reason,403);
  }
  const notice=input.action.startsWith('settings:')||input.action==='book:reset'?await import('./web-notices.mjs'):null;
  const apply=input.action==='v6:sync'?await syncAdapters():null;
  // Existing archive reads do not depend on the optional centre configuration.
  const center=input.action==='learn:center-feedback'&&centerFeedback?await import('./center-feedback.mjs'):null;
  const decisionResearch=decisionPlan?(await import('../../core/decision-plan-research.js')).default:null;
  return accountLock.withAccountLock(path.join(dir,'shortline'),()=>{
    authorize();
    let state=load(dir,scope),retiredMinuteDir=null;
    const previousCandidateIds=state.candidates.map(c=>c.id);
    if(input.revision!==state.revision)throw error('另一台设备已更改档案，请重新读取后再提交',409);
    state.catalog=catalog;
    let result,closedTrialState=null;
    try{
      const p=input.payload;
      if(input.action==='v6:sync')result=applySnapshot(state,snapshot,apply,dir,main,authorize);
      else if(input.action==='book:create'){
        if(!main)throw Error('请从主研究账户建立新账户');
        result=createBook(state,p);
      }else if(input.action==='book:demo')result=seedDemo(state);
      else if(input.action==='book:lock'){
        if(typeof p.locked!=='boolean')throw Error('锁定状态无效');
        state.resetLocked=p.locked;result={locked:p.locked};
      }else if(input.action==='book:reset'){
        if(state.resetLocked||p.confirmation!=='清空'+current.name||p.book!==book)throw Error('请先解除清空保护并输入当前账户的完整确认文字');
        // Flip the generation together with the state revision. A crash after
        // commit cannot reattach retired shards, even if cleanup is interrupted.
        retiredMinuteDir=path.join(minuteRoot(dir,state),'minutes-v1');
        state={...initial(scope),revision:state.revision,books:state.books,settingsHistory:state.settingsHistory,
          settingsProfiles:state.settingsProfiles,ledgerStartAt:Date.now(),minuteGeneration:crypto.randomUUID(),resetLocked:false};
        result={book,reset:true};
      }else if(input.action==='learn:center-feedback'){
        if(!main||!centerFeedback||decisionPlan||Object.keys(p).length)throw Error('中心反馈只能由服务端专用入口复算，客户端不得提交权重或授权标志');
        result=center.applyCenterFeedback(state,centerFeedback);
      }else{
        if(centerFeedback)throw Error('中心反馈服务端上下文与操作不匹配');
        if(decisionPlan&&(!main||input.action!=='learn:plan'))throw Error('服务器决策计划只能冻结到原主研究档案');
        // Re-read and validate the exact preparation-time check under the
        // original archive lock. A missing link stays missing; do not bind a
        // check created after the card, or choose a replacement at commit.
        const research=decisionPlan?decisionResearch.prepareDecisionPlanResearch(decisionPlan,
          {...state,dictionaryVersion},{now:Date.now(),checkId:p.checkId??null}):null;
        const planInput=research?{...p}:p;
        if(research){
          delete planInput.checkId;
          if(research.payload.checkId)planInput.checkId=research.payload.checkId;
        }
        // Existing editor, replica and revision gates apply. Keep the five original
        // validation stages; upgrades additionally need a sealed prospective
        // trial, complete independent cohort and the original risk review.
        // This optional reader is a native dependency, never input.payload.
        let prospectiveReview=null;
        if(book!=='demo'&&input.action==='learn:decision'&&p.decision==='approve'){
          const current=[...state.versions].reverse().find(v=>v.approvedAt&&v.sampleScope!=='demo');
          if(current?.numericModel){
            const closure=governance.closeModelTrials({...state,dictionaryVersion},{now:Date.now()});
            if(closure.closedCandidateIds.length)closedTrialState=structuredClone(state);
            prospectiveReview=governance.modelComparison({...state,dictionaryVersion},{candidateId:p.id,now:Date.now(),readProspectiveReview});
            if(!prospectiveReview.approvalEligible)throw Error('数值候选前瞻试验、完整独立队列或原风险证据未齐（'+prospectiveReview.status+'），保留当前获批版本');
          }
        }
        result=mutate(state,input.action,planInput);
        if(prospectiveReview&&result)result.prospectiveReview={schemaVersion:1,evidenceFingerprint:prospectiveReview.evidenceFingerprint,days:prospectiveReview.days,pairedRows:prospectiveReview.pairedRows,meanGainPp:prospectiveReview.meanGainPp,policy:prospectiveReview.policy,trialFingerprint:prospectiveReview.trial.fingerprint,nativeReview:prospectiveReview.nativeReview,reviewSupported:true,approvalEligible:true,portfolioRiskCertified:true};
        // Only the native paper adapter supplies this internal job argument.
        // The browser research route never accepts or forwards an authority flag.
        if(decisionPlan){
          decisionPlans.bindAuthoritativePlan(result,decisionPlan);
          result.researchFactorReference={...research.researchReference,frozenAt:result.frozenAt};
        }
        const day=affectedDay(state,input.action,result);
        if(day)refreshDailyReview(state,day);
        if(input.action==='learn:decision'){
          const item=state.candidates.find(c=>c.id===p.id);
          if(item?.decision)item.decision.authorizedRole='edit';
        }
      }
    }catch(e){
      if(closedTrialState){
        // A failed approval must not erase the one permitted holdout inspection.
        // Persist only the pre-approval snapshot: no requested action, decision
        // or changed weight from the failed reducer can enter the archive.
        persist(dir,closedTrialState,{previousCandidateIds,beforeCommit:publish});
        throw error(e.message+'；前瞻试验结果已封存，档案修订为 '+closedTrialState.revision+'，请重新读取后再提交',409);
      }
      if(e.code==='WORKSPACE_AUTHORIZATION')throw e;
      throw error(e.message,422);
    }
    if(centerFeedback){
      let authorized=false;
      try{authorized=typeof beforeCenterCommit==='function'&&beforeCenterCommit()===true;}catch{}
      if(!authorized)throw error('中心提案提交前编辑授权或主实例角色已变化，原档案保留',403);
    }
    if(decisionPlan){
      let authorized=false;
      try{authorized=typeof beforeDecisionCommit==='function'&&beforeDecisionCommit()===true;}catch{}
      if(!authorized)throw error('冻结计划提交前编辑授权或主实例角色已变化，原档案保留',403);
    }
    // Optional fields of v1 archives are absent on older installations.
    persist(dir,state,{previousCandidateIds,beforeCommit:publish});
    // Report a committed revision even if a secondary cleanup fails. The
    // generation and ledger cutoff already exclude the retired records.
    const maintenance=[];
    if(notice){
      try{
        notice.syncNoticeSchedule({dir,state,book});
      }catch{maintenance.push('本账户的网页通知索引需要重新同步');}
    }
    if(retiredMinuteDir){
      try{fs.rmSync(retiredMinuteDir,{recursive:true,force:true});}
      catch{maintenance.push('已隔离的旧分钟档案需要清理');}
    }
    return {ok:true,state:present(state),result:result??null,...(maintenance.length?{maintenance}:{})};
  });
}

export async function runBookNotices({root,book,day,now,primaryFlag,reviewFlag,reviewConfigured,reviewRevision}){
  if(book==='demo'||!bookIdOk(book)||!primaryFlag)return;
  const isPrimary=()=>Atomics.load(new Int32Array(primaryFlag),0)===1;
  const isReviewAllowed=()=>reviewFlag===undefined||reviewFlag instanceof SharedArrayBuffer&&
    reviewFlag.byteLength===Int32Array.BYTES_PER_ELEMENT&&Atomics.load(new Int32Array(reviewFlag),0)===1;
  if(!isPrimary())return;
  if(book!=='main'&&!booksOf(load(root)).some(b=>b.id===book))return;
  const dir=workspaceStore.privateRoot(bookPath(root,book));
  const {tickWebNotices}=await import('./web-notices.mjs');
  const file=path.join(dir,'research.json'),stat=fs.statSync(file,{throwIfNoEntry:false});
  if(!stat)return;
  const state=load(dir);state.catalog=JSON.parse(fs.readFileSync(catalogFile,'utf8'));
  const isCurrent=()=>{
    const s=fs.statSync(file,{throwIfNoEntry:false});
    return s?.ino===stat.ino&&s?.dev===stat.dev&&s?.mtimeMs===stat.mtimeMs;
  };
  const result=await tickWebNotices({root,dir,book,state,day,now,tradingDay:true,primary:true,isPrimary,isCurrent,isReviewAllowed,reviewConfigured,reviewRevision});
  if(!result.messages)return result;
  return {...result,sourceStamp:[stat.dev,stat.ino,stat.mtimeMs].join('/')};
}
