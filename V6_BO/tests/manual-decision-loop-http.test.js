'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('node:path'),
  fs = require('node:fs'),
  http = require('node:http'),
  { spawnSync } = require('node:child_process');
const { createFixture } = require('./helpers/v6-studio-fixture'),
  W = require('../src/core/research-workspace'),
  { fixture } = require('./helpers/research-workspace-fixtures');
const endpoint = '/api/research/manual-loop';

test('real HTTP reports a held writer as 409 and permits the unchanged draft after release',
  {timeout:45000},async t=>{
    const f=await createFixture({count:1});t.after(()=>f.close());
    const source=W.saveObservation(fixture(),{workspaceRoot:path.join(f.tmp,'data','research-workspace')},
      {requestId:'synthetic_lock_http_source'});
    const frozen=await f.request(endpoint,'POST',{action:'freeze',requestId:'synthetic_lock_http_freeze',
      expectedRevision:0,runId:source.runId,shares:100,limitPrice:'10'});
    assert.equal(frozen.status,200,JSON.stringify(frozen.body));
    const read=async()=>(await f.request(endpoint)).body.result;
    const before=await read(),draft={action:'fill',requestId:'synthetic_lock_http_fill',expectedRevision:before.revision,
      planId:frozen.body.result.recordId,fill:{reference:'synthetic_lock_http_reference',side:'buy',quantity:100,
        price:'10',fee:'5',executedAt:'2026-11-12T10:00:00+08:00'}};
    const guard=require('../src/core/account-process-lock').acquireAccountGuard(path.join(f.tmp,'data','manual-decision-loop','workspace'));
    try{
      const blocked=await f.request(endpoint,'POST',draft);
      assert.equal(blocked.status,409,JSON.stringify(blocked.body));assert.equal(blocked.body.ok,false);
    }finally{fs.closeSync(guard);}
    assert.deepEqual(await read(),before);
    const saved=await f.request(endpoint,'POST',draft);assert.equal(saved.status,200,JSON.stringify(saved.body));
    const after=await read();assert.equal(after.revision,before.revision+1);assert.equal(after.activePositions[0].quantity,100);
    const repeated=await f.request(endpoint,'POST',draft);assert.equal(repeated.status,200);
    assert.equal(repeated.body.result.reused,true);assert.deepEqual(await read(),after);
  });

// Exercise the production renderer against a real HTTP journal response. This
// lightweight DOM does not claim to replace the independent Chromium gate.
class Element {
  constructor(tag) { this.tag=tag; this.children=[]; this.attrs={}; this.handlers={}; }
  append(...children) { this.children.push(...children.flat()); }
  replaceChildren(...children) { this.children=[]; this.append(...children); }
  setAttribute(name,value) { this.attrs[name]=String(value); }
  addEventListener(name,run) { this.handlers[name]=run; }
  get textContent() { return this.children.map(n=>typeof n==='string'?n:n.textContent).join(''); }
  set textContent(value) { this.children=[String(value)]; }
}
function descendants(node,predicate) {
  return [...(predicate(node)?[node]:[]),...node.children.filter(n=>n instanceof Element).flatMap(n=>descendants(n,predicate))];
}
async function renderHttpJournal(t,f) {
  const oldNode=global.Node,oldDocument=global.document;
  global.Node=Element;
  global.document={createElement:tag=>new Element(tag),createTextNode:value=>String(value)};
  t.after(()=>{global.Node=oldNode;global.document=oldDocument;});
  const {pathToFileURL}=require('node:url');
  const [{renderManualLoop},{h,button,section,field,note,table}]=await Promise.all([
    import(pathToFileURL(require.resolve('../public/nova/manual-loop.js')).href),
    import(pathToFileURL(require.resolve('../public/nova/ui.js')).href),
  ]);
  let painted;
  const node=renderManualLoop({role:'edit'},{el:h,action:button,panel:section,field,notice:note,
    input:(name,value,type,attrs)=>h('input',{name,value,type,...attrs}),
    select:(name,choices,value)=>h('select',{name,value},choices.map(([key,label])=>h('option',{value:key},label))),
    table:(columns,rows)=>table(columns.map(([label,value])=>({label,value})),rows),
    privateView:()=>note('需编辑身份'),
    request:async(_ctx,url)=>{const response=await f.request(url);assert.equal(response.status,200);return response.body;},
    form:(title,description,fields,label)=>section(title,description,fields,button(label,()=>{})),
    asyncRegion:(_ctx,read,paint)=>{const host=h('div');painted=read().then(value=>host.append(paint(value,async()=>{})));return host;},
  });
  await painted;
  return node;
}

