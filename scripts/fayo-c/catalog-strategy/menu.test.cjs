'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const {inputs,catalog,reconcile,review,core} = require('./review.cjs');
const data = inputs();
const raw = core('total-taskbook-closure-runtime.cjs').distillationLoop(process.cwd(),{});
const {loadStrategyCatalog,FILES} = core('wb129-strategy-pools.cjs');
const source = loadStrategyCatalog(process.cwd());
const all = field=>raw.families.flatMap(f=>f.research[field]);
const indexed = rows=>Object.fromEntries(rows.map(row=>[row.key,row]));
const columns = ()=>catalog(data.summary,data.qs44).columns;
test('原 16 个菜单逐项给出依据、限制及权限，既有 32 条归档保留',()=>{
  assert.equal(raw.existingModulesVerified,32);
  assert.equal(raw.familyCount,16);
  assert.equal(raw.formallyAcceptedNew,0);
  assert.deepEqual(raw.families.map(x=>x.id),[...'ABCDEFGHIJKLMNOP'].map(x=>'S-'+x));
  for (const {research:r,formallyPromoted} of raw.families) {
    assert.equal(formallyPromoted,false);
    assert.equal(r?.status,'related-sources-only');
    assert.ok(r.title && r.limits && r.qs44.length && r.dtl.length);
    for (const flag of ['familyValidated','autoPromotion','canTrade','canTrain']) assert.equal(r[flag],false);
  }
  assert.ok(raw.families.slice(-2).every(f=>!f.research.references.length));
});
test('六形态与 Radar 原版本、十四条件及 22 池名称逐条一致',()=>{
  const radar = all('radarPatterns');
  assert.deepEqual(radar.map(x=>x.name).sort(),[...source.sixForms.names].sort());
  assert.deepEqual(radar.map(({name,...r})=>r).sort((a,b)=>a.id.localeCompare(b.id)),
    [...core('radar-pattern-execution').PATTERNS].sort((a,b)=>a.id.localeCompare(b.id)));
  const conditions = all('fourteen');
  // Condition 3 literally covers both MA alignment and glue. Verify each
  // reference, then count the source identity only once across C and D.
  for (const x of conditions) assert.deepEqual(x,source.fourteen.conditions[x.i-1]);
  assert.equal(conditions.filter(x=>x.i===3).length,2);
  assert.equal(new Set(conditions.map(x=>x.i)).size,14);
  assert.equal(all('pools').length,22);
  assert.deepEqual(indexed(all('pools')),indexed(source.pools22.rows.map(({key,name})=>({key,name}))));
});
test('保持 36 条原条件和失效语义、54 个注册来源与 13 个旁路的边界',()=>{
  const c = columns();
  assert.deepEqual(c.map(x=>x.key),data.summary.matrix.map(x=>x.key));
  assert.equal(c.filter(x=>x.scope!=='related-research').length,54);
  assert.equal(c.filter(x=>x.scope==='related-research').length,13);
  for (const rule of source.rules36.strategies) {
    const ref = c.find(x=>x.key==='research36:'+rule.id);
    assert.deepEqual(ref.predicates,rule.rules);
    assert.equal(ref.originalFamily,rule.family);
    assert.equal(ref.invalidation,rule.invalidation);
  }
  assert.ok(c.filter(x=>x.key.startsWith('gpt:')).every(x=>x.sourceId===null));
});
test('缺原始目录或原判据漂移时不接受不完整映射',()=>{
  const {strategyFamilyMenu} = core('strategy-family-menu.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'strategy-catalog-'));
  try {
    const blocked = ()=>assert.ok(Object.values(strategyFamilyMenu(dir)).every(x=>x.status==='unknown' && !x.references && !x.canTrade));
    blocked();
    for (const key of ['strategyPack','research36','myrules','poolDirectory','poolDefs','pools22Names','poolGroups','fourDomain'])
      fs.cpSync(FILES[key],path.join(dir,FILES[key]));
    assert.equal(strategyFamilyMenu(dir)['S-E'].status,'related-sources-only');
    const file = path.join(dir,FILES.research36);
    const changed = JSON.parse(fs.readFileSync(file));
    changed.strategies[0].rules[0].value++;
    fs.writeFileSync(file,JSON.stringify(changed));
    blocked();
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
test('列顺序或日期变化、重复成员、补填未知及错位时钟均被拒',()=>{
  const bad = structuredClone(data.summary);
  [bad.matrix[1],bad.matrix[2]] = [bad.matrix[2],bad.matrix[1]];
  assert.throws(()=>catalog(bad,data.qs44),assert.AssertionError);
  const c = columns();
  const reject = alter=>{
    const d = structuredClone(data.days);
    alter(d);
    assert.throws(()=>reconcile(data.summary,d,data.market,c),assert.AssertionError);
  };
  reject(d=>d.reverse());
  reject(d=>d[0].rows[1].symbol=d[0].rows[0].symbol);
  reject(d=>d[0].rows.find(r=>r.excluded).status='-'.repeat(c.length));
  reject(d=>d[0].rows.find(r=>r.entry).entry=d[0].date);
  reject(d=>d[0].rows.find(r=>r.entry).sellCost=0);
  reject(d=>d[0].rows.find(r=>r.entry).netBp.reverse());
});
test('同股日同源去重不把菜单当独立票，未评估路径保持未知',()=>{
  const result = review(data);
  assert.deepEqual(result.originalResearch36Overlap,{cells:534,ruleHits:899,familyCellPairs:621,
    repeatedWithinFamily:222,multipleOriginalFamilies:75});
  const paths = result.families.flatMap(x=>x.references);
  const unknown = paths.filter(x=>x.status==='unknown-or-incomplete');
  assert.equal(unknown.length,42);
  assert.ok(unknown.every(x=>x.unknown===2616 && !('loss' in x) && !('pass' in x)));
  const priced = paths.filter(x=>x.status==='formula-only');
  assert.equal(priced.length,25);
  assert.ok(priced.every(x=>x.counterexample.netBp[0]<0 && x.priced+x.unknown+x.rejected<=2616));
  assert.equal(result.ranking,null);
  assert.equal(result.pitVerified,false);
});
test('T+1 到 T+5 原逐笔成本核对，可估与不可估分别保留，四档增量固定分母',()=>{
  const result = review(data);
  assert.equal(result.priced,1216);
  assert.deepEqual(result.slips,[0,5,25,50]);
  const rules = result.families.flatMap(x=>x.references).filter(x=>x.scope==='research36' && x.status==='formula-only');
  assert.equal(rules.length,10);
  assert.equal(rules.reduce((s,x)=>s+x.priced,0),739);
  assert.equal(rules.reduce((s,x)=>s+x.loss[0],0),409);
  assert.deepEqual(result.slips.map((_,i)=>rules.reduce((s,x)=>s+x.flips[i],0)),[0,6,52,91]);
  const platform = rules.find(r=>r.sourceId==='platform');
  assert.equal(platform.pass,30);
  assert.equal(platform.priced,25);
  assert.deepEqual(platform.unpriced,{'action-in-label':1,'below-one-lot':3,immature:1});
  assert.deepEqual(platform.loss,[13,13,15,17]);
});
