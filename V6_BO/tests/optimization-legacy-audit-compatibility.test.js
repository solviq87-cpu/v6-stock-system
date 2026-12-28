'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const audit = fs.readFileSync(path.join(root, '_test_logic_audit.js'), 'utf8');

function check(source, configSource, feed, zt, writer, holdings) {
  const messages = [];
  let code = null;
  // 原检查脚本原样执行，只替换它读到的server字节；其余真实模块均保持，绝不执行正式服务。
  const io = new Proxy(fs, {get(target, key) {
    if (key !== 'readFileSync') return Reflect.get(target, key);
    return (file, ...options) => writer!==undefined && path.resolve(file)===path.join(root,'src/server/settings-paths.js') ? writer
      : holdings!==undefined && path.resolve(file)===path.join(root,'holdings.js') ? holdings
      : path.resolve(file) === path.join(root, 'server.js')
      ? source : zt!==undefined && path.resolve(file)===path.join(root,'ztpre.js') ? zt : feed !== undefined && path.resolve(file)===path.join(root, 'em.js') ? feed : configSource!==undefined && path.resolve(file)===path.join(root,'src/server/user-config-store.js')
        ? configSource : fs.readFileSync(file, ...options);
  }});
  vm.runInNewContext(audit, {__dirname: root, require: name => name === 'fs' ? io : require(name),
    console: {log: (...args) => messages.push(args.join(' '))}, process: {exit: value => {code = value;}}}, {timeout: 3000});
  return {code, failures: messages.filter(message => message.includes('❌'))};
}

function changed(original, before, after) {
  assert.ok(original.includes(before), 'the real production mutation anchor exists');
  const result = original.replace(before, after);
  assert.notEqual(result, original);
  return result;
}

test('actual legacy audit accepts the combined current dispatch interfaces without dropping its checks', () => {
  const result = check(server);
  assert.equal(result.code, 0, result.failures.join('\n'));
  assert.deepEqual(result.failures, []);
});

test('actual legacy audit still rejects a missing await on its original global task', () => {
  const source = changed(server, "guard('allStocks', async () => {\n    if (marketDisplaySession().minute!==690 && isTradingTime()) await refreshAllStocks();\n  })",
    "guard('allStocks', async () => {\n    if (marketDisplaySession().minute!==690 && isTradingTime()) refreshAllStocks();\n  })");
  const result = check(source);
  assert.equal(result.code, 1);
  assert.ok(result.failures.some(message => message.includes('allStocks: refreshAllStocks')));
});

test('actual legacy audit distinguishes an awaited returned-runtime method from a detached call', () => {
  const result = check(changed(server, 'await investmentAssistantRuntime().tick();return;', 'investmentAssistantRuntime().tick();return;'));
  assert.equal(result.code, 1);
  assert.ok(result.failures.some(message => message.includes('digest: tick')));
});

test('actual legacy audit rejects a day lock conditional inverted to mark a refused news digest', () => {
  const result = check(changed(server, 'if(pushNewsDigest([dsLabel()], digestLabel(), 5)!==false)digestSentDate = ds;',
    'if(pushNewsDigest([dsLabel()], digestLabel(), 5)===false)digestSentDate = ds;'));
  assert.equal(result.code, 1);
  assert.ok(result.failures.some(message => message.includes('日锁')));
});

test('actual legacy audit rejects a public bot substituted into the private OTP queue', () => {
  const start = server.indexOf('function feishuSecurityQueue() {'), end = server.indexOf('\n}', start) + 2;
  assert.ok(start >= 0 && end > start);
  const original = server.slice(start, end);
  const replaced = changed(original, "channel:()=>feishuChannel('private')", "channel:()=>feishuChannel('public')");
  const result = check(server.slice(0, start) + replaced + server.slice(end));
  assert.equal(result.code, 1);
  assert.ok(result.failures.some(message => message.includes('私密安全队列')));
});

test('actual legacy audit rejects removal of the sector shared guard under the traced scheduler', () => {
  const result=check(changed(server, "tracedInterval('sectorszt',guard('sectorsZT', async () => {",
    "tracedInterval('sectorszt',wrapWithoutSharedLock('sectorsZT', async () => {"));
  assert.equal(result.code,1);
  assert.ok(result.failures.some(message=>message.includes('模块 sectors 走 _g 防重入')));
});
test('actual legacy audit rejects a traced timer that bypasses its observation wrapper', () => {
  const result=check(changed(server, "function tracedInterval(name,fn,ms,schedule=setInterval){return schedule(_scheduleTrace.wrap(name,fn,ms),ms);}",
    "function tracedInterval(name,fn,ms,schedule=setInterval){return schedule(fn,ms);}"));
  assert.equal(result.code,1);
  assert.ok(result.failures.some(message=>message.includes('模块 sectors 走 _g 防重入')));
});

test('legacy audit rejects bypass of canonical durable config and a memory update ahead of disk commit',()=>{
 const cfg=fs.readFileSync(path.join(root,'src/server/user-config-store.js'),'utf8');
 for(const replacement of [
  changed(cfg,'const persisted = validateShape(JSON.parse(serialized));','const persisted = next;'),
  changed(cfg,'writePrivateSettings(file, serialized,{beforeRename:verify});','writePrivateSettings(file, JSON.stringify(candidate),{beforeRename:verify});'),
  changed(cfg,'writePrivateSettings(file, serialized,{beforeRename:verify});','saved = persisted;\n        writePrivateSettings(file, serialized,{beforeRename:verify});'),
  changed(cfg,'writePrivateSettings(file, serialized,{beforeRename:verify});','writePrivateSettings(file, serialized);'),
  changed(cfg,'expectedRevision !== current','expectedRevision === current')
 ]){
  const result=check(server,replacement);
  assert.equal(result.code,1);
  assert.ok(result.failures.some(message=>message.includes('config.json 通过原设置正本 CAS')));
 }
});


