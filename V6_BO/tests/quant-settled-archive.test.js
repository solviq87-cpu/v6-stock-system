'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
const code='000001',day='2026-12-21',prior='2026-12-18';
const quoteAt=Date.parse(day+'T10:05:00+08:00');
const stock={code,quoteAt,tradeDate:day,preClose:11};
const bar={date:prior,open:10,close:11,high:11,low:10,volume:120};
const k={code,receivedAt:Date.parse(prior+'T16:00:00+08:00'),src:'ths',volumeUnit:'lots',
  sharesPerLot:100,adjust:'qfq',frequency:'1d',rows:[bar]};
test('only verified previous session files fill primary misses in base quant research',async t=>{
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'quant-archive-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const primary=path.join(dir,'primary'),file=path.join(dir,code+'.json');
 fs.mkdirSync(primary);
 const env={V6_CLOSE_HISTORY_DIR:dir};
 const S={klines:new Map()};
 const groups=vm.runInNewContext(source.slice(source.indexOf('async function* quantHistoryBatches('),
   source.indexOf('\nasync function quantPicksScan('))+'\nquantHistoryBatches',{
   S,require:require('node:module').createRequire(require.resolve('../server.js')),
   fs,path,process:{env},KLINE_CACHE:primary,Buffer,setImmediate
 });
 const read=async (s=stock,direct=false)=>(await groups([s],day,prior,quoteAt+500,direct).next()).value[0];
 const write=r=>fs.writeFileSync(file,JSON.stringify(r));
 write(k);
 assert.equal((await read()).priorArchive,true);
 assert.equal((await read(stock,true)).invalid,true);
 const base=async (s=stock,allowed=s)=>(await groups([s],day,prior,quoteAt+500,true,null,new Set([allowed])).next()).value[0];
 assert.equal((await base()).previousOnly,true);
 env.V6_LOCAL_READONLY_MARKET='1';
 assert.equal((await read()).invalid,true);
 assert.equal((await base()).invalid,true);
 delete env.V6_LOCAL_READONLY_MARKET;
 assert.equal((await base(stock,{...stock})).invalid,true);
 assert.equal((await base({...stock,preClose:12})).invalid,true);
 write({...k,receivedAt:quoteAt+1});
 assert.equal((await base()).invalid,true);
 write(k);
 const badFile=path.join(primary,code+'.json');
 fs.writeFileSync(badFile,'{');
 assert.equal((await base()).invalid,true);
 fs.unlinkSync(badFile);
 assert.equal((await read({...stock,preClose:12})).invalid,true);
 for(const bad of [{knownAt:quoteAt+1},{tradeDate:day},{adjust:'hfq'},{code:'000002'},
    {receivedAt:quoteAt+1},{simulated:true},{volumeUnit:'shares'},{sharesPerLot:1},
    ...[{date:day},{src:'tx'},{volumeUnit:'shares'},{finalized:false},{availableAt:quoteAt+1}]
      .map(delta=>({rows:[{...bar,...delta}]}))]){
   write({...k,...bad});assert.equal((await read()).invalid,true,JSON.stringify(bad));
 }
 write(k);
 fs.writeFileSync(path.join(primary,code+'.json'),'{');
 assert.equal((await read()).invalid,true);
 S.klines.set(code,k);
 assert.equal((await read()).storage,'memory');
 assert.equal((await read()).previousOnly,true);
 S.klines.set(code,{...k,receivedAt:quoteAt+1});
 assert.equal((await read()).invalid,true);
 S.klines.clear();
 fs.writeFileSync(path.join(primary,code+'.json'),JSON.stringify(k));
 assert.equal((await read()).previousOnly,true);
 const current={...bar,date:day,close:10};
 const input={...k,receivedAt:quoteAt+500-1200000,rows:[bar,current]};
 const save=data=>fs.writeFileSync(path.join(primary,code+'.json'),JSON.stringify(data));
 save(input);
 const trimmed=await read();
 assert.equal(trimmed.previousOnly,true);assert.equal(trimmed.expiredTail,true);
 assert.equal(trimmed.k.rows.length,1);assert.equal(trimmed.k.rows[0].date,prior);
 assert.equal(trimmed.k.receivedAt,input.receivedAt);
 assert.equal((await read({...stock,preClose:10})).invalid,true);
 save({...input,rows:[bar,{...current,simulated:true}]});
 assert.equal((await read()).invalid,true);
 save({...input,receivedAt:input.receivedAt+1});
 const fresh=await read();
 assert.equal(fresh.k.rows.length,2);assert.equal(fresh.expiredTail,false);
 assert.equal(fresh.expiresAt,quoteAt+500);
 S.klines.set(code,input);
 assert.equal((await read()).k.rows.length,1);
 assert.equal(input.rows.length,2);
});
