'use strict';
// Engineering stress inputs only. Exercise the real offline command and
// opening guard. Neither a quote capture nor a simulated broker fill receipt.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {atLockedLimit}=require('../src/strategy/walk-forward-backtest');
const work=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-pressure-'));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const date='2026-12-22';
try {
  const intents=[],symbols=[];
  let locked=0,unlocked=0;
  for(let i=0;i<1004;i++){
    const symbol=String(600000+i);
    if(i<1000){
      for(const open of [9,9.01]){
        const result=atLockedLimit({open,priceBasis:'unadjusted',lowerLimit:9,upperLimit:11},
          {close:10},{symbol,limitPct:10},'sell');
        assert.equal(result.boundary,9);
        assert.equal(result.blocked,open===9);
        if(result.blocked){assert.match(result.reason,/排队/);locked++;}else unlocked++;
      }
    }
    intents.push({system:'fourteen',symbol,executionDate:date,side:'buy',status:'proposal-only',referencePrice:11,quantity:100});
    const row={symbol,open:i<1000?11:10.98,price:10.98,limitUpPrice:11,limitDownPrice:9,
      complete:true,stale:false,tradable:true,volume:10,volumeUnit:'lots'};
    if(i===1000)row.volume=9;
    if(i===1001)row.upperLimit=11.02;
    if(i===1002)row.open=10.99;
    symbols.push(row);
  }
  const datasetFingerprint=digest(JSON.stringify(symbols));
  const plan={mode:'paper-order-intent-plan',canTrade:false,executed:false,datasetFingerprint,intents};
  const market={asOf:date,datasetFingerprint,symbols};
  const account={cash:1104,positions:{},ledger:[]};
  const save=(name,value)=>{
    const file=path.join(work,name);
    fs.writeFileSync(file,JSON.stringify(value),{flag:'wx',mode:0o600});
    return file;
  };
  const inputs=[save('plan.json',plan),save('market.json',market),save('account.json',account)];
  const hashes=()=>inputs.map(p=>digest(fs.readFileSync(p)));
  const original=hashes();
  function run(args,name){
    const output=path.join(work,name);
    const cli=JSON.parse(execFileSync(process.execPath,[path.join(__dirname,'paper-simulate-intents.js'),...args,output]));
    const result=JSON.parse(fs.readFileSync(output));
    assert.equal(cli.canTrade,false);assert.equal(cli.brokerConnected,false);
    assert.equal(result.executed,false);assert.equal(result.accountMutated,false);
    assert.equal(result.cash,0);
    assert.deepEqual(Object.keys(result.positions),['601003']);
    assert.equal(result.ledger.length,1);
    return result;
  }
  const r=run(inputs,'first.json');
  assert.equal(r.blocked.length,1003);
  assert.equal(r.fills.length,1);
  assert.ok(r.blocked.slice(0,1000).every(x=>/涨停/.test(x.reason)));
  assert.match(r.blocked[1000].reason,/参与率/);
  assert.match(r.blocked[1001].reason,/冲突/);
  assert.match(r.blocked[1002].reason,/涨停/);
  const ledger=save('resume.json',{cash:r.cash,positions:r.positions,ledger:r.ledger});
  const resumed=run([...inputs.slice(0,2),ledger],'second.json');
  assert.equal(resumed.fills.length,0);
  assert.deepEqual(resumed.ledger,r.ledger);
  assert.deepEqual(resumed.positions,r.positions);
  assert.deepEqual(hashes(),original);
  console.log(JSON.stringify({synthetic:true,live:false,brokerConnected:false,inputHashes:original,
    openingSell:{locked,oneTickInside:unlocked},buy:{orders:intents.length,blocked:r.blocked.length,
    filled:r.fills.length,cash:r.cash,repeatedFills:resumed.fills.length},inputsUnchanged:true},null,2));
} finally {fs.rmSync(work,{recursive:true,force:true});}
