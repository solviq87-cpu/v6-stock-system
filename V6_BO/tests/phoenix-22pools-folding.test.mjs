import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {POOLS} from '../public/nova/market.js';
import {opportunityPoolGroups} from '../public/nova/system-picks.mjs';

const EXPECTED=[
 ['精选与扫描',['系统精选','量化候选','全部命中','全市场扫描','十四条件']],
 ['盘中与短线',['盘中强势','竞价共振','封板前哨','短线速览','异动轨迹','重点跟踪']],
 ['趋势形态',['趋势轨道','洗盘趋势','稳态上行','小阳线','形态前沿','蓄势池']],
 ['连板接力',['一进二','二进三','连板接力','补涨链','涨停图谱']]];

test('22 pools retained once with user names in four groups',()=>{
 const groups=opportunityPoolGroups(POOLS,'edit');
 assert.deepEqual(groups.map(([label,rows])=>[label,rows.map(r=>r[1])]),EXPECTED);
 assert.equal(POOLS.length,22);
 assert.equal(new Set(POOLS.map(r=>r[0])).size,22);
});

test('folding navigation, results not folded; high-frequency entries resident',()=>{
 const market=readFileSync(new URL('../public/nova/market.js',import.meta.url),'utf8');
 assert.match(market,/fy-pool-chips/);
 assert.match(market,/\['ranked','精选'\],\['intraday','盘中命中'\],\['trend','趋势'\],\['relay-next','连板接力'\]/);
 assert.match(market,/fy-pool-group/);
 assert.match(market,/反证与失效/);
 assert.match(market,/正式信号.*观察候选.*研究形态|观察候选/);
 const tianshu=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
 for(const name of EXPECTED.flatMap(([,names])=>names))assert.ok(tianshu.includes(name),name);
 assert.match(tianshu,/pool-group/);
 const app=readFileSync(new URL('../public/nova/app.js',import.meta.url),'utf8');
 assert.match(app,/\['选股','opportunities','ranked','spark'\]/);
});
