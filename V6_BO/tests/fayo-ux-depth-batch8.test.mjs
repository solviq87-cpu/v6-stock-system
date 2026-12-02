import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {productRows,visibleProductRows} from '../public/nova/product-workspaces.mjs';
const read=name=>readFileSync(new URL('../public/nova/'+name,import.meta.url),'utf8');
const app=read('app.js'),css=read('product-shell.css'),market=read('market.js');
const inventory=JSON.parse(readFileSync(new URL('../../docs/validation/fayo-ux-depth-20261202/ROUTE_INVENTORY.json',import.meta.url),'utf8'));
test('all 17 original workspace entries and 22 stock pools retain exact definitions',()=>{
 assert.deepEqual(productRows,inventory.canonicalWorkspaces);
 const declaration=market.match(/export const POOLS=(\[[\s\S]*?\n\]);/);
 assert.ok(declaration);
 const pools=declaration[1].split('\n').map(line=>line.match(/^\s*\['([^']+)'/)).filter(Boolean).map(match=>match[1]);
 assert.deepEqual(pools,inventory.pools.map(row=>row[0]));
 assert.equal(pools.length,22);
 assert.ok(visibleProductRows('edit').length>visibleProductRows('view').length);
 assert.ok(visibleProductRows('view').every(row=>!row[5]));
});
test('117 original capability mappings have distinct identities and existing native source files',()=>{
 const rows=inventory.originalCapabilities;
 assert.equal(rows.length,117);assert.equal(new Set(rows.map(row=>row.id)).size,117);
 for(const row of rows){assert.ok(row.endpoint&&row.nativeRoute&&row.nativeFile,row.id);assert.ok(existsSync(new URL('../../'+row.nativeFile,import.meta.url)),row.nativeFile);}
});
test('mobile viewport enhancement stays presentation-only and offline shell contains module',()=>{
 assert.match(app,/attachMobileViewport\(\);\s*void restoreSession/);
 assert.match(css,/--fy-safe-top:env\(safe-area-inset-top,0px\)/);
 assert.match(css,/html\[data-fy-keyboard=open\] \.fayo-app\.fy-product-shell \.fy-dock\{display:none\}/);
 assert.match(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),/\/nova\/mobile-viewport\.mjs/);
 assert.doesNotMatch(read('mobile-viewport.mjs'),/\bfetch\s*\(|localStorage|sessionStorage|\/api\//);
});
test('lazy capital-policy transition clears prior view and aborts before stale module executes',()=>{
 const branch=app.slice(app.indexOf("['etf','events'].includes(sub)"),app.indexOf("['stock','chart'].includes(sub)"));
 assert.ok(branch.indexOf("main.replaceChildren")<branch.indexOf("await import"));
 assert.ok(branch.indexOf("if(controller.signal.aborted)return")<branch.indexOf("await renderCapitalPolicy"));
 assert.match(branch,/requestedRoute/);
});
