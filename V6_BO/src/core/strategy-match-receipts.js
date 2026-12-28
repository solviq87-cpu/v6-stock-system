'use strict';
// SYS42. Keep the original decision and publication clocks. Do not rescore
// stocks when reading old screens or turn the top drivers into a full list.
const zlib=require('node:zlib'),crypto=require('node:crypto'),path=require('node:path'),fs=require('node:fs');
const store=require('./research-workspace-store');
const {aShareCalendarDate:day}=require('./a-share-calendar');
const books=require('../../strategies/research-playbooks.json');
const {strategyIdentity}=require('./strategy-engine');
const MAX_EXPANDED=24*1024*1024,MAX_PACKED=1400*1024;
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const text=x=>typeof x==='string'&&x.length>0&&x.length<=500?x:null;
const clock=n=>Number.isSafeInteger(n)&&n>0&&n<=8e15;
const fullHash=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
function check(condition){if(!condition)throw Error('策略命中封存与原筛选不一致');}
function pack(value){
 const bytes=Buffer.from(JSON.stringify(value));
 check(bytes.length<=MAX_EXPANDED);
 const compressed=zlib.deflateRawSync(bytes,{level:4});
 check(compressed.length<=MAX_PACKED);
 return {schemaVersion:1,bytes:bytes.length,hash:sha(bytes),deflate:compressed.toString('base64')};
}
function unpack(receipt,budget){
 check(receipt?.schemaVersion===1&&Number.isSafeInteger(receipt.bytes)&&receipt.bytes>0&&receipt.bytes<=MAX_EXPANDED&&
  fullHash(receipt.hash)&&typeof receipt.deflate==='string'&&receipt.deflate.length<=Math.ceil(MAX_PACKED/3)*4);
 if(budget){check(receipt.bytes<=budget.remaining);budget.remaining-=receipt.bytes;}
 const compressed=Buffer.from(receipt.deflate,'base64');
 check(compressed.length<=MAX_PACKED&&compressed.toString('base64')===receipt.deflate);
 const {buffer,engine}=zlib.inflateRawSync(compressed,{maxOutputLength:receipt.bytes,info:true});
 check(engine.bytesWritten===compressed.length&&buffer.length===receipt.bytes&&sha(buffer)===receipt.hash);
 return JSON.parse(buffer);
}
const versionOf=file=>sha(fs.readFileSync(path.join(__dirname,file)));
const condition=(id,label)=>[text(id),text(label)];
function screenMatches(result,binding,rows,at){
 if(!binding||!clock(result?.asOf)||result.asOf>at||!fullHash(binding.configHash))return null;
 const engine=versionOf('../strategy/a-share-patterns.js');
 const ladder=versionOf('../strategy/research-v2-limit-ladder-engine.js');
 const originals=new Map(binding.parameters.map(s=>[strategyIdentity(s),s]));
 const symbols=result.items.map((item,i)=>{
  const r=rows[i],q=item.quality,s=item.strategy,groups=[];
  check(r.symbol===item.symbol);
  if(!s||q?.usable!==true)return [r.symbol,null];
  let unknown=0;
  const add=(kind,id,label,version,conditions,window=null,warning=false)=>{
   if(!text(id)||!text(label)||!text(version)||!conditions.length||conditions.some(c=>!c[0]||!c[1])){unknown++;return;}
   groups.push([kind,id,label,version,conditions,window,warning]);
  };
  // The native engine can have multiple winners even if aggregate or absolute
  // risk vetoes selection. Retain each match and the independent veto.
  const strategies=s.strategies||[],seen=new Set();
  for(const v of strategies){
   const original=originals.get(v.strategyIdentity);
   if(!original||seen.has(v.strategyIdentity)||v.configurationValid===false){unknown++;continue;}
   seen.add(v.strategyIdentity);
   if(v.counterEvidence?.some(x=>x.status==='input-unavailable'))unknown++;
   if(v.pass!==true||!(v.multiplier>0&&v.strategyWeight>0))continue;
   const evidence=v.hits.map(h=>{
    const def=original.rules.find(d=>(d.id||d.field)===h.id);
    check(def&&Number(def.weight)===h.weight);
    const expression=def.op==='between'?' · '+def.field+' ∈ ['+def.min+', '+def.max+']':
      def.value===undefined?'':' · '+def.field+' '+def.op+' '+def.value;
    return condition(h.id,(h.label||def.field)+expression);
   });
   add('strategy',v.strategyId||v.strategyIdentity,v.name,s.version||s.configHash,evidence);
  }
  if(seen.size!==originals.size)unknown++;
  const playbooks=s.playbookAnalysis?.playbooks||[];
  if(playbooks.length!==books.playbooks.length)unknown++;
  for(const v of playbooks){
   if(v.status==='insufficient_data')unknown++;
   if(v.status==='candidate')add('playbook',v.id,v.label,books.version,[condition(v.id,v.reason)]);
  }
  if(item.patterns?.usable){
   for(const p of item.patterns.matched||[])add('pattern',p.id,p.label,engine,
     [condition(p.id,p.label)],Number.isSafeInteger(p.requiredBars)?p.requiredBars+' 根日线':null,p.side==='bearish');
   if(item.patterns.checks?.some(p=>p.status==='insufficient_data'))unknown++;
  }else unknown++;
  // Eligibility means the rule could run, including stocks with no board.
  // A broken board remains an observation, never a positive ladder hit.
  if(item.ladder?.eligible===true&&Number.isSafeInteger(item.ladder.streak)&&item.ladder.streak>0)
   add('ladder','limit-ladder',item.ladder.stage,ladder,
    [condition('stage',item.ladder.stage)],item.ladder.streak+' 连板');
  else if(item.ladder?.eligible===true&&item.ladder.streak===0&&item.ladder.stage==='断板观察')
   add('ladder','broken-board','断板观察',ladder,[condition('stage','前一日封板，当日未封板')],'断板观察',true);
  else if(!Number.isSafeInteger(item.ladder?.streak))unknown++;
  const early=item.earlyResearch;
  if(early?.status==='observed-unverified'){
   for(const [list,warning] of [[early.signals,false],[early.riskSignals,true]])
    for(const p of list||[])add('early',p.id,p.label||p.name||p.id,early.ruleVersion,
     [condition(p.id,p.detail||p.reason||p.label||p.name||p.id)],early.stage,warning);
  }else if(early)unknown++;
  const risk=item.blockedBySafety===true||s.riskFilter?.pass===false?'blocked':
    s.riskFilter?.pass===true&&item.blockedBySafety===false?'passed':'unknown';
  return [r.symbol,{source:text(q.source),feedAt:clock(q.timestamp)&&q.timestamp<=result.asOf?q.timestamp:null,
   basisDay:text(q.barDate||item.patternDate),quality:q.simulated?'simulated':q.historical?'historical':q.fresh?'observed-unverified':'stale',
   risk,status:r.status,unknown,groups}];
 });
 return pack({type:'original-screen-matches',asOf:result.asOf,configHash:binding.configHash,
  inputHash:store.digest([binding,rows]),symbols});
}
function attachMatchReceipt(record,result){
 if(!record.strategyBinding)return record;
 try{
  const matchReceipt=screenMatches(result,record.strategyBinding,record.rows,record.asOf);
  if(matchReceipt&&Buffer.byteLength(JSON.stringify(record))+matchReceipt.deflate.length<2*1024*1024-8192)
   return {...record,matchAsOf:result.asOf,matchReceipt};
 }catch{/* The original screen remains authoritative on a projection failure. */}
 return {...record,...(clock(result.asOf)&&result.asOf<=record.asOf?{matchAsOf:result.asOf}:{}),matchReceiptStatus:'unavailable'};
}
// Only a successfully persisted publication can enter this private history.
// A display-only GET never calls this path. Identity is the actual retained
// checksum, not a transient page token or a new calculation of the rules.
let quantVersion;
function recordQuant(root,snapshot,checksum){
 check(fullHash(checksum)&&clock(snapshot.asOf)&&snapshot.snapshotDay===day(snapshot.asOf));
 quantVersion??=versionOf('../../server.js');
 const date=snapshot.snapshotDay;
 const rows=snapshot.rows.map(v=>[v.code,v.name,v.quoteAt,v.receivedAt,v.quoteSource,v.riskLevel,v.blocked,
  v.hit.map(h=>[h.id,h.text]),v.historyThrough??null]);
 const receipt=pack({type:'quant-six',asOf:snapshot.asOf,total:snapshot.totalScanned,complete:snapshot.scanCoverage?.completeForScope===true,
  version:quantVersion,checksum,rows});
 const data={type:'quant-match-publication-v1',asOf:snapshot.asOf,day:date,checksum,receipt,...store.FLAGS};
 return store.appendEvent(path.join(store.privateRoot(root),date),'diagnostic',data,{requestId:'six_'+checksum});
}
module.exports={attachMatchReceipt,recordQuant,unpack,screenMatches,clock,fullHash,check,text};