test('real HTTP preserves three closed/reopened periods and the actual UI blocks current mismatches with its exact message',
  {timeout:45000},async t=>{
    const f=await createFixture({count:1});t.after(()=>f.close());
    const source=W.saveObservation(fixture(),{workspaceRoot:path.join(f.tmp,'data','research-workspace')},
      {requestId:'synthetic_reconciliation_http_source'});
    let sequence=0;
    const read=async()=>{const response=await f.request(endpoint);assert.equal(response.status,200);return response.body.result;};
    const write=async(action,body={})=>f.request(endpoint,'POST',{
      action,...body,expectedRevision:(await read()).revision,requestId:'reconciliation_http_'+(++sequence),
    });
    for(const [index,[buyDay,sellDay]] of [
      ['2026-11-12','2026-11-13'],['2026-11-16','2026-11-17'],['2026-11-18','2026-11-19'],
    ].entries()) {
    const frozen=await write('freeze',{runId:source.runId,shares:100,limitPrice:'10'});
    assert.equal(frozen.status,200,JSON.stringify(frozen.body));
    const planId=frozen.body.result.recordId;
    const buy={reference:'http-reconcile-buy-'+index,side:'buy',quantity:100,price:'10',fee:'5',executedAt:buyDay+'T10:00:00+08:00'};
    const sell={reference:'http-reconcile-sell-'+index,side:'sell',quantity:100,price:'11',fee:'6',executedAt:sellDay+'T10:00:00+08:00'};
    for(const fill of [buy,sell]){const response=await write('fill',{planId,fill});assert.equal(response.status,200,JSON.stringify(response.body));}
    const mismatch=await write('reconcile',{planId,statement:{sourceLabel:'independent mismatched fee',rows:[buy,{...sell,fee:'7'}]}});
    assert.equal(mismatch.status,200,JSON.stringify(mismatch.body));
    let snapshot=await read(),plan=snapshot.plans[0];
    assert.equal(plan.reconciliation.matched,false);assert.equal(plan.reconciliationCurrent,true);
    assert.equal(plan.status,'needs-reconciliation');assert.equal(plan.totals.netPnlCents,8900);
    const before=snapshot.revision,rejected=await write('review',{planId,note:'不一致不能完成复盘'});
    assert.equal(rejected.status,422);assert.match(rejected.body.error,/逐字段对账一致/);
    assert.equal((await read()).revision,before,'rejected review must not append an event');
    if(index===0) {
      const node=await renderHttpJournal(t,f);
      assert.ok(descendants(node,n=>n.textContent==='交割记录不一致，不能完成复盘。').length);
      assert.equal(descendants(node,n=>n.tag==='button'&&n.textContent==='冻结复盘').length,0);
      assert.doesNotMatch(node.textContent,/原对账依据已有变化/);
    }
    const matched=await write('reconcile',{planId,statement:{sourceLabel:'independent corrected fee',rows:[buy,sell]}});
    assert.equal(matched.status,200,JSON.stringify(matched.body));
    snapshot=await read();plan=snapshot.plans[0];
    assert.equal(plan.reconciliation.matched,true);assert.equal(plan.reconciliationCurrent,true);assert.equal(plan.status,'reconciled');
    assert.equal(plan.reconciliations.length,2);assert.equal(plan.reconciliations[0].matched,false);
    const reviewed=await write('review',{planId,note:'逐字段一致后冻结实际费用净额'});
    assert.equal(reviewed.status,200,JSON.stringify(reviewed.body));
    snapshot=await read();plan=snapshot.plans[0];assert.equal(plan.reviewCurrent,true);assert.equal(plan.status,'reviewed');
    assert.equal(plan.review.result.netPnlCents,8900);
    assert.equal(snapshot.positions.length,index+1);assert.equal(snapshot.activePositions.length,0);
    assert.equal(new Set(snapshot.positions.map(p=>p.positionId)).size,index+1);
    assert.ok(snapshot.positions.every(p=>p.quantity===0&&p.realizedPnlCents===8900));
    }
  });

