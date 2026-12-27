'use strict';
// Shadow-only rollback executor (user ruling 2026-12-25, item 2=A).
// It consumes the ORIGINAL shadow-evolution review receipt and applies ONLY the
// already existing atomic research-learning registry rollback. It never writes
// approved weights, the four production systems, accounts or notifications.
// The original "requiresOriginalHumanApproval" gate stays read-only and intact:
// this executor performs the shadow research rollback, not a production approval.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createRegistry}=require('./learning-profile-registry');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const FROZEN_REVIEW_FIELDS={
 requiresOriginalHumanApproval:true,canTrade:false,canNotify:false,
 productionWeightsChanged:false,independentEconomicValueVerified:false};

function assertPrivateAbsolute(p,label){
 if(typeof p!=='string'||!p||!path.isAbsolute(p))throw Error(label+'仅接受私有目录绝对路径');
 let cursor=path.parse(path.resolve(p)).root;
 for(const part of path.resolve(p).slice(cursor.length).split(path.sep).filter(Boolean)){
  cursor=path.join(cursor,part);
  try{if(fs.lstatSync(cursor).isSymbolicLink())throw Error(label+'禁止符号链接');}
  catch(e){if(e.code!=='ENOENT')throw e;}
 }
 return path.resolve(p);
}
// The only accepted review is the original factorPromotionReview receipt from
// evolveShadowFactors: no approvals, no production writes, no independent value.
function validateShadowReview(review){
 if(!review||typeof review!=='object'||Array.isArray(review))throw Error('缺少原影子晋级回执');
 for(const [key,value] of Object.entries(FROZEN_REVIEW_FIELDS))
  if(review[key]!==value)throw Error('影子回执字段不符：'+key);
 if(!Array.isArray(review.approvedUses)||review.approvedUses.length!==0)
  throw Error('存在已批准用途，拒绝影子回滚');
 if(typeof review.candidateFingerprint!=='string'||!/^[a-f0-9]{16,64}$/.test(review.candidateFingerprint)||
    typeof review.packFingerprint!=='string'||!/^[a-f0-9]{16,64}$/.test(review.packFingerprint))
  throw Error('影子回执缺少候选/因子包指纹');
 if(typeof review.note!=='string'||!review.note.includes('不复制权重到正式四体系'))
  throw Error('影子回执未声明不复制权重到正式四体系');
 if(!Number.isSafeInteger(review.inputsObservedAt)||review.inputsObservedAt<=0||
    !Number.isSafeInteger(review.reviewedAt)||review.reviewedAt<review.inputsObservedAt||
    review.reviewedAt>8640000000000000||typeof review.rollbackReviewSuggested!=='boolean')
  throw Error('影子审阅缺少可核的输入、审阅时钟或回退建议');
 const updated=review.originalShadowOutcome==='shadow-updated';
 if((!updated&&review.originalShadowOutcome!=='shadow-unchanged')||
    review.shadowResearchUse!==(updated?'original-shadow-research-only':'not-approved-for-new-shadow-weights')||
    (updated&&review.rollbackReviewSuggested))throw Error('影子回执用途或回退建议冲突');
 return hash(review);
}
function rollbackReceiptFile(root,at,candidateFingerprint){
 return path.join(root,'shadow-rollback-'+new Date(at).toISOString().slice(0,10)+'-'+candidateFingerprint.slice(0,12)+'.json');
}
/**
 * Execute a rollback ONLY inside the shadow environment.
 * @param {object} options
 * @param {'shadow'} options.environment - explicit operator environment declaration
 * @param {string} options.registryRoot - private research-learning registry directory
 * @param {string} options.receiptRoot - private append-only shadow receipt directory
 * @param {object} options.review - original factorPromotionReview receipt
 * @param {boolean} options.rollbackReviewSuggested - original shadow decay/cooldown signal
 * @param {number} options.expectedRevision - current registry revision (CAS)
 */
