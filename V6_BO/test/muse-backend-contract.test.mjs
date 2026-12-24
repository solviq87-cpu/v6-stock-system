// 后端缺口契约清单生成器专项：覆盖/归并/不臆造路由/敏感/自检反例/渲染。
import test from 'node:test';
import assert from 'node:assert/strict';
import { backendContractList, contractForId, validateContractList,
  renderContractMarkdown, CONTRACT_CLAUSES }
  from '../public/nova/muse-backend-contract.mjs';
import { backendGapInventory } from '../public/nova/muse-backend-gaps.mjs';

test('缺口74条全覆盖不重不漏,按路由归并+待指派分开', () => {
  const list = backendContractList();
  const inv = backendGapInventory();
  assert.equal(list.summary.gapIdsCovered, 74); // P2-A52 + P1-A复杂22
  assert.equal(list.summary.gapIdsUnique, 74);
  assert.equal(list.summary.missingRouteContracts, 22);
  const routes = new Set(inv.p2aComplex52.map(r => r.route));
  assert.equal(list.summary.fieldContracts, routes.size);
  assert.equal(list.formallyAcceptedNew, 0);
  assert.deepEqual(validateContractList(list), { ok: true, problems: [] });
});

test('字段契约逐字段保留路径/类型/权限,可空与子键派生正确', () => {
  const list = backendContractList();
  const diag = list.contracts.find(c => c.route === '/api/diag');
  assert.ok(diag.ids.includes('FD006'));
  const fin = diag.fields.find(f => f.id === 'FD006');
  assert.equal(fin.path, 'financial');
  assert.equal(fin.type, 'object | null');
  assert.equal(fin.permission, 'V');
  assert.equal(fin.nullable, true);
  assert.equal(fin.needsSubkeys, true);
  assert.ok(diag.backendMustProvide.some(d => d.includes('子键清单')));
  assert.ok(diag.backendMustProvide.some(d => d.includes('真回包样本')));
  for (const c of list.contracts.filter(x => x.kind === 'field-contract')) {
    assert.equal(c.method, null); // 注册表含变体,不臆造方法
    for (const f of c.fields) assert.ok(f.type && f.permission, f.id);
  }
});

test('P1-A复杂22不臆造路由,必需字段与复核项来自规格表', () => {
  const list = backendContractList();
  const c03 = contractForId('C03', list);
  assert.equal(c03.kind, 'missing-route');
  assert.equal(c03.route, null);
  assert.equal(c03.method, null);
  assert.deepEqual(c03.fields.map(f => f.path), ['day', 'pools']);
  assert.ok(c03.acceptanceChecks.includes('pools7'));
  assert.ok(c03.decisionsNeeded.some(d => d.includes('指派路由')));
  for (const c of list.contracts.filter(x => x.kind === 'missing-route')) {
    assert.equal(c.route, null, c.contractId);
    assert.ok(c.fields.length > 0, c.contractId);
  }
});

test('敏感字段标记:lock/config路由与掩码/不透明类型', () => {
  const list = backendContractList();
  assert.ok(list.summary.sensitiveFields > 0);
  for (const c of list.contracts) {
    if (/^\/api\/(lock|config)\b/.test(c.route ?? '')) {
      assert.ok(c.fields.every(f => f.sensitive), c.route);
      assert.ok(c.backendMustProvide.some(d => d.includes('掩码')), c.route);
    }
  }
  assert.ok(CONTRACT_CLAUSES.some(c => c.id === 'sensitive'));
});

test('中等21单列只差证据,不混入缺契约覆盖', () => {
  const list = backendContractList();
  assert.equal(list.summary.awaitingEvidence, 21);
  assert.ok(list.summary.awaitingSourceRoute > 0);
  const covered = list.contracts.flatMap(c => c.ids);
  for (const r of list.awaitingEvidence) {
    assert.equal(r.extractorWired, true, r.id);
    assert.ok(!covered.includes(r.id), r.id);
    assert.equal(r.sourceRouteMissing, !r.route, r.id);
  }
  assert.equal(contractForId('FN076', list).route,
    '/api/research/workspace');
  assert.equal(contractForId('不存在的ID', list), null);
});

test('自检反例:漏覆盖/臆造路由/冒充签收均被检出', () => {
  const list = backendContractList();
  const dropped = structuredClone(list);
  dropped.contracts[0].ids.pop();
  assert.equal(validateContractList(dropped).ok, false);
  const invented = structuredClone(list);
  invented.contracts.find(c => c.kind === 'missing-route').route =
    '/api/invented';
  assert.ok(validateContractList(invented).problems
    .some(p => p.includes('臆造路由')));
  const faked = structuredClone(list);
  faked.formallyAcceptedNew = 74;
  assert.equal(validateContractList(faked).ok, false);
});

test('Markdown清单可交后端:条款/契约/证据段齐全且确定性', () => {
  const md = renderContractMarkdown();
  assert.equal(md, renderContractMarkdown());
  assert.match(md, /# 后端缺口接口契约清单/);
  assert.match(md, /通用条款/);
  assert.match(md, /BC-P1A-C03 missing-route 路由待指派/);
  assert.match(md, /\/api\/diag/);
  assert.match(md, /只差真实回包证据（不计缺契约）/);
  assert.ok(!md.includes('undefined'));
});
