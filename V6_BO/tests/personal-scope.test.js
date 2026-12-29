'use strict';
// Names from the immutable cd3c8792 card inventory and the owner's 18:11
// disposition. Do not count a visible button as evidence of a working signal.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {digest}=require('../src/selection/checkpoint');
const {directory}=require('../src/selection/directory');
const {catalogView}=require('../src/selection/research');
test('personal boundary preserves all original decisions, rule identities, five destinations and shared prices',()=>{
 const read=file=>readFileSync(join(__dirname,'..',file),'utf8');
 const entries=read('../docs/validation/fayo-1151-personal-governance/scope.md').split('\n')
  .filter(l=>l.startsWith('|C')).map(l=>l.split('|').slice(1,3));
 assert.equal(digest(entries),'5845d6583690f7d0463b4f286ae2b02af2bdd6925883dcaad9f405ba5d0955ae');
 assert.deepEqual(['核心','合并','退出'].map(t=>entries.filter(e=>e[1]===t).length),[11,18,11]);
 assert.equal(new Set(directory.map(d=>d.id)).size,22);
 assert.deepEqual(directory.map(d=>d.label),'系统精选 量化发现 竞价引力 盘中动量 一进二 二进三 连板接力 异动轨迹 十四条件 重点跟踪 全部命中 趋势轨道 形态前沿 全市场扫描 稳态上行 小阳线 蓄势池 补涨链 涨停图谱 洗盘观察 封板前哨 短线信号'.split(' '));
 const catalog=catalogView();
 assert.equal(new Set(catalog.map(r=>r.id)).size,36);
 assert(catalog.every(r=>r.researchOnly===true&&r.productionEnabled===false&&r.rules.length));
 const html=read('public/nova/tianshu.html');
 assert.deepEqual([...html.matchAll(/id="view-(\w+)"/g)].map(m=>m[1]),['home','strategies','push','review','account']);
 assert(!/fetch\s*\(|\/api\/|setInterval\(/.test(read('public/nova/selection-prices.js')));
 assert.equal((read('public/nova/selection-pools.js').match(/\/api\/selection\/pools/g)||[]).length,1);
});