test(
  'real HTTP journal is private, same-origin, bounded, CAS/idempotent and shared between devices',
  { timeout: 45000 },
  async (t) => {
    const f = await createFixture({ count: 1 });
    t.after(() => f.close());
    const root = path.join(f.tmp, 'data', 'manual-decision-loop');
    const source = W.saveObservation(
      fixture(),
      { workspaceRoot: path.join(f.tmp, 'data', 'research-workspace') },
      { requestId: 'synthetic_http_source' },
    );
    let r = await f.request(endpoint);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.result.revision, 0);
    assert.match(r.headers['cache-control'], /no-store/);
    assert.equal(fs.existsSync(root), false);
    for (const token of ['', f.viewerToken]) {
      r = await f.request(endpoint, 'GET', null, token);
      assert.notEqual(r.body?.ok, true);
      assert.equal(r.body?.result, undefined);
    }
    for (const q of ['?token=' + f.token, '?root=/etc', '?limit=10'])
      assert.notEqual((await f.request(endpoint + q)).body?.ok, true);
    assert.equal((await f.request(endpoint, 'DELETE')).status, 405);
    const body = {
      action: 'freeze',
      runId: source.runId,
      shares: 100,
      limitPrice: '10',
      requestId: 'http_loop_freeze',
      expectedRevision: 0,
    };
    assert.equal(
      (await f.request(endpoint, 'POST', body, f.viewerToken)).status,
      403,
    );
    assert.equal(fs.existsSync(root), false);
    r = await new Promise((resolve, reject) => {
      const raw = JSON.stringify(body),
        req = http.request(
          {
            hostname: '127.0.0.1',
            port: f.port,
            path: endpoint,
            method: 'POST',
            headers: {
              Authorization: 'Bearer ' + f.token,
              Origin: 'https://evil.invalid',
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(raw),
            },
          },
          (res) => {
            res.resume();
            res.on('end', () => resolve(res.statusCode));
          },
        );
      req.on('error', reject);
      req.end(raw);
    });
    assert.equal(r, 403);
    assert.equal(fs.existsSync(root), false);
    assert.equal(
      (await f.request(endpoint, 'POST', { ...body, note: 'x'.repeat(66000) }))
        .status,
      413,
    );
    r = await f.request(endpoint, 'POST', body);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const planId = r.body.result.recordId;
    assert.equal(
      (await f.request(endpoint, 'POST', body)).body.result.reused,
      true,
    );
    assert.equal(
      (
        await f.request(endpoint, 'POST', {
          ...body,
          requestId: 'http_loop_stale',
        })
      ).status,
      409,
    );
    assert.equal(
      (await f.request(endpoint, 'POST', { ...body, shares: 200 })).status,
      409,
    );
    assert.equal(
      (
        await f.request(endpoint, 'POST', {
          action: 'validate',
          planId,
          candidateId: 'a'.repeat(64),
          requestId: 'http_bad_path',
          expectedRevision: 1,
          path: '/etc/passwd',
        })
      ).status,
      422,
    );
    const second = await f.request(endpoint);
    assert.equal(second.body.result.revision, 1);
    assert.equal(second.body.result.plans[0].id, planId);
    assert.equal(second.body.result.plans[0].risk.aiMayChangeLimits, false);
    assert.equal(second.body.result.canTrade, false);
    const done = {
      action: 'not-executed',
      planId,
      reason: '合成HTTP测试未执行',
      expectedRevision: 1,
      requestId: 'http_loop_not_executed',
    };
    assert.equal((await f.request(endpoint, 'POST', done)).status, 200);
    assert.equal(
      (await f.request(endpoint)).body.result.summary.notExecuted,
      1,
    );
    const replay = spawnSync(
      process.execPath,
      [
        '-e',
        'process.stdout.write(JSON.stringify(require(process.argv[1]).view(process.argv[2])))',
        path.resolve(__dirname, '../src/core/manual-decision-loop'),
        root,
      ],
      { encoding: 'utf8', timeout: 10000 },
    );
    assert.equal(replay.status, 0, replay.stderr);
    assert.equal(JSON.parse(replay.stdout).revision, 2);
    for (const secret of [
      f.token,
      f.viewerToken,
      f.tmp,
      'private-test-value',
      '"calendar":{"schemaVersion"',
    ])
      assert.ok(!JSON.stringify(second.body).includes(secret));
    assert.equal(second.body.result.plans[0].calendar.sessions, undefined);
    const files = fs.readdirSync(root);
    assert.deepEqual(
      files.filter((s) => s.endsWith('.json')),
      ['000001.json', '000002.json'],
    );
  },
);
