import test from 'node:test';
import assert from 'node:assert/strict';
import {activeProduct,visibleProductRows,productRows} from '../public/nova/product-workspaces.mjs';
import {readFileSync} from 'node:fs';
const source=name=>readFileSync(new URL('../public/nova/'+name,import.meta.url),'utf8');
test('17 original workspace routes survive; restricted workspaces are not promoted',()=>{
 assert.equal(productRows.length,17);
 for(const row of productRows){assert.equal(activeProduct(row[2],row[3])?.[0],row[0]);}
 assert.deepEqual(visibleProductRows('read'),[]);assert.deepEqual(visibleProductRows('edit'),productRows);
});
test('strategy alias maps to the original strategy workspace and missing subroute is safe',()=>{
 assert.equal(activeProduct('lab','strategies')[0],'strategy');
 assert.equal(activeProduct('lab',null)[0],'research');
});
test('decision display does not label missing reasons as verified or call a score a probability',()=>{
 const text=source('decision-view.mjs');
 assert.match(text,/尚未返回具体入选依据/);
 assert.doesNotMatch(text,/card\.selectionWhy\|\|'已核对原策略条件'/);
 assert.match(text,/精选评分（非上涨概率）/);
});
test('learning maturity and model adoption do not certify effectiveness; both evidence sides stay visible',()=>{
 const text=source('research.js');
 for(const phrase of ['已成熟记录','独立成熟样本数','不代表实测有效','未返回具体反对依据','完整学习记录、验证依据与限制','查看全部支持、反对及逐项依据'])assert.ok(text.includes(phrase),phrase);
});
