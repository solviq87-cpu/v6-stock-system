'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const budget = require('../src/server/worker-admission-budget');
const {readTaskbook} = require('../src/server/taskbook-read');
const {serveEntry} = require('../src/core/fayo-integration-runtime.cjs');
const missing = require('node:path').join(require('node:os').tmpdir(), 'no-taskbook-'+process.pid, 'a','b');

test('a cold reader shares the pending computation and releases a failed key', async () => {
  const read = () => readTaskbook('same',missing,'2026-12-25');
  const first = read();
  assert.equal(read(), first);
  await assert.rejects(first,/taskbook unavailable/);
  const retry = read();
  assert.notEqual(first,retry);
  await assert.rejects(retry,/taskbook unavailable/);
});

test('saturation never sends heavy verification back to the main thread', async t => {
  const acquire = t.mock.method(budget,'tryAcquire',()=>null);
  await assert.rejects(readTaskbook('busy',missing,'2026-12-25'),/capacity unavailable/);
  assert.equal(acquire.mock.calls[0].arguments[0],'research-workspace');
});

test('a host without validation archives still denies viewers and gives editors an explicit dependency error', async () => {
  for (const permitted of [false,true]) {
    let result, code, probes = 0;
    await serveEntry({req:{method:'GET'},u:new URL('http://localhost/api/fayo/taskbook-verification'),
      root:missing,handle(req,res) {
        probes++;
        res.writeHead(permitted ? 200 : 403);
        res.end(JSON.stringify({ok:permitted}));
      },res:{setHeader(){},writeHead(c){code=c;},end(s){result=JSON.parse(s);}}});
    assert.equal(probes,1);
    assert.equal(code,permitted?503:403);
    assert.equal(result.ok,false);
    assert.equal(result.error.code,permitted?'ARCHIVE_UNAVAILABLE':'PERMISSION_DENIED');
    assert.equal(result.data,null);
    assert.equal(result.formallyAcceptedNew,0);
    assert.ok(!JSON.stringify(result).includes(missing));
  }
});
