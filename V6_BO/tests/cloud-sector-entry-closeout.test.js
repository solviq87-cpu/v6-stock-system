'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../server.js'), 'utf8');
function between(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}
function fn(start) { return between(start, '\n}\n') + '\n}'; }
const guard = fn('function guard(name, fn)');
const helper = fn('async function guardedSectorRefresh()');
// Use the actual source entry through its first original await. The provider
// body beyond that boundary is deliberately not exercised by this test.
const entry = between('async function refreshSectorsZT() {', '  const _ztDay =') + '\nreturn _dataDay;\n}';
const evidence = fn('async function refreshLimitReviewEvidence(expectedDate)');
const startup = between("    if (isTradingTime()) await initStep('板块涨停',", "    else await initStep('复盘资料核验'");
const automatic = between('      const _sectorRun = await guardedSectorRefresh();', '      // ⚠️ 必须重算：');
const manual = between('        const _sectorRun = await guardedSectorRefresh();', '        // ⛔ 复盘模块修（2026-10-28）：');
const panel = between("    if (mod === 'review') tasks.push(_g('review', async () => {", '    // 次日作战计划');
const scheduler = between("  tracedInterval('sectorszt',guard('sectorsZT', async () => {", '\n  // 盘面摘要');
function deferred() { let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject}; }
function fixture() {
  const d=deferred(), busy=new Map(), state={calls:0,reviews:0,pushes:[],remedies:[],warnings:[],day:'20261130'};
  const S={}, quiet={warn:x=>state.warnings.push(x),error:x=>state.warnings.push(x),log(){}};
  const req={},refreshToken=Symbol('owner');
  const c=vm.createContext({req,refreshToken,isEditorReq:(request,token)=>request===req&&token===refreshToken&&!state.revoked,_taskBusy:busy,S,Date,console:quiet,dataTradeDay:()=>{state.calls++;return d.promise;},
    require(id){if(id.endsWith('limit-review-verification'))return {RETRY_MS:1000,limitReviewVerificationDue:()=>true,reviewSourceSession:()=>{throw Error('stop after first source await');}};if(id.endsWith('limit-reason-evidence'))return {normalizeDay:x=>x};throw Error('unexpected require');},
    computeReview:async()=>{state.reviews++;},todayStr:()=>state.day,ds:state.day,initStep:async(name,work)=>work(),
    isTradingTime:()=>true,setInterval:work=>{c.tick=work;},SECTORS_ZT_MS:30000,
    pushLog:(...args)=>state.pushes.push(args),remedyDone:(...args)=>state.remedies.push(args),RVT:'fixture',_skipped:[],_refreshErrors:[],tasks:[],mod:'review'});
  const verifyTimer=require('./helpers/fayo-traced-scheduler-fixture').install(c,source,'sectorszt',30000);
  vm.runInContext(guard+'\n'+helper+'\n'+entry+'\n'+evidence+'\n'+scheduler+'\n'+
    'async function start(){'+startup+'}\n'+
    'async function auto(){'+automatic+'\nawait computeReview();}\n'+
    'async function manual(){'+manual+'\nawait computeReview();}\n'+
    'function _g(name,work){return guard(name,work)();}\n'+
    'async function panel(){'+panel+'\nawait Promise.all(tasks.splice(0));}',c);
  verifyTimer();
  return {d,c,state,S,busy};
}
async function compete(h,kind) { if(kind==='start')await assert.rejects(h.c.start(),/仍在运行/);else await h.c[kind](); }
const callers=['start','auto','manual','panel'];
test('all known full-sector entry calls are inside the original shared guard or the new guarded helper',()=>{
  const calls=source.split('\n').filter(l=>!l.trim().startsWith('//')&&/\brefreshSectorsZT\s*\(/.test(l)).map(l=>l.trim());
  assert.deepEqual(calls.sort(),['async function refreshSectorsZT() {','await refreshSectorsZT();','if (isTradingTime()) await refreshSectorsZT();',"if (_want('sectors')) tasks.push(_g('sectorsZT', () => refreshSectorsZT()));"].sort());
  assert.match(helper,/guard\('sectorsZT', async \(\) => \{\s*await refreshSectorsZT\(\);/);
  assert.match(scheduler,/tracedInterval\('sectorszt',guard\('sectorsZT'/);
  assert.match(source,/initStep\('复盘资料核验',guard\('sectorsZT',\(\)=>refreshLimitReviewEvidence\(\)\)/);
  assert.match(source,/_g\('sectorsZT',\(\)=>refreshLimitReviewEvidence\(reviewDateRequest\)\)/);
  assert.match(source,/_refreshErrors\.concat\(rs\.filter/);
});
test('actual scheduler prefix blocks all four formerly direct callers; no stale downstream work',async()=>{
 const h=fixture(),pending=h.c.tick();for(const kind of callers)await compete(h,kind);
 assert.equal(h.state.calls,1);assert.equal(h.state.reviews,0);assert.equal(h.busy.has('sectorsZT'),true);
 assert.equal(h.state.remedies[0][1].ok,false);assert.match(h.state.pushes[0][0],/本次不推送/);assert.equal(h.c._skipped[0],'sectorsZT');
 h.d.resolve('2026-11-30');await pending;assert.equal(h.busy.size,0);await h.c.auto();assert.equal(h.state.calls,2);assert.equal(h.state.reviews,1);
});
test('actual read-only scheduled evidence does not masquerade as full refresh',async()=>{
 const h=fixture();h.c.isTradingTime=()=>false;const pending=h.c.tick();h.c.isTradingTime=()=>true;for(const kind of callers)await compete(h,kind);
 assert.equal(h.state.calls,1);assert.equal(h.state.reviews,0);assert.equal(h.S.ztReviewVerification.status,'checking');
 h.d.reject(Error('synthetic failure'));await pending;assert.equal(h.S.ztReviewVerification.status,'failed');assert.equal(h.busy.size,0);
});
for(const first of callers)test(first+' acquires same scheduled lock before its first await',async()=>{
 const h=fixture(),pending=h.c[first]();await h.c.tick();await h.c.guard('sectorsZT',()=>h.c.refreshLimitReviewEvidence())();
 for(const other of callers.filter(x=>x!==first))await compete(h,other);
 assert.equal(h.state.calls,1);assert.equal(h.state.reviews,0);assert.equal(h.busy.has('sectorsZT'),true);
 h.d.resolve('2026-11-30');await pending;assert.equal(h.busy.size,0);assert.equal(h.state.reviews,first==='start'?0:1);
});
test('observer timeout cannot release actual sector task; failure permits explicit retry',async()=>{
 const h=fixture(),pending=h.c.guardedSectorRefresh();await assert.rejects(Promise.race([pending,Promise.reject(Error('observer timeout'))]),/timeout/);
 assert.equal((await h.c.guardedSectorRefresh()).reason,'busy');assert.equal(h.state.calls,1);assert.equal(h.busy.has('sectorsZT'),true);
 h.d.reject(Error('source unavailable'));assert.equal((await pending).reason,'failed');assert.equal(h.busy.size,0);
 h.c.refreshSectorsZT=async()=>{};assert.equal((await h.c.guardedSectorRefresh()).ok,true);
});
test('panel error explicitly reports no fresh review; auto refuses work across request day',async()=>{
 const h=fixture(),p=h.c.panel();h.d.reject(Error('source unavailable'));await p;
 assert.equal(h.state.reviews,0);assert.match(h.c._refreshErrors[0],/未重算/);assert.equal(h.busy.size,0);
 const x=fixture(),a=x.c.auto();x.state.day='20261201';x.d.resolve('2026-12-01');await a;assert.equal(x.state.reviews,0);assert.equal(x.busy.size,0);
});

test('panel loses ownership during sector refresh and may not publish a review',async()=>{
 const h=fixture(),pending=h.c.panel();
 assert.equal(h.state.calls,1);h.state.revoked=true;
 h.d.resolve('2026-11-30');await pending;
 assert.equal(h.state.reviews,0);assert.equal(h.busy.size,0);
});
