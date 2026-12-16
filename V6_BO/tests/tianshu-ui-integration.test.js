'use strict';
// 天枢智策 UI 集成（独立预览页）：完整界面写入 nova/tianshu.html，
// 正式入口默认live，显式mock仍标演示；live只走已核对真实路由，
// 未联调失败显未接通，禁止演示冒充真实。
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'public/nova/tianshu.html'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const srcTree = fs.readdirSync(path.join(root,'src/server')).filter(f=>f.endsWith('.js')).map(f=>fs.readFileSync(path.join(root,'src/server',f),'utf8')).join('\n');

test('tianshu page keeps adapter layer and mock/live honesty', () => {
  assert.match(page, /window\.TIANSHU_CONFIG/);
  assert.match(page, /window\.TianShuAPI/);
  assert.match(page, /q\.get\("mock"\)===\s*"1"\|\|q\.get\("mode"\)===\s*"mock"\?"mock":"live"/);
  assert.match(page, /NOT_WIRED|未接通/);
  assert.match(page, /演示/);
  // UI 层不直接 fetch 真实接口（只经适配层 liveGet）
  assert.ok(!/fetch\(\s*["']\/api\//.test(page), 'no direct /api fetch outside adapter');
});

test('every filled endpoint exists as a real server route', () => {
  const start=page.indexOf('window.TIANSHU_CONFIG = window.TIANSHU_CONFIG || {');
  assert.ok(start>=0,'runtime configuration exists');
  const block = page.slice(start).match(/endpoints: \{([\s\S]*?)\n  \}/)[1];
  const paths = [...block.matchAll(/"(\/api\/[^"]+)"/g)].map(m => m[1]);
  assert.ok(paths.length >= 12, 'endpoints filled: ' + paths.length);
  for (const p of paths) assert.ok(server.includes(p) || srcTree.includes(p.split('/').pop()) && server.includes(p.split('/').slice(0,-1).join('/')), 'route exists: ' + p);
});

test('formal desktop/mobile entry serves TianShu while original authentication shell remains available', () => {
  // 用户进入正式首发阶段：所有正式入口切同一新页，原登录壳仍保留。
  assert.match(server, /fayoEntries\.has\(p\)\) p = '\/nova\/tianshu\.html'/);
});

test('write operations wired to real routes with OTP honesty', () => {
  for (const r of ['/api/lock/change','/api/lock/devices','/api/lock/revoke','/api/auth/code',
    '/api/lock/pending-approve','/api/lock/forgot','/api/lock/verify-code','/api/lock/bind-phone'])
    assert.ok(page.includes(r), 'wired: ' + r);
  assert.match(page, /OTP_REQUIRED/);
  assert.match(page, /expectedRevision/);
  // live 日志不本地伪造、未知不盲重发
  assert.match(page, /未知\/失败不盲目重发/);
});

test('push wiring: investmentAssistant prefs, holdings mute, fast-stock watch', () => {
  assert.match(page, /investmentAssistant:ia/);
  for (const k of ['enabled','minimumPriority','quietHours','maxOrdinaryPerDay','cooldownMinutes'])
    assert.ok(page.includes(k), 'assistant field: ' + k);
  assert.match(page, /action:"mute"/);
  assert.ok(page.includes('/api/fast-stock-moves/watch'));
  assert.ok(page.includes('/api/opportunity-radar/receiver'));
  assert.ok(!/后端无对应字段，已登记缺口/.test(page), 'stale gap claim removed');
});

test('final integration: locked never success, no external fonts, holdings boolean contract', () => {
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(page), 'no external font resources');
  assert.match(page, /json\.locked === true \|\| json\.needPassword === true/);
  assert.match(page, /code: "LOCKED"/);
  assert.match(page, /action:"mute",code:st\.code,muted:!!on/);
  assert.ok(!/action:"mute"[^}]*mute:/.test(page), 'mute action uses muted not mute');
});
