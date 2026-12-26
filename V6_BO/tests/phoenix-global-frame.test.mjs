import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../public/nova/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/nova/product-shell.css',import.meta.url),'utf8');

test('top bar is one 44px line plus safe area on desktop and mobile',()=>{
 assert.match(css,/:root\{--fy-topbar-h:44px\}/);
 assert.match(css,/\.fy-header\{\s*height:calc\(var\(--fy-topbar-h\) \+ var\(--fy-safe-top,0px\)\)/);
 assert.match(css,/@media\(max-width:820px\)[\s\S]*?\.fy-header\{\s*height:calc\(var\(--fy-topbar-h\)/);
 // Anchor offset and pool sticky top share the same top-bar height.
 assert.match(css,/scroll-padding-top:calc\(var\(--fy-topbar-h\) \+ var\(--fy-safe-top,0px\) \+ 8px\)/);
 assert.match(css,/\.fy-stack:has\(>\.fy-pool-nav\)>\.fy-pool-nav\{\s*top:calc\(var\(--fy-topbar-h\)/);
});

test('only market state, update time and countdown stay resident; source/diagnostics expand',()=>{
 assert.match(app,/class:'fy-topbar-status'/);
 assert.match(app,/statusMarket,statusUpdated,statusCountdown/);
 assert.match(app,/diagnosticsPanel\.hidden=!diagnosticsPanel\.hidden/);
 assert.match(app,/const meta=h\('div',\{class:'fy-connection-bar'\},connection\);/);
 assert.match(app,/if\(role==='edit'\)meta\.append\(h\('a',\{class:'fy-deployment-guide [^']+',\s*href:'[^']+DEPLOYMENT\.md',target:'_blank',rel:'noopener noreferrer'/);
 assert.match(app,/diagnosticsPanel\.append\(meta,snapshot,diagnosticsBody\)/);
 // Connection/snapshot bars no longer sit in the frame flow under the header.
 assert.doesNotMatch(app,/sidebar,header,businessNav,meta,snapshot/);
 assert.match(app,/sidebar,header,diagnosticsPanel,businessNav,workspaceTitle,workspaceNav,main,dock/);
 // Below bars are single strips, not wrapped rows.
 assert.match(css,/\.fy-business-nav\{\s*display:flex;flex-wrap:nowrap;overflow-x:auto/);
 assert.match(css,/\.fy-workspace-heading\{\s*padding:6px [^;]+;gap:8px;flex-wrap:nowrap/);
});

test('refresh countdown reads only explicit state timestamps, otherwise 未判定',()=>{
 assert.match(app,/state\?\.nextRefreshAt,state\?\.refreshCountdown\?\.nextDueAt,state\?\.marketClock\?\.nextRefreshAt/);
 assert.match(app,/statusCountdown\.textContent='刷新 未判定'/);
 // Never derived from the page read or the snapshot poll cadence.
 assert.doesNotMatch(app,/lastRead\+SNAPSHOT_POLL|Date\.now\(\)\+SNAPSHOT_POLL/);
});

test('card fold memory persists booleans under route-scoped stable keys',()=>{
 assert.match(app,/FOLD_STORE_KEY='fayo-card-fold-v1'/);
 assert.match(app,/typeof value==='boolean'/);
 assert.match(app,/return route\+'\|id:'\+node\.id\+'#'\+\s*same\.indexOf\(node\)/);
 assert.match(app,/return route\+'\|s:'\+hash\+'#'\+\s*same\.indexOf\(node\)/);
 assert.match(app,/localStorage\.setItem\(FOLD_STORE_KEY,JSON\.stringify\(store\)\)/);
 // Reading-mode disclosures and password containers are excluded.
 assert.match(app,/node\.matches\('\[data-fy-professional\]'\)\|\|node\.querySelector\('input\[type="password"\]'\)/);
 // Toggle capture is scoped to the main card scope.
 assert.match(app,/document\.addEventListener\('toggle',onToggle,true\)/);
 assert.match(app,/!scope\.contains\(node\)/);
});

test('global search accepts one character and shows backend price/pct only when issued',()=>{
 assert.match(app,/if\(query\.length<1\)return;/);
 assert.doesNotMatch(app,/if\(query\.length<2\)return;/);
 assert.match(app,/timer=setTimeout\(async\(\)=>\{try\{status\.textContent='搜索中…'/);
 assert.match(app,/typeof row\.price==='number'&&Number\.isFinite\(row\.price\)/);
 assert.match(app,/typeof row\.pct==='number'&&Number\.isFinite\(row\.pct\)/);
 assert.match(app,/price===null&&pct===null\?null/);
});

test('sidebar engineering residue uses business data-status wording',()=>{
 assert.doesNotMatch(app,/终端版本/);
 assert.doesNotMatch(app,/卡片与证据目录/);
 assert.doesNotMatch(app,/数字孪生与系统健康中心/);
 assert.match(app,/class:'fy-sidebar-status'/);
 assert.match(app,/'数据状态与证据'/);
 assert.match(app,/'系统运行状态中心'/);
 assert.doesNotMatch(css,/fy-product-version/);
});

test('scroll geometry: dock height variable drives content and anchor reserve',()=>{
 // Dock decomposition must sum to the declared variable: 1 border + 3 top
 // pad + 48 button + 4 bottom pad = 56, safe-area added on top of that.
 const dockH=Math.max(...[...css.matchAll(/:root\{--fy-dock-h:(\d+)px\}/g)].map(m=>Number(m[1])));
 assert.equal(dockH,56);
 assert.equal(1+3+48+4,dockH);
 assert.match(css,/\.fy-dock\{\s*box-sizing:border-box;height:calc\(var\(--fy-dock-h\) \+ var\(--fy-safe-bottom,0px\)\)/);
 assert.match(css,/\.fy-dock button\{box-sizing:border-box;min-height:48px;height:48px/);
 // Content bottom reserve = dock + safe-area + 24 clearance, so the last
 // card/button scrolls fully above the dock at maximum scroll.
 const clearance=Number(css.match(/padding-bottom:calc\(var\(--fy-dock-h\) \+ var\(--fy-safe-bottom,0px\) \+ (\d+)px\)/)?.[1]);
 assert.ok(clearance>=16,'clearance '+clearance);
 // Anchor/focus scroll padding uses the same dock variable.
 assert.match(css,/scroll-padding-bottom:calc\(var\(--fy-dock-h\) \+ var\(--fy-safe-bottom,0px\) \+ 16px\)/);
 // Desktop has no dock: variable is zero, reserve collapses to safe+16.
 assert.match(css,/:root\{--fy-dock-h:0px\}/);
});

test('search overlay and keyboard state never sit under the dock',()=>{
 assert.match(css,/\.fy-command-layer\{\s*z-index:110;/);
 assert.match(css,/calc\(var\(--fy-dock-h\) \+ var\(--fy-safe-bottom,0px\) \+ 16px\) max\(12px/);
 assert.match(css,/html\[data-fy-keyboard=open\] \.fayo-app\.fy-product-shell \.fy-dock\{display:none\}/);
 assert.match(css,/html\[data-fy-keyboard=open\] \.fy-command-layer\{[^}]*height:var\(--fy-visible-height,100dvh\)/);
 assert.match(css,/html\[data-fy-keyboard=open\]\{scroll-padding-bottom:calc\(24px \+ var\(--fy-keyboard-inset,0px\)\)\}/);
 // Landscape coarse pointers keep the dock reserve with a shorter overlay.
 assert.match(css,/@media\(max-width:1024px\) and \(orientation:landscape\) and \(pointer:coarse\)/);
});