test('legacy atomic journal gate rejects bypass, wrong file, comment decoy and pre-write side effects',()=>{
 const call="const saved=atomicWrite(PUSH_LOG_FILE, JSON.stringify(PUSH_LOG.slice(0, dataCapOf('pushLog'))));";
 for(const replacement of [
  call.replace('atomicWrite(', 'fs.writeFileSync('),
  call.replace('PUSH_LOG_FILE','NEWS_FILE'),
  '// '+call+'\n  '+call.replace('atomicWrite(', 'fs.writeFileSync('),
  'mirrorDurable();\n  '+call
 ]){
  const result=check(changed(server,call,replacement));
  assert.equal(result.code,1);assert.ok(result.failures.some(message=>message.includes('pushlog.json 走原子写')));
 }
});

test('legacy atomic audit rejects a non-atomic push-log writer after original preservation',()=>{
 const result=check(changed(server, 'atomicWrite(PUSH_LOG_FILE, JSON.stringify(PUSH_LOG.slice(0, dataCapOf(\'pushLog\'))))', 'fs.writeFileSync(PUSH_LOG_FILE, JSON.stringify(PUSH_LOG.slice(0, dataCapOf(\'pushLog\'))))'));
 assert.equal(result.code,1);assert.ok(result.failures.some(message=>message.includes('pushlog.json 走原子写')));
});

test('audit rejects silent zero substitution at either turnover boundary', () => {
  const feed = fs.readFileSync(path.join(root, 'em.js'), 'utf8');
  for (const altered of [
    changed(feed, 'turnover: observed(d.hs),', 'turnover: +d.hs || 0,'),
    changed(feed, 'return Number.isFinite(n) && n >= 0 ? n : null;', 'return Number.isFinite(n) && n >= 0 ? n : 0;')
  ]) {
    const result = check(server, undefined, altered);
    assert.equal(result.code, 1);
    assert.ok(result.failures.some(m => m.includes('turnover 主源')));
  }
  const review = check(changed(server, 'turnover: Number.isFinite(z.turnover) ? +z.turnover.toFixed(1) : null,',
    'turnover: +(Number(z.turnover) || 0).toFixed(1),'));
  assert.equal(review.code, 1);
  assert.ok(review.failures.some(m => m.includes('复盘取值')));
});

test('legacy audit detects loss of durable pattern writer and corrupted archive protection',()=>{
  const original=fs.readFileSync(path.join(root,'ztpre.js'),'utf8');
  for(const [before,after,label] of [
    ['.atomicWrite(DB_FILE,','.writeFileSync(DB_FILE,','ztpre.js 原子写'],
    ['checkModel();','', 'ztpre.js 原子写'],
    ['sourceCurrent()!==true','false', 'ztpre.js 原子写'],
    ['beforeRename(){','afterRename(){', 'ztpre.js 原子写'],
    ["throw Error('形态库损坏，已停写并保留原档')",'return newDb()','ztpre.js 解析失败留档']
  ]){
    const result=check(server,undefined,undefined,changed(original,before,after));
    assert.equal(result.code,1);
    assert.ok(result.failures.some(message=>message.includes(label)));
  }
});

test('shared snapshot audit rejects missing staging, rename, durability, readback and detached callers',()=>{
 const writer=fs.readFileSync(path.join(root,'src/server/settings-paths.js'),'utf8');
 for(const step of ["io.openSync(temp, 'wx', 0o600)",'io.writeFileSync(fd, text)','io.fsyncSync(fd)',
  'io.readFileSync(temp).equals(expected)','io.renameSync(temp, file)','syncDirectory(io, dirFd)','io.readFileSync(file).equals(expected)']){
  const pos=writer.indexOf(step,writer.indexOf('function writePrivateSettings('));
  assert.ok(pos>0);
  const bad=writer.slice(0,pos)+'false'+writer.slice(pos+step.length);
  const result=check(server,undefined,undefined,undefined,bad);
  assert.ok(result.failures.some(x=>x.includes('atomicWrite 用 rename')),step);
  assert.ok(result.failures.some(x=>x.includes('审计流水原子写')),step);
 }
 const helperBypass=check(server,undefined,undefined,undefined,
  changed(writer,'try { io.fsyncSync(fd); }','try { false; }'));
 assert.equal(helperBypass.code,1);
 assert.ok(helperBypass.failures.some(x=>x.includes('atomicWrite 用 rename')),'directory sync helper must retain its real fsync');
 assert.ok(helperBypass.failures.some(x=>x.includes('审计流水原子写')),'directory sync helper bypass must fail shared consumers');
 const ops=fs.readFileSync(path.join(root,'holdings.js'),'utf8');
 assert.ok(check(server,undefined,undefined,undefined,writer,changed(ops,'writePrivateSettings(OPS_FILE','writeFileSync(OPS_FILE'))
  .failures.some(x=>x.includes('审计流水原子写')));
 assert.ok(check(changed(server,'writePrivateSettings(file,text,','writeFileSync(file,text,'))
  .failures.some(x=>x.includes('定义 atomicWrite')));
});
