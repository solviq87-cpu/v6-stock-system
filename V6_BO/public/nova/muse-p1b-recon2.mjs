// P1-B 对账回读子集（recon2）：双账对账的回读闭环层。
// 既有层：reconcileLedgers（takeover-04）只做单次双账比对；
// muse-p1b-recon-health-readback 做研究样本行双读；batch71-line03 做
// 动作回读必填键。本层补账本侧缺口：首读双账对账后，再回读两账，
// 逐侧核稳定性（同 revision 内容指纹不变）、版本单调（前进=首读结果
// 已过期停显、倒退=拒绝）、四读身份钉住（账户/日期/类型/币种/单位
// 不串）、可选期望身份与新鲜度门槛、声称结果逐键复算比对；全部通过
// 才呈现金额，任一漂移/冲突/过期停显金额不合并。
// 红线：只证明给定四份账本自洽且回读稳定，不证明来源真实/权威；
// 真实双账导出由集成方注入，本层不读生产库、不造账、不回显账户原文；
// acceptance 恒 not-formally-accepted，不升级层级、不计签收。
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';
import {reconcileLedgers} from './takeover-04.mjs';

const fin=v=>typeof v==='number'&&Number.isFinite(v);
const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const cents=v=>Math.round(v*100);
const moneyOk=v=>fin(v)&&Math.abs(v*100-cents(v))<1e-6;
export const RECON2_ROUTE='p1b-ledger-recon-readback';
const BASE={route:RECON2_ROUTE,level:'partial',
  acceptance:'not-formally-accepted',
  conclusionScope:'given-ledgers-recon-readback-only',
  externalRemainder:'真实双账导出/正式入口集成/盘中实收/主工程签收'};

// 合法冻结量不是信封锁定拒绝（与 takeover-04 同口径剔除后判定）。
const stripFrozen=o=>{const c={...o};delete c.frozenCash;
  if(Array.isArray(c.positions))c.positions=c.positions.map(r=>{
    if(!r||typeof r!=='object')return r;const x={...r};
    if(typeof x.frozen==='number')delete x.frozen;delete x.frozenQty;return x;});
  return c;};
const envelopeBad=o=>payloadRejection(stripFrozen(o))||simulatedMarker(o);

