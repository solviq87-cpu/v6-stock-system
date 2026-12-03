'use strict';
// Run in a loopback-only Linux test namespace. All books are disposable.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(process.argv[2] || '.');
const {createFixture} = require(path.join(root, 'V6_BO/tests/helpers/v6-studio-fixture'));
const original = fs.readFileSync(path.join(root, 'V6_BO/server.js'), 'utf8');
const marker = 'const HD = createHoldings({ fs, path, dir: __dirname,';
const digest = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

async function main() {
  assert.deepEqual(fs.readFileSync('/proc/self/net/dev','utf8').trim().split('\n').slice(2).map(line=>line.split(':')[0].trim()), ['lo']);
  assert.ok(fs.statSync('/dev/full').isCharacterDevice());
  assert.equal(original.split(marker).length, 2);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-disk-recovery-'));
  const ledger = path.join(directory, 'holdings.json');
  const armed = path.join(directory,'armed');
  const receipt = path.join(directory,'kernel-error');
  const writer = `
    const holdingsTestIo=Object.create(fs);
    holdingsTestIo.writeFileSync=function(fd,...args){
      if(typeof fd==='number' && fs.existsSync(${JSON.stringify(armed)}) &&
         fs.readlinkSync('/proc/self/fd/'+fd)===${JSON.stringify(ledger+'.tmp')}){
        try { fs.writeFileSync('/dev/full',...args); }
        catch(error){fs.writeFileSync(${JSON.stringify(receipt)},error.code);throw error;}
      }
      return fs.writeFileSync(fd,...args);
    };
    const HD = createHoldings({fs:holdingsTestIo, path, dir:${JSON.stringify(directory)},`;
  const serverSource = original.replace(marker, writer);
  const read = f => f.request('/api/holdings?view=declared');
  const write = (f,code) => f.request('/api/holdings','POST',{action:'add',_noSync:true,item:{code, name:'隔离存储样本',cost:10,shares:100}});
  const codes = r => r.body.items.map(x=>x.code).sort();
  let f;
  try {
    f=await createFixture({count:3,serverSource});
    assert.equal((await write(f,'600000')).body.ok,true);
    const before=digest(ledger);
    fs.writeFileSync(armed,'1');
    const failed=await write(f,'600001');
    assert.equal(failed.body.ok,false);
    assert.equal(fs.readFileSync(receipt,'utf8'),'ENOSPC');
    assert.equal(digest(ledger),before);
    assert.deepEqual(codes(await read(f)),['600000']);
    assert.equal(fs.existsSync(ledger+'.tmp'),false);
    await f.close(); f=null;
    fs.unlinkSync(armed);
    f=await createFixture({count:3,serverSource});
    assert.deepEqual(codes(await read(f)),['600000']);
    assert.equal(digest(ledger),before);
    assert.equal((await f.request('/api/holdings?view=declared','GET',null,f.viewerToken)).body.items,undefined);
    assert.equal((await write(f,'600001')).body.ok,true);
    assert.deepEqual(codes(await read(f)),['600000','600001']);
    console.log(JSON.stringify({sha:require('node:child_process').execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),
      originalEntry:'/api/holdings',storage:'isolated private declaration book',kernelError:'ENOSPC',
      failedWriteRejected:true,authoritativeBytesUnchanged:true,temporaryFileRemoved:true,
      memoryRolledBack:true,restartedSameBook:true,viewerDenied:true,healthyRetryCommitted:true,
      scope:'two original test servers; only the staged write targeted /dev/full; no production volume or external transport'}));
  } finally {
    try {if(f) await f.close();} finally {fs.rmSync(directory,{recursive:true,force:true});}
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
