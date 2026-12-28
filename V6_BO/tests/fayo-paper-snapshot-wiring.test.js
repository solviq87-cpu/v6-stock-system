'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const serverRequire = require('node:module').createRequire(path.resolve(__dirname,'../server.js'));
function fn(file, name) {
  const text = fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
  const start = text.indexOf('function '+name+'(');
  assert.ok(start >= 0);
  return text.slice(start,text.indexOf('\n}',start)+2);
}
test('paperSnap 到原持仓表，浮盈金额与比例匹配，成本缺失不报零', () => {
  const pos = { code:'600000',shares:100,buyPrice:10,basis:1005,buyDate:'2026-11-16',name:'模拟' };
  const nodes = {};
  const ctx = vm.createContext({ require:serverRequire, PAPER_CFG:{pool:{name:'模拟',initial:10000}},
    PAPER:{pool:{enabled:false,cash:8995,realized:0,positions:{'600000':pos},trades:[]}},
    S:{stocks:[],lastPx:new Map()}, paperEquity:()=>9996, tradeDaysSince:()=>1, paperAudit:()=>({ok:true}),
    isReplica:()=>false, quoteBasis:()=>null, newsWarnsCode:()=>false, esc:String,
    document:{getElementById:id=>nodes[id]??={}} });
  vm.runInContext(fn('server.js','paperSnap')+'\n'+fn('public/assets/app.js','renderPaper'),ctx);
  for (const [basis,pnl,pct] of [[1005,-4,-0.4],[0,1001,null],[null,null,null]]) {
    pos.basis = basis;
    const snap = ctx.paperSnap('pool',new Map([[pos.code,10.01]]));
    assert.equal(snap.positions[0].pnl,pnl);
    assert.equal(snap.positions[0].pnlPct,pct);
    ctx.renderPaper('Pool',snap,false);
    const html = nodes.ppPoolPos.innerHTML;
    assert.doesNotMatch(html,/null%|undefined%|NaN|Infinity/);
    if (pct === null) assert.match(html,/—/);
    else assert.match(html,/-0\.4%/);
  }
});