// ---- 确定性指纹（cyrb53 双种子，与 recon-health-readback 同算法）----
const canon=v=>{
  if(Array.isArray(v))return`[${v.map(canon).join(',')}]`;
  if(isObj(v))return`{${Object.keys(v).sort()
    .map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  if(typeof v==='number'&&!Number.isFinite(v))return`"#${String(v)}"`;
  return JSON.stringify(v)??'"#undefined"';};
function hash53(str,seed=0){
  let h1=0xdeadbeef^seed,h2=0x41c6ce57^seed;
  for(let i=0;i<str.length;i++){const ch=str.charCodeAt(i);
    h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);}
  h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
  h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
  return(4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0');}
const fpOf=v=>`${hash53(canon(v),1)}-${hash53(canon(v),2)}`;

// ---- 账本规范化：别名归一、金额分量化、持仓按代码聚合 ----
// 聚合口径与 reconcileLedgers 一致（同股多批次加权成本/可卖/冻结、
// 零持仓行与无行等价），故行序漂移、批次拆分等价不误报回读漂移；
// 一分钱/一股/成本总额一分差必变指纹。asOf 类抓取时点不入指纹，
// 只供新鲜度/时点倒退判定。账户原文只入指纹，不出现在返回值里。
const MONEY_KEYS=['cash','availableCash','reservedCash','equity',
  'marketValue','frozenCash'];
export function ledgerCanonical(ledger){
  if(!isObj(ledger))return{ok:false,errors:['ledger-not-object'],
    fingerprint:null,components:null,identity:null,asOf:null};
  if(envelopeBad(ledger))return{ok:false,errors:['ledger-rejected-or-simulated'],
    fingerprint:null,components:null,identity:null,asOf:null};
  const errors=[];
  const alias=(keys,label)=>{
    const vals=keys.filter(k=>ledger[k]!=null).map(k=>ledger[k]);
    if(vals.length>1&&vals.some(v=>String(v)!==String(vals[0])))
      errors.push(`${label}-alias-conflict`);
    return vals.length?vals[0]:null;};
  const account=alias(['account','accountId'],'account');
  const date=alias(['date','day','tradeDate'],'date');
  const money={};
  for(const k of MONEY_KEYS){
    const v=ledger[k]??null;
    if(v==null){money[k]=null;continue;}
    if(!moneyOk(v)){errors.push(`${k}-not-cent-amount`);money[k]=null;continue;}
    money[k]=cents(v);}
  let positions=null;
  if(Array.isArray(ledger.positions)&&ledger.positions.length>50000)
    errors.push('positions-too-many-must-shard');
  else if(Array.isArray(ledger.positions)){
    const m=new Map();
    for(const r of ledger.positions){
      if(!isObj(r)){errors.push('positions-row-not-object');continue;}
      const code=r.code??r.symbol;
      if(typeof code!=='string'||!/^\d{6}$/.test(code)){
        errors.push('positions-code-invalid');continue;}
      if(r.code!=null&&r.symbol!=null&&String(r.code)!==String(r.symbol))
        errors.push('positions-code-alias-conflict');
      const qty=r.shares??r.quantity;
      if(r.shares!=null&&r.quantity!=null&&r.shares!==r.quantity)
        errors.push('positions-qty-alias-conflict');
      if(!Number.isSafeInteger(qty)||qty<0){
        errors.push('positions-qty-invalid');continue;}
      const avail=r.available??r.availableQty??null;
      if(r.available!=null&&r.availableQty!=null&&r.available!==r.availableQty)
        errors.push('positions-available-alias-conflict');
      const frozen=typeof r.frozen==='number'?r.frozen:(r.frozenQty??null);
      if(typeof r.frozen==='number'&&r.frozenQty!=null&&r.frozen!==r.frozenQty)
        errors.push('positions-frozen-alias-conflict');
      if(avail!=null&&(!Number.isSafeInteger(avail)||avail<0||avail>qty))
        errors.push('positions-available-out-of-range');
      if(frozen!=null&&(!Number.isSafeInteger(frozen)||frozen<0||frozen>qty))
        errors.push('positions-frozen-out-of-range');
      if(r.cost!=null&&(!fin(r.cost)||r.cost<0))errors.push('positions-cost-invalid');
      const price=r.price??null,mv=r.marketValue??null;
      if(price!=null&&(!fin(price)||price<0))errors.push('positions-price-invalid');
      if(mv!=null&&!moneyOk(mv))errors.push('positions-market-value-not-cent');
      const cur=m.get(code)||{code,qty:0,costAmountCents:0,costKnown:true,
        avail:0,availKnown:true,frozen:0,frozenKnown:true,
        mvCents:0,mvKnown:true};
      cur.qty+=qty;
      if(fin(r.cost))cur.costAmountCents+=cents(qty*r.cost);
      else if(qty>0)cur.costKnown=false;
      if(avail==null)cur.availKnown=false;else cur.avail+=avail;
      if(frozen==null)cur.frozenKnown=false;else cur.frozen+=frozen;
      const rowMv=mv!=null?mv:(price!=null?qty*price:null);
      if(rowMv==null)cur.mvKnown=false;else cur.mvCents+=cents(rowMv);
      m.set(code,cur);}
    for(const[c,v]of m)if(v.qty===0&&v.costAmountCents===0)m.delete(c);
    positions=[...m.values()].sort((a,b)=>a.code<b.code?-1:1);
  }
  const identity={account:account==null?null:String(account),
    date:date==null?null:String(date),
    kind:ledger.kind??null,currency:ledger.currency??null,
    unit:ledger.unit??null};
  const meta={revision:ledger.revision??null,status:ledger.status??null,
    ledgerFingerprint:typeof ledger.fingerprint==='string'
      ?ledger.fingerprint.toLowerCase():ledger.fingerprint??null};
  const asOfRaw=ledger.asOf??ledger.updatedAt??ledger.fetchedAt??null;
  const asOf=fin(asOfRaw)?asOfRaw:null;
  if(asOfRaw!=null&&!fin(asOfRaw))errors.push('asOf-not-epoch-ms');
  const components={identity:fpOf(identity),money:fpOf(money),
    positions:fpOf(positions),meta:fpOf(meta)};
  const ok=!errors.length;
  return{ok,errors:[...new Set(errors)],
    fingerprint:ok?fpOf({identity,money,positions,meta}):null,
    components:ok?components:null,
    identity:{date:identity.date,kind:identity.kind,
      currency:identity.currency,unit:identity.unit,
      revision:meta.revision,positionsCount:positions?.length??null},
    // 身份逐键指纹供钉住比对，账户原文不出现在任何返回值里
    pinFingerprints:Object.fromEntries(Object.entries(identity)
      .map(([k,v])=>[k,v==null?null:fpOf(String(v))])),
    asOf};
}
export const ledgerFingerprint=ledger=>ledgerCanonical(ledger).fingerprint;

// ---- 声称结果逐键比对：计数/布尔精确、金额按分精确、未知键列明 ----
const CLAIM_MONEY=['cash','availableCash','reservedCash','equity','marketValue'];
function compareClaimed(claimed,computed){
  const mismatches=[],uncompared=[];
  if(claimed==null)return{mismatches,uncompared};
  if(!isObj(claimed))return{mismatches:['claimed-not-object'],uncompared};
  for(const[k,val]of Object.entries(claimed)){
    if(CLAIM_MONEY.includes(k)){
      if(!moneyOk(val)||computed==null||cents(val)!==cents(computed[k]))
        mismatches.push(k);
    }else if(k==='ok'){
      if(val!==(computed!=null))mismatches.push(k);
    }else if(k==='positionsCount'||k==='revision'||k==='date'){
      if(computed==null||val!==computed[k])mismatches.push(k);
    }else uncompared.push(k);}
  return{mismatches,uncompared};}

// ---- 双账回读闭环 ----
// input:{first:{a,b},readback:{a,b},claimed?,expected?,now?,maxAgeMs?}
// expected:{account?,date?,kind?,currency?,unit?} 调用方钉住的期望身份；
// maxAgeMs 须调用方给（本层不自定新鲜度阈值），给了则 now 必填且
// 四读 asOf 必填。金额仅 state='balanced-readback' 时呈现。
export function verifyLedgerReconReadback(input={}){
  const stop=(state,extra={})=>({...BASE,ok:false,state,amounts:null,...extra});
  // 顶层信封单独判定：整包判定会误杀账本内合法冻结量，账本逐份在
  // ledgerCanonical 内剥冻结后判定；claimed.ok 是声称值不是信封。
  if(!isObj(input)||simulatedMarker(input))return stop('rejected',
    {reason:'input-rejected-or-simulated'});
  const{first:_f,readback:_r,claimed:_c,expected:_e,...envelope}=input;
  if(payloadRejection(envelope))return stop('rejected',
    {reason:'input-rejected-or-simulated'});
  const slots=[['first','a'],['first','b'],['readback','a'],['readback','b']];
  const raw={},can={};
  for(const[phase,side]of slots){
    const v=isObj(input[phase])?input[phase][side]:undefined;
    if(!isObj(v))return stop('unknown',{reason:'ledger-export-missing',
      phase,side,note:'账本导出缺失,未对账不呈现金额'});
    raw[phase+side]=v;can[phase+side]=ledgerCanonical(v);}
  const invalid=slots.map(([p,s])=>p+s).filter(k=>!can[k].ok);
  if(invalid.length)return stop('rejected',{reason:'ledger-invalid',
    invalidSlots:invalid,
    errors:Object.fromEntries(invalid.map(k=>[k,can[k].errors]))});
  // 四读身份钉住：任一读串账户/串日/串类型即停（两边一致地错也停）
  const pinKeys=['account','date','kind','currency','unit'];
  const identityDiffs=pinKeys.filter(k=>{
    const vals=slots.map(([p,s])=>can[p+s].pinFingerprints[k])
      .filter(v=>v!=null);
    return new Set(vals).size>1;});
  if(identityDiffs.length)return stop('readback-drift',
    {reason:'identity-not-pinned',differences:identityDiffs,
     note:'四读身份不一致(串账户/串日/串类型),停显金额'});
  if(input.expected!=null){
    if(!isObj(input.expected))return stop('rejected',
      {reason:'expected-not-object'});
    const bad=pinKeys.filter(k=>input.expected[k]!=null&&
      fpOf(String(input.expected[k]))!==can.firsta.pinFingerprints[k]);
    if(bad.length)return stop('rejected',{reason:'expected-identity-mismatch',
      differences:bad,note:'账本身份≠调用方期望(疑串账户),停显金额'});}
  // 版本单调：前进=首读结果过期须重读整对；倒退=拒绝
  for(const side of['a','b']){
    const r1=can['first'+side].identity.revision;
    const r2=can['readback'+side].identity.revision;
    if(Number.isSafeInteger(r1)&&Number.isSafeInteger(r2)){
      if(r2<r1)return stop('rejected',{reason:'revision-regressed',side,
        firstRevision:r1,readbackRevision:r2});
      if(r2>r1)return stop('revision-advanced',{side,
        firstRevision:r1,readbackRevision:r2,
        note:'回读版本已前进,首读对账结果过期;须整对重读,不呈现旧金额'});}}
  // 逐侧稳定性：同版本内容指纹必同；分组件报漂移面，不报金额
  const drift=[];
  for(const side of['a','b']){
    const x=can['first'+side],y=can['readback'+side];
    if(x.fingerprint!==y.fingerprint)
      drift.push({side,components:Object.keys(x.components)
        .filter(k=>x.components[k]!==y.components[k])});}
  if(drift.length)return stop('readback-drift',
    {reason:'ledger-changed-between-reads',differences:drift,
     note:'同版本回读内容漂移,停算不合并;待导出稳定后整对重读'});
  // 新鲜度（仅调用方给阈值时判定；时点倒退无论阈值都拒绝）
  for(const side of['a','b']){
    const t1=can['first'+side].asOf,t2=can['readback'+side].asOf;
    if(t1!=null&&t2!=null&&t2<t1)return stop('rejected',
      {reason:'asOf-regressed',side});}
  let freshness='unverified-no-threshold';
  if(input.maxAgeMs!=null){
    if(!fin(input.maxAgeMs)||input.maxAgeMs<0||!fin(input.now))
      return stop('rejected',{reason:'freshness-input-invalid',
        note:'给 maxAgeMs 须同时给 now(epoch ms),阈值不自定'});
    const stamps=slots.map(([p,s])=>can[p+s].asOf);
    if(stamps.some(t=>t==null))return stop('unknown',
      {reason:'asOf-missing',freshness:'unverifiable',
       note:'给了新鲜度阈值但账本无 asOf,新鲜度未验不呈现金额'});
    if(stamps.some(t=>t>input.now))return stop('rejected',
      {reason:'asOf-in-future'});
    if(stamps.some(t=>input.now-t>input.maxAgeMs))return stop('stale',
      {reason:'ledger-stale',freshness:'stale',
       note:'账本时点超出调用方新鲜度阈值,不呈现旧金额'});
    freshness='within-threshold';}
  // 两对都须真对平（稳定但双账冲突照样停显，只报冲突键不报差额）
  const rec1=reconcileLedgers(raw.firsta,raw.firstb);
  const rec2=reconcileLedgers(raw.readbacka,raw.readbackb);
  if(!rec1.ok||!rec2.ok){
    const rec=rec2.ok?rec1:rec2;
    const claimedCmp=compareClaimed(input.claimed,null);
    return stop(rec.reason==='missing-fields'?'missing-fields':'conflict',
      {reason:rec.reason,missing:rec.missing??[],
       conflicts:rec.conflicts??[],
       ...(input.claimed!=null?{claimedMismatches:claimedCmp.mismatches,
         uncomparedClaimedKeys:claimedCmp.uncompared}:{}),
       note:'双账未对平,停显金额不合并'});}
  const computed={cash:rec2.cash,availableCash:rec2.availableCash,
    reservedCash:rec2.reservedCash,equity:rec2.equity,
    marketValue:rec2.marketValue,positionsCount:rec2.positionsCount,
    revision:can.readbacka.identity.revision,
    date:can.readbacka.identity.date};
  const cmp=compareClaimed(input.claimed,computed);
  if(cmp.mismatches.length)return stop('mismatch',
    {reason:'claimed-mismatch',claimedMismatches:cmp.mismatches,
     uncomparedClaimedKeys:cmp.uncompared,
     note:'声称结果与回读复算不符,停显金额'});
  return{...BASE,ok:true,state:'balanced-readback',
    amounts:{cash:computed.cash,availableCash:computed.availableCash,
      reservedCash:computed.reservedCash,equity:computed.equity,
      marketValue:computed.marketValue},
    positionsCount:computed.positionsCount,revision:computed.revision,
    date:computed.date,freshness,
    readback:{state:'consistent',pairs:2,
      fingerprints:{a:can.firsta.fingerprint,b:can.firstb.fingerprint}},
    uncomparedClaimedKeys:cmp.uncompared,
    note:'首读与回读双账均对平且逐侧稳定;来源真实性/权威性未验,不升级签收'};
}

// 后台只读回读 handler：loadLedger(side,phase,query) 由集成方注入真实
// 双账导出（side='a'|'b',phase='read'|'readback'）；首读缺失即停不
// 白读回读；导出异常只报 unknown 不回显异常原文（可能含敏感信息）。
export function createLedgerReconReadbackHandler(loadLedger,opts={}){
  if(typeof loadLedger!=='function')
    throw new Error('ledger-recon-readback: 必须注入 loadLedger 真实双账导出函数');
  return async({query={}}={})=>{
    const got={};
    try{
      for(const[phase,side]of[['read','a'],['read','b'],
          ['readback','a'],['readback','b']]){
        const v=await loadLedger(side,phase,query);
        if(!isObj(v))return{...BASE,ok:false,state:'unknown',
          reason:'ledger-export-missing',phase,side,amounts:null};
        got[phase+side]=v;}
    }catch{
      return{...BASE,ok:false,state:'unknown',
        reason:'ledger-export-error',amounts:null};}
    return verifyLedgerReconReadback({
      first:{a:got.reada,b:got.readb},
      readback:{a:got.readbacka,b:got.readbackb},
      expected:opts.expected,claimed:opts.claimed,
      maxAgeMs:opts.maxAgeMs,
      now:typeof opts.now==='function'?opts.now():opts.now});
  };}
