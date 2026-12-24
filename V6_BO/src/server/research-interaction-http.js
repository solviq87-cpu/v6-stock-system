'use strict';
// One bounded editor-only research endpoint. Reads run in the existing worker;
// the only persistence is an explicit research template CAS. The model is an
// optional, deliberately configured local adapter and never a trade tool.
const {checkReverseEvidence}=require('../core/research-task-contract');
const DIRECTION_IDS=['knownRisks','riskGate','sectorDecline','counterExamples'];
const ident=x=>typeof x==='string'&&/^[A-Za-z0-9_.:/-]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
// Read-only I05 adapter. The workbench already returns a four-direction
// sealed-counter-evidence-v1 receipt; project that same receipt into the
// checkReverseEvidence assessment without another read, a fabricated check or
// an extra authority. 'high' is the claim level I05 audits, never a claim that
// the receipt certifies confidence: counterEvidence.confidence stays
// 'not-certified' and unverified/partial directions stay unverified.
function reverseEvidenceContractFor(counterEvidence){
 const unknown=reason=>({status:'unknown',reason});
 if(!counterEvidence||typeof counterEvidence!=='object'||Array.isArray(counterEvidence))return unknown('counter-evidence-missing');
 if(counterEvidence.protocol!=='sealed-counter-evidence-v1'||counterEvidence.schemaVersion!==1||counterEvidence.confidence!=='not-certified')
  return unknown('counter-evidence-contract-mismatch');
 if(!ident(counterEvidence.runId))return unknown('counter-evidence-opportunity-id-unavailable');
 const directions=counterEvidence.directions;
 if(!Array.isArray(directions)||directions.length!==DIRECTION_IDS.length)return unknown('counter-evidence-directions-shape');
 const byId=new Map();
 for(const d of directions){
  if(!d||typeof d!=='object'||Array.isArray(d)||!DIRECTION_IDS.includes(d.id)||byId.has(d.id))return unknown('counter-evidence-direction-shape');
  if(!['unknown','partial','checked-within-scope'].includes(d.status))return unknown('counter-evidence-direction-status:'+d.id);
  if(!Number.isSafeInteger(d.expected)||d.expected<1||!Number.isSafeInteger(d.checked)||d.checked<0||
   !Number.isSafeInteger(d.found)||d.found<0||d.found>d.checked)return unknown('counter-evidence-direction-counts:'+d.id);
  if(d.status==='unknown'&&d.checked!==0||d.status==='partial'&&!(d.checked>0&&d.checked<d.expected)||
   d.status==='checked-within-scope'&&d.checked<d.expected)return unknown('counter-evidence-direction-inconsistent:'+d.id);
  if(!Array.isArray(d.evidenceIds)||!d.evidenceIds.every(ident))return unknown('counter-evidence-direction-ids:'+d.id);
  byId.set(d.id,d);
 }
 const downsideChecked={},unverifiedDirections=[],upside=[];
 for(const key of DIRECTION_IDS){
  const d=byId.get(key);
  downsideChecked[key]=d.status==='checked-within-scope'?(d.found>0?'checked-found':'checked-negative'):'not-available';
  if(d.status!=='checked-within-scope')unverifiedDirections.push(key);
  upside.push(...d.evidenceIds);
 }
 if(counterEvidence.expectedDirections!==DIRECTION_IDS.length||
  counterEvidence.completeDirectionCount!==DIRECTION_IDS.length-unverifiedDirections.length)
  return unknown('counter-evidence-completeness-mismatch');
 try{
  return checkReverseEvidence({opportunityId:counterEvidence.runId,upsideEvidenceIds:[...new Set(upside)].slice(0,200),
   downsideChecked,unverifiedDirections,confidence:'high'});
 }catch{return unknown('reverse-evidence-check-unavailable');}
}
async function handle(req,res,url,body,{authorize,primary,sameOrigin,roots,job}){
 const reply=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
 if(!authorize())return reply(403,{ok:false,error:'研究证据需要有效编辑设备权限'});
 const write=req.method==='POST';
 if(req.method!=='GET'&&!write)return reply(405,{ok:false,error:'仅支持GET与明确的研究操作POST'});
 if(write&&(!primary()||!sameOrigin()))return reply(403,{ok:false,error:'需要原主实例及同源授权'});
 if(Buffer.byteLength(body||'','utf8')>8192||!write&&body)return reply(413,{ok:false,error:'研究请求过大或只读请求携带内容'});
 try{
  let input,query={};
  if(write){
   if([...url.searchParams].length)throw Error();
   input=JSON.parse(body||'');
   if(!input||typeof input!=='object'||Array.isArray(input)||!['save-template','delete-template','explain','save-feedback'].includes(input.action))throw Error();
  }else{
   for(const [k,v] of url.searchParams){
    if(!['mode','symbol','runId','asOf','window','board','include'].includes(k)||url.searchParams.getAll(k).length!==1||v.length>120)throw Error();
    if(['asOf','window'].includes(k)){if(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v)))throw Error();query[k]=Number(v);}
    else query[k]=v;
   }
   if(query.include!==undefined&&(query.mode!=='evidence-gaps'||query.include!=='similar'))throw Error();
  }
  const guards={authorize:()=>authorize()&&primary()&&sameOrigin(),connected:()=>res.destroyed!==true};
  const payload={action:'evidence-workbench',roots,query,...(write?{input}:{})};
  // Home can occupy both archive slots. Only retry a rejected template read,
  // retaining the queue cap, the original authority and the disconnect guard.
  const {httpStatus,...result}=!write&&query.mode==='templates'&&Object.keys(query).length===1
   ?await require('./research-workspace-job').readWorkspaceReceipt(payload,{
     active:()=>guards.connected()&&authorize(),read:p=>job(p,guards)})
   :await job(payload,guards);
  if(!authorize())return reply(403,{ok:false,error:'设备权限已变化，未返回私有资料'});
  if(write&&(!primary()||!sameOrigin()))return reply(403,{ok:false,error:'主实例角色或同源授权已变化，请重新核对原记录'});
  const detail=result.result;
  if(detail&&typeof detail==='object'&&!Array.isArray(detail))
   result.result={...detail,reverseEvidenceContract:reverseEvidenceContractFor(detail.counterEvidence)};
  return reply(httpStatus||(result.ok?200:422),result);
 }catch{return reply(422,{ok:false,error:'研究请求无效或原档案未就绪'});}
}
module.exports={handle,reverseEvidenceContractFor};
