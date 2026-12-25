import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../public/nova/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/nova/product-shell.css',import.meta.url),'utf8');
// Only the appended dedup block may satisfy these: earlier per-page rules
// (e.g. the ellipsising .fy-search-name) must not count as the fix.
const block=css.slice(css.indexOf('Phoenix layout dedup'));
assert.ok(block.length>1000,'layout dedup block present');

test('compact list / metric strip / folded detail classes are global',()=>{
 for(const cls of ['.fy-compact-list','.fy-compact-row','.fy-compact-main',
  '.fy-compact-name','.fy-compact-meta','.fy-compact-value','.fy-compact-sub',
  '.fy-metric-strip','.fy-metric-cell','details.fy-fold-detail','.fy-fold-body'])
  assert.ok(block.includes(cls),cls);
 // Rows/cells wrap key facts instead of ellipsising them.
 assert.match(block,/\.fy-compact-name\{[^}]*white-space:normal[^}]*overflow-wrap:anywhere/);
 assert.match(block,/\.fy-metric-strip\{[^}]*grid-template-columns:repeat\(auto-fit,minmax\(min\(104px,100%\),1fr\)\)/);
 assert.match(block,/details\.fy-fold-detail>summary\{[^}]*min-height:44px/);
 assert.match(block,/@media\(max-width:620px\)\{[\s\S]*?\.fy-compact-row\{padding:7px 9px/);
});

test('search input keeps placeholder room; result name/code/quote wrap',()=>{
 assert.match(app,/class:'fy-search-input',placeholder:'搜索股票、观察池或工作空间'/);
 assert.match(block,/input\.fy-search-input[^{]*\{[^}]*min-width:min\(13em,100%\)/);
 assert.match(block,/input::placeholder\{text-overflow:clip/);
 assert.match(block,/input\[type=search\]\)\{[^}]*min-width:min\(220px,100%\)/);
 // Name and code are separate spans: code can never be ellipsised away.
 assert.match(app,/class:'fy-search-main'\},h\('span',\{class:'fy-search-name'\},row\.name\),h\('span',\{class:'fy-search-code'\},row\.code\)/);
 assert.doesNotMatch(app,/row\.name\+' \/ '\+row\.code/);
 assert.match(block,/\.fy-search-name\{[^}]*white-space:normal[^}]*text-overflow:clip/);
 assert.match(block,/\.fy-search-code\{[^}]*white-space:nowrap/);
 assert.match(block,/\.fy-search-row\{flex-wrap:wrap/);
 // Narrow phones: name takes its own line, quote stays right-aligned.
 assert.match(block,/@media\(max-width:430px\)\{[\s\S]*?\.fy-search-main\{flex-basis:100%\}/);
});

test('fixed top/bottom bar geometry variables are reused, not redefined',()=>{
 assert.match(css,/:root\{--fy-topbar-h:44px\}/);
 assert.match(css,/:root\{--fy-dock-h:56px\}/);
 assert.doesNotMatch(block,/--fy-(?:topbar|dock)-h:/);
 assert.match(block,/scroll-margin-top:calc\(var\(--fy-topbar-h,44px\) \+ var\(--fy-safe-top,0px\) \+ 8px\)/);
 assert.match(block,/scroll-margin-bottom:calc\(var\(--fy-dock-h,0px\) \+ var\(--fy-safe-bottom,0px\) \+ 16px\)/);
});

test('wide screens: list+detail side by side, lone card capped',()=>{
 assert.match(block,/@media\(min-width:1280px\)\{[\s\S]*?\.fy-list-detail\{\s*grid-template-columns:minmax\(320px,5fr\) minmax\(0,7fr\)/);
 assert.match(block,/\.fy-list-detail--detail-wide\{grid-template-columns:minmax\(300px,4fr\) minmax\(0,8fr\)\}/);
 assert.match(block,/\.fy-list-detail--list-wide\{grid-template-columns:minmax\(360px,7fr\) minmax\(0,5fr\)\}/);
 assert.match(block,/\.fy-list-detail>\.fy-list-pane\{[^}]*max-width:600px[^}]*position:sticky/);
 assert.match(block,/\.fy-list-detail>\.fy-detail-pane\{max-width:960px/);
 assert.match(block,/\.fy-single-card\{width:100%;max-width:880px;margin-inline:auto/);
 assert.match(block,/\.fy-wide-grid>\*\{[^}]*max-width:680px/);
 // Below 1280 it collapses to one column (base rule), panes capped mid-width.
 assert.match(block,/\.fy-list-detail\{display:grid;grid-template-columns:minmax\(0,1fr\)/);
});

test('index strip classes serve market and tianshu markup alike',()=>{
 for(const cls of ['.index-strip','.fy-index-strip','.index-cell','.fy-index-cell',
  '.fy-index-name','.fy-index-value','.fy-index-pct','.fy-index-meta'])
  assert.ok(block.includes(cls),cls);
 // tianshu cell children (.nm/.vl/.pc.up/.pc.down) are styled too.
 assert.match(block,/\.index-cell \.nm,\.fy-index-cell \.nm,\.fy-index-name/);
 assert.match(block,/\.index-cell \.pc\.up/);
 assert.match(block,/\.index-cell \.pc\.down/);
 assert.match(block,/@media\(max-width:620px\)\{[\s\S]*?\.index-strip,\.fy-index-strip\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
