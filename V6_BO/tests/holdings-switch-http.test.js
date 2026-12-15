'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createFixture} = require('./helpers/v6-studio-fixture');

const code = '600000';
const item = {code, name:'隔离申报甲', shares:100, cost:10};
const route = '/api/holdings';
async function open(t) {
  // Observe the existing dispatch paths only in the disposable, offline server.
  let serverSource = fs.readFileSync(require.resolve('../server.js'), 'utf8');
  for (const head of ['function kick() {', 'function syncUpstream(apiPath, payload) {', 'function pushAll(text, force, opts) {']) {
    assert.equal(serverSource.split(head).length, 2);
    serverSource = serverSource.replace(head, head + `fs.appendFileSync(path.join(__dirname, 'effects'), '${head}');`);
  }
  const f = await createFixture({count:2, serverSource});
  t.after(() => f.close());
  const post = async (data, token) => (await f.request(route, 'POST', data, token)).body;
  const get = async () => (await f.request(route + '?view=declared')).body.items.map(({code, muted, locked}) => ({code, muted, locked}));
  const files = () => ['holdings.json', '.holdings_ops.json', 'effects'].map(name => {
    const file = path.join(f.tmp, name);
    return [fs.statSync(file).ino, fs.readFileSync(file, 'utf8')];
  });
  assert.equal((await post({action:'add', item, _noSync:true})).ok, true);
  return {post, get, files, viewer:f.viewerToken};
}

test('holdings HTTP rejects missing, coercible and misplaced switches without changing the book or dispatching', async t => {
  const {post, get, files, viewer} = await open(t);
  const initial = [{code, muted:false, locked:false}];
  assert.deepEqual(await get(), initial);
  const before = files();
  // Each write responds before kick(). A subsequent GET orders the snapshot after dispatch.
  assert.match(before[2][1], /kick/);
  const invalid = [
    {action:'mute', code}, {action:'mute', code, mute:false},
    {action:'mute', code, muted:true, mute:false}, {action:'setlocked', code},
    {action:'setlocked', code, lock:false}, {action:'setlocked', code, locked:true, lock:false},
    {action:'add', item:{...item, muted:true}}, {action:'add', item, locked:true},
    {action:'lock', item:{...item, muted:false}}, {action:'lock', item:{...item, locked:false}},
    {action:'update', code, data:{muted:false}}, {action:'update', code, data:{locked:true}, mute:false},
    {action:'update', code, mute:true}, {action:'update', code, data:[]},
    {action:'update', code, data:null}, {action:false, item}, {action:[], item}
  ];
  for (const value of ['false', 'true', 0, 1, null, {}, []]) {
    invalid.push({action:'mute', code, muted:value}, {action:'setlocked', code, locked:value},
      {action:'add', item:{...item, mute:value}}, {...item, locked:value},
      {action:'lock', item:{...item, mute:value}}, {action:'lock', ...item, locked:value},
      {action:'update', code, data:{shares:200, mute:value}},
      {action:'update', code, data:{shares:200, locked:value}});
  }
  for (const body of [{action:'mute', code, muted:true}, invalid[0]]) {
    const denied = await post(body, viewer);
    assert.equal(denied.readOnly, true);
    assert.equal(denied.ok, false);
  }
  for (const body of invalid) {
    const result = await post(body);
    assert.equal(result.ok, false, JSON.stringify(body));
    assert.ok(result.error);
    assert.deepEqual(files(), before, JSON.stringify(body));
  }
  assert.deepEqual(await get(), initial);
  assert.deepEqual(files(), before);
});

test('holdings HTTP preserves explicit booleans and the existing add, lock, update and read contracts', async t => {
  const {post, get} = await open(t);
  async function write(body, muted, locked) {
    const reply = await post({...body, _noSync:true});
    assert.equal(reply.ok, true, JSON.stringify(body));
    if (body.action === 'mute') assert.equal(reply.muted, muted);
    assert.deepEqual(await get(), [{code, muted, locked}]);
  }
  await write({action:'mute', code, muted:true}, true, false);
  await write({action:'setlocked', code, locked:true}, true, true);
  await write({action:'mute', code, muted:false}, false, true);
  await write({action:'setlocked', code, locked:false}, false, false);
  await write({action:'add', item:{...item, mute:true, locked:true}}, true, true);
  await write({...item, mute:false, locked:false}, true, true); // adding does not unmute or unlock
  await write({action:'update', code, data:{mute:false, locked:false}}, false, false);
  await write({action:'lock', item:{code, shares:100, mute:true}}, true, true);
  await write({action:'lock', code, shares:100, mute:false}, false, true);
});
