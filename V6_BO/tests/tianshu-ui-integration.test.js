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
    '/api/lock/forgot','/api/lock/verify-code','/api/lock/bind-phone'])
    assert.ok(page.includes(r), 'wired: ' + r);
  assert.match(page, /OTP_REQUIRED/);
  assert.match(page, /expectedRevision/);
  // live 日志不本地伪造、未知不盲重发
  assert.match(page, /明确失败和结果未知分别记录，不转发、不重复发送/);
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

test('live-data special: retain 40 cards / 112 route inventory, remove obsolete approvals and self-test from UI', () => {
  const cards = fs.readFileSync(path.join(root, '..',
    'docs/validation/fayo-muse-handoff-20261215/integration/cards.csv'), 'utf8');
  const wanted = [...new Set([...cards.matchAll(/\/api\/[A-Za-z0-9_./-]+/g)].map(m => m[0]))].sort();
  assert.equal(wanted.length, 112, 'cards.csv route denominator');
  const start = page.lastIndexOf('window.TIANSHU_CONFIG = window.TIANSHU_CONFIG || {');
  const block = page.slice(start).match(/endpoints: \{([\s\S]*?)\n  \}/)[1];
  const present = [...new Set([...block.matchAll(/"(\/api\/[^"]+)"/g)].map(m => m[1]))].sort();
  const retired = ['/api/lock/pending-approve','/api/lock/pending-list','/api/test-push'];
  for (const route of retired) {
    assert.ok(wanted.includes(route));
    assert.ok(!page.includes(route), 'retired UI route: ' + route);
  }
  assert.deepEqual(present, wanted.filter(route=>!retired.includes(route)), 'all other card routes retained');
  const adapter = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];
  const body = adapter.slice(adapter.indexOf('演示数据（mock 专用'));
  // C26 delegates three explicit editor actions to the original workbench.
  // Check the full navigation and request chain, not a registry or unused key.
  const nova=name=>fs.readFileSync(path.join(root,'public/nova',name),'utf8');
  const research=nova('research.js'),extensions=nova('research-extensions.js');
  const c26=page.slice(page.indexOf('if(isLive()&&cardId==="C26"&&editorMenu())'),page.indexOf('if(env.status==="error")toast(env.error.message);',page.indexOf('captureScope=new AbortController')));
  assert.ok(c26.includes('a.href="/nova/index.html#/lab/"+link[1]'));
  assert.match(research,/const renders=\{desk,.*sources,/);
  const delegates={decisionPipeline:'desk',eastmoneyBreadth:'desk',sectorCapture:'sources'};
  for (const m of block.matchAll(/(\w+):\s*"(\/api\/[^"]+)"/g)){
    const [,key,route]=m;
    if(!Object.hasOwn(delegates,key)){
      assert.ok(body.includes('CFG.endpoints.' + key), 'endpoint consumed: ' + key);
      continue;
    }
    assert.ok(c26.includes(',"'+delegates[key]+'"]'));
    if(key==='sectorCapture'){
      assert.match(nova('app.js'),/route.view==='lab'.*extra.appendResearchExtensions/);
      assert.match(extensions,/route.sub==='sources'.*sectorRelations\(ctx\)/);
      assert.ok(extensions.slice(extensions.indexOf('function sectorRelations(')).includes("ctx.api('"+route+"'"));
    }else{
      const desk=research.slice(research.indexOf('function desk(ctx)'),research.indexOf('function learning(ctx)'));
      const action=key==='decisionPipeline'?'运行决策链':'读取市场宽度';
      assert.ok(desk.includes("w.action('"+action+"',marketRead('"+route+"',"),key);
      assert.match(desk,/function marketRead\(path,status,source\)\s*\{\s*return async\(\{signal,current\}\)=>\{[^]*?if\(!current\(\)\)throw[^]*?return await request\(ctx,path,payload,signal\)/);
    }
  }
});

test('live-data special: deterministic mapping errors stay fixed, no demo residue in live paths', () => {
  const mapMarket = page.slice(page.indexOf('function mapMarket'), page.indexOf('market: function'));
  assert.ok(!/MOCK\.forms/.test(mapMarket), 'live mapMarket forms never from mock');
  assert.ok(!/sim:\s*null/.test(page), 'paper not hard-coded null');
  assert.match(page,/import\("\/nova\/push-log-readout.mjs"\)[\s\S]*reader.projectReceiptList\(d\)/);
  const log=fs.readFileSync(path.join(root,'public/nova/push-log-readout.mjs'),'utf8');
  assert.match(log,/function projectReceiptList\(data\)[\s\S]*validHistoryResponse\(data\)[\s\S]*return data.log.map/, 'push log reads only validated backend log[]');
  assert.match(page, /windows/, 'review reads windows[]');
  assert.match(page, /var sum=d\.summary\|\|\{\}/, 'risk reads holdings summary');
  assert.match(page, /cfg\.maxPosPct|maxPosPct/, 'risk reads cfg cap');
  assert.match(page, /candidates/, 'shortline candidates accepted');
  assert.match(page, /nextCursor/, 'matches pagination followed');
  assert.match(page, /data-card-load/, 'research/advanced cards load real data');
  assert.match(page, /holdingsAction/, 'holdings write closure');
  assert.match(page, /paperAction/, 'paper write closure');
  assert.match(page, /auctionDetail/, 'auction detail closure');
  assert.match(page, /riskAlertUpdate/, 'risk alerts update closure');
  assert.match(page, /otpDelivery/, 'otp delivery closure');
  assert.match(page, /liveCleanse/, 'formal-mode demo cleanse present');
});

test('live-data special: backend shape corrections (no navigation-triggered compute)', () => {
  assert.match(page, /alerts\.groups/, 'risk alerts read groups[]');
  assert.match(page, /mode=evidence-gaps/, 'evidence workbench sends required mode');
  assert.match(page, /view=market-frame/, 'radar reads market-frame view');
  assert.ok(page.includes('sectorContext+"?date="'), 'sector context sends required date');
  assert.match(page, /action:"risk-evidence-status"/, 'order-account POST action');
  assert.match(page, /brief\.brief/, 'analyze brief path');
  assert.match(page,/import\("\/nova\/daily-pick-review.mjs"\)[\s\S]*selectedCardRows\(res,date\)/);
  const review=fs.readFileSync(path.join(root,'public/nova/daily-pick-review.mjs'),'utf8');
  assert.match(review,/const selected=rows.filter\(row=>row\?\.role==='selected'\)/,'review controls excluded from denominator');
  assert.ok(!/liveGet\(CFG\.endpoints\.backtest,/.test(page),
    'backtest read never triggers GET /api/backtest');
  assert.ok(!/liveGet\(CFG\.endpoints\.publicFactors/.test(page),
    'public factors not auto-GET');
  assert.ok(!/liveGet\(CFG\.endpoints\.cacheLedger/.test(page),
    'cache ledger not auto-GET');
  assert.ok(!/liveGet\(CFG\.endpoints\.adaptiveMarket/.test(page),
    'adaptive market not auto-GET');
});

test('live-data special: mobile topbar clears the status-bar safe area', () => {
  assert.match(page, /\.topbar\{[^}]*padding-top:env\(safe-area-inset-top/,
    'sticky topbar pads for safe-area-inset-top');
  assert.ok(!/\.topbar\{[^}]*transparent/.test(page),
    'topbar background is opaque so scrolled content cannot show through');
});

test('batch1: real quote time, no placeholder overwrite, volRatio wired', () => {
  assert.ok(!/\$\("#pulseTime"\)\.textContent=clock\(new Date\(\)\)/.test(page),
    'pulseTime never page clock');
  assert.match(page, /tradeDate.*quoteSource|quoteSource.*tradeDate/s, 'index identity kept');
  assert.match(page, /"reasons"/, 'evidenceText reads reasons[]');
  assert.match(page, /lv\.stop/, 'levels stop/t1 read');
  assert.ok(!/填好 apiBase/.test(page), 'no developer apiBase prompt in formal page');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(server, /volRatio: qratio/, 'quant picks publish volRatio field');
});

test('batch2: original 22 pools and six forms restored', () => {
  for (const k of ['ranked','relay-first','relay-second','relay-next','movement','conditions',
    'focused','trend','ztpre','scan','steady','smallyang','pre','buzhang','limits'])
    assert.ok(page.includes(k), 'state pool: ' + k);
  for (const f of ['N字反转','倍量过左峰','均线粘合','箱体突破','老鸭头','强势趋势'])
    assert.ok(page.includes(f), 'form: ' + f);
  assert.match(page, /POOL_ORDER/, '22 pool order present');
});

test('batch4: 22-pool labels, no seven-pool residue', () => {
  assert.ok(!/机会池七池|机会池<em>七池/.test(page), 'seven-pool label gone');
  assert.match(page, /复盘中心 · 13 项/, 'review center present');
});

test('batch2 interfaces: required params from backend context, partial errors downgrade', () => {
  // C28 nested query, C38 day, C17 backend sector day (no browser date)
  assert.match(page, /query:\{tradeDate:ctx\.data\.day,symbol:ctx\.data\.symbol\}/);
  assert.match(page, /view=market-frame&day=/);
  assert.match(page, /sectorContext\+"?\?date="\+encodeURIComponent\(ctx\.data\.day\)/);
  assert.ok(!/sectorContext\+"?\?date="\+new Date\(\)/.test(page), 'sector date never browser date');
  // C22 accountId, C26 symbol/provider
  assert.match(page, /paperAccount\+"?\?accountId="\+encodeURIComponent\(accountId\)/);
  assert.match(page, /id='researchAccountId'[^>]*value='research'/);
  assert.doesNotMatch(page, /rememberResearchContext|RESEARCH_CONTEXT/);
  assert.match(page, /stockMemory\+"?\?symbol=/);
  assert.match(page, /stockObservations\+"?\?symbol=[\s\S]*?provider=eastmoney/);
  // C24/C40 evidence params; deep has no parameters, C40 reads only the requested retained close
  assert.match(page, /mode=evidence-gaps/);
  assert.match(page, /automaticEvidence\+[\s\S]*?\?symbol=/);
  assert.match(page, /signalsEvidence\+"?\?code=/);
  assert.ok(!/endpoints\.deep\+/.test(page), 'deep takes no query params');
  assert.match(page, /closeReviewEvidence\+"\?date="\+encodeURIComponent\(context\.day\)\+\s*"&retained=1"/,
    'evidence close-review is scoped to the selected day and cannot initiate supplementary capture');
  // partialErrors: stale downgrade, card passthrough, warn stamp instead of ready
  assert.match(page, /function partialEnvelope/);
  assert.match(page, /code:"PARTIAL"/);
  assert.match(page, /部分未接通/);
  assert.ok(!/return envelope\(out,"ok"\)/.test(page), 'aggregates never mask partial errors as ok');
});

test('review evidence keeps a missing mark, a flat price and sub-display changes distinct',()=>{
  const start=page.indexOf('function reviewChange('),end=page.indexOf('function horizonLine(',start);
  assert.ok(start>0&&end>start);
  const {reviewEvidence,pctCell}=require('node:vm').runInNewContext(page.slice(start,end)+'\n({reviewEvidence,pctCell})',
    {fmtPct:(n,d)=>n.toFixed(d)+'%'});
  const text=reviewEvidence({raw:{code:'600000'},sel:null,freezeHash:'d'.repeat(64),windows:[
    {days:1,value:0},{days:3,value:-0.001},{days:5,value:0.001},
    {days:10,value:null,label:'缺少同口径收盘档案'},{days:20,value:null,label:'待收盘'}]});
  for(const part of ['冻结价 待核验','T+1 平盘 0%','T+3 下跌不足 0.005%','T+5 上涨不足 0.005%',
    'T+10 缺少同口径收盘档案','T+20 待收盘'])assert.ok(text.includes(part),part);
  assert.match(pctCell({},-0.04,false,1),/下跌不足 0.05%/);
});
