'use strict';

// The existing holdings file and its audit retain their on-disk formats.
// Until both renames are durable the original settings writer's private
// backup is the rollback copy. The intent contains no portfolio or audit data.
const path=require('node:path');
const {createHash}=require('node:crypto');
const {readBoundedEvidenceBytes}=require('../core/bounded-evidence-json');
const {withAccountLock}=require('../core/account-process-lock');
const {syncDirectory,writePrivateSettings}=require('./settings-paths');
const digest=x=>createHash('sha256').update(x).digest('hex');
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const conflict=()=>Error('持仓文件或变更记录已变化，请重新读取资产簿');
const uncertain=()=>Object.assign(Error('持仓提交状态待核验，原件保留，请勿重复提交'),{code:'HOLDINGS_COMMIT_UNCERTAIN'});
function read(file,privateFile=false,limit=64*1024*1024){
  try{
    const {raw,stat}=readBoundedEvidenceBytes(file,{minBytes:0,maxBytes:limit,rejectPublic:true,localOnly:true,requireMode600:privateFile});
    if(stat.nlink!==1n||privateFile&&process.getuid&&stat.uid!==BigInt(process.getuid()))throw uncertain();
    const sha=digest(raw);
    // Rename changes ctime. Match the staged inode, original bytes and mtime.
    return {sha,id:digest([stat.dev,stat.ino,stat.mtimeNs,stat.size,sha].join(':')),raw};
  }catch(error){if(error.code==='ENOENT')return null;throw error;}
}
function createHoldingsCommit({fs,dir,isReplica}){
  const file=path.join(dir,'holdings.json'),ops=path.join(dir,'.holdings_ops.json');
  const marker=path.join(dir,'holdings.json.pending'),guard=file+'.guard';
  const state=file=>read(file)?.sha??null;
  const pending=()=>fs.lstatSync(marker,{throwIfNoEntry:false})!==undefined;
  const rootId=()=>{
    const s=fs.lstatSync(dir,{bigint:true});
    if(!s.isDirectory()||fs.realpathSync(dir)!==path.resolve(dir))throw uncertain();
    return digest([s.dev,s.ino].join(':'));
  };
  const guardId=()=>{
    const s=fs.lstatSync(guard,{bigint:true,throwIfNoEntry:false});
    if(!s)return undefined;
    if(!s.isFile()||s.nlink!==1n)throw uncertain();
    return s.dev+':'+s.ino;
  };
  const sync=()=>{
    const fd=fs.openSync(dir,'r');
    try{syncDirectory(fs,fd);}finally{fs.closeSync(fd);}
  };
  function locked(run){
    const root=rootId(),prior=guardId();
    return withAccountLock(file,()=>{
      const held=guardId();
      if(!held||prior&&held!==prior)throw uncertain();
      const check=()=>{if(guardId()!==held||rootId()!==root)throw uncertain();};
      check();return run(check);
    },{expectedGuardIdentity:prior,oldLockRecovery:false});
  }
  function finish(markerId,check){
    check();
    if(read(marker,true,4096)?.id!==markerId)throw uncertain();
    fs.unlinkSync(marker);sync();
  }
  function recover(check){
    const entry=read(marker,true,4096);
    if(!entry)return;
    const {tx,seal}=JSON.parse(entry.raw);
    if(!tx||tx.v!==1||tx.root!==rootId()||digest(JSON.stringify(tx))!==seal||
       !hash(tx.stage)||!hash(tx.next)||!hash(tx.nextOps)||
       tx.oldOps!==null&&!hash(tx.oldOps)||
       (tx.old===null?tx.backup!==null||tx.copy!==null:
        !hash(tx.old)||!hash(tx.copy)||typeof tx.backup!=='string'||
        !/^\.holdings\.json\.[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.bak$/.test(tx.backup)))throw uncertain();
    const current=read(file),data=current?.sha??null,journal=state(ops);
    // Complete old or new pair. Neither path rewrites a committed record.
    if(data===tx.old&&journal===tx.oldOps||data===tx.next&&journal===tx.nextOps){
      finish(entry.id,check);return;
    }
    // A new ledger without its audit was never acknowledged. Reuse only the
    // writer's own verified backup (or the exact first-write inode).
    if(current?.id!==tx.stage||data!==tx.next||journal!==tx.oldOps)throw uncertain();
    const backup=tx.backup&&path.join(dir,tx.backup);
    if(backup){
      const old=read(backup,true);
      if(old?.sha!==tx.old||old.id!==tx.copy)throw uncertain();
    }
    check();
    if(read(marker,true,4096)?.id!==entry.id||state(ops)!==tx.oldOps||
       read(file)?.id!==tx.stage||backup&&read(backup,true)?.id!==tx.copy)throw uncertain();
    if(backup)fs.renameSync(backup,file);
    else fs.unlinkSync(file);
    sync();
    if(state(file)!==tx.old||state(ops)!==tx.oldOps)throw uncertain();
    finish(entry.id,check);
  }
  let observed;
  function load(){
    // A read-only projection may supply just readFileSync. It cannot write
    // or resolve a pending disk transaction.
    if(typeof fs.lstatSync!=='function')return fs.readFileSync(file,'utf8');
    try{
      if(pending())locked(recover);
      const data=read(file);
      if(pending())throw uncertain();
      observed=data?.sha??null;
      return data?.raw.toString('utf8')??null;
    }catch{throw uncertain();}
  }
  function change(run){
    if(observed===undefined)throw uncertain();
    const role=()=>typeof isReplica==='function'?isReplica():false;
    const starting=role();
    if(typeof starting!=='boolean')throw conflict();
    return locked(check=>{
      if(pending())recover(check);
      const old=observed,oldOps=state(ops);
      const ensure=()=>{
        check();
        if(role()!==starting)throw conflict();
      };
      const initial=()=>{
        ensure();
        if(state(file)!==old||state(ops)!==oldOps||pending())throw conflict();
      };
      initial();
      const pair=(next,nextOps)=>{
        let tx,markerId,writingOps=false;
        const record={
          prepare(temp,backup){
            initial();
            const staged=read(temp,true),prior=backup&&read(backup,true);
            if(staged?.sha!==digest(next)||(prior?.sha??null)!==old)throw conflict();
            tx={v:1,root:rootId(),old,oldOps,next:staged.sha,stage:staged.id,nextOps:digest(nextOps),
              backup:backup?path.basename(backup):null,copy:prior?.id??null};
            const text=JSON.stringify({tx,seal:digest(JSON.stringify(tx))});
            writePrivateSettings(marker,text,{io:fs,beforeRename:initial});
            const entry=read(marker,true,4096);
            if(entry?.sha!==digest(text))throw uncertain();
            markerId=entry.id;
            if(state(file)!==old||state(ops)!==oldOps||read(temp,true)?.id!==tx.stage||
               backup&&read(backup,true)?.id!==tx.copy)throw conflict();
            ensure();
          },
          mayRollback(){
            check();
            return read(file)?.id===tx.stage&&state(ops)===oldOps&&read(marker,true,4096)?.id===markerId;
          },
          publish(){
            writingOps=true;
            let stagedOps;
            const second={
              prepare(temp){
                const staged=read(temp,true);
                if(staged?.sha!==tx.nextOps)throw uncertain();
                stagedOps=staged.id;
              },
              mayRollback(){check();return read(ops)?.id===stagedOps;},
              publish(){
                if(!second.mayRollback()||read(file)?.id!==tx.stage||
                   read(marker,true,4096)?.id!==markerId)throw conflict();
                ensure();
              }
            };
            writePrivateSettings(ops,nextOps,{io:fs,temporary:ops+'.tmp',pair:second,beforeRename(){
              if(!record.mayRollback())throw conflict();
              ensure();
            }});
          }
        };
        try{
          writePrivateSettings(file,next,{io:fs,temporary:file+'.tmp',pair:record});
        }catch(error){
          if(markerId){
            if(state(file)!==old||state(ops)!==oldOps)throw uncertain();
            finish(markerId,check);
          }
          throw Error(writingOps?'变更记录保存失败，持仓已回滚':'持仓保存失败，请核对存储权限与可用空间',{cause:error});
        }
        observed=tx.next;
        // Both writes are verified. Cleanup failure must not invite a retry.
        try{finish(markerId,check);}catch{console.warn('[holdings] 本次变更已保存，提交标记待核验');}
      };
      const single=(value,write)=>{
        initial();write();observed=digest(value);
      };
      return run({pair,single,initial});
    });
  }
  return {load,change};
}
module.exports={createHoldingsCommit};