function executeShadowRollback({environment,registryRoot,receiptRoot,review,
 rollbackReviewSuggested,expectedRevision,clock=Date.now}={}){
 if(environment!=='shadow')throw Error('影子回滚执行器仅允许影子环境执行，正式权重不动');
 if(rollbackReviewSuggested!==true)throw Error('缺少原影子衰减/冷却回退审查建议，拒绝执行');
 if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1)throw Error('预期修订无效');
 const root=assertPrivateAbsolute(registryRoot,'研究参数注册目录');
 const receipts=assertPrivateAbsolute(receiptRoot,'影子回执目录');
 const reviewFingerprint=validateShadowReview(review);
 const at=clock();
 if(!Number.isSafeInteger(at)||at<review.reviewedAt||at>8640000000000000)
  throw Error('影子回滚时钟无效或早于原审阅');
 if(!review.rollbackReviewSuggested)throw Error('原影子审阅没有回退建议');
 const registry=createRegistry(root);
 const before=registry.status();
 if(before.canTrade!==false||before.mode!=='research-learning-registry')throw Error('注册档案不是只读研究注册器');
 if(before.revision!==expectedRevision)throw Error('研究参数修订冲突');
 const file=rollbackReceiptFile(receipts,at,review.candidateFingerprint);
 if(fs.existsSync(file))throw Error('同名影子回滚回执已存在，拒绝覆盖既有档案');
 if(before.active==='baseline')throw Error('影子回滚未产生新的原子回退事件');
 // Reserve durable evidence before mutating the registry. An intent cannot serve as a success receipt.
 fs.mkdirSync(receipts,{recursive:true,mode:0o700});
 const intent=file+'.intent-'+expectedRevision;
 const pending=fs.openSync(intent,'wx',0o600);
 try{
  fs.writeFileSync(pending,JSON.stringify({status:'pending',environment:'shadow',expectedRevision,
   prior:before.active,reviewFingerprint,observedAt:at,canTrade:false,canNotify:false})+'\n');
  fs.fsyncSync(pending);
 }finally{fs.closeSync(pending);}
 const after=registry.rollback(expectedRevision);
 if(after.active!=='baseline'||after.canTrade!==false||
    after.revision!==before.revision+1||after.events.at(-1)?.type!=='rollback')
  throw Error('影子回滚未产生新的原子回退事件，拒绝写通过回执');
 const receipt={status:'shadow-rollback-applied',environment:'shadow',
  executionScope:'shadow-research-registry-only',registryRevisionBefore:before.revision,
  registryRevisionAfter:after.revision,rollbackEvent:after.events.at(-1),
  candidateFingerprint:review.candidateFingerprint,packFingerprint:review.packFingerprint,
  reviewFingerprint,observedAt:at,canTrade:false,canNotify:false,
  productionWeightsChanged:false,requiresOriginalHumanApproval:true,approvedUses:[],
  independentEconomicValueVerified:false,archivesRemoved:false,
  note:'仅影子研究参数注册器追加 rollback 事件并留出不可覆盖回执；原五关与人工批准、正式四体系/正式权重/账户/通知完全不变'};
 const sealed={...receipt,fingerprint:hash(receipt)};
 const fd=fs.openSync(file,'wx',0o600);
 try{fs.writeFileSync(fd,JSON.stringify(sealed)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 // Only remove this temporary reservation after the immutable receipt has been flushed.
 fs.unlinkSync(intent);
 return sealed;
}
function readShadowRollbackReceipt(file){
 const raw=fs.readFileSync(file,'utf8'),receipt=JSON.parse(raw),{fingerprint,...payload}=receipt;
 const event=receipt.rollbackEvent;
 if(hash(payload)!==fingerprint||receipt.environment!=='shadow'||receipt.status!=='shadow-rollback-applied'||
    receipt.executionScope!=='shadow-research-registry-only'||receipt.archivesRemoved!==false||
    !Number.isSafeInteger(receipt.observedAt)||receipt.observedAt<=0||receipt.observedAt>8640000000000000||
    !Number.isSafeInteger(receipt.registryRevisionBefore)||receipt.registryRevisionBefore<1||
    !Number.isSafeInteger(receipt.registryRevisionAfter)||receipt.registryRevisionAfter!==receipt.registryRevisionBefore+1||
    event?.type!=='rollback'||event.revision!==receipt.registryRevisionAfter||event.to!=='baseline'||
    typeof event.from!=='string'||!event.from.trim()||event.from==='baseline'||
    ![receipt.candidateFingerprint,receipt.packFingerprint].every(x=>typeof x==='string'&&/^[a-f0-9]{16,64}$/.test(x))||
    typeof receipt.reviewFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(receipt.reviewFingerprint)||
    !Array.isArray(receipt.approvedUses)||receipt.approvedUses.length!==0||
    Object.entries(FROZEN_REVIEW_FIELDS).some(([k,v])=>receipt[k]!==v))throw Error('影子回滚回执完整性无效');
 return receipt;
}
module.exports={executeShadowRollback,readShadowRollbackReceipt,validateShadowReview};
