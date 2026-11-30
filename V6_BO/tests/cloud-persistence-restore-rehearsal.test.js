'use strict';
// Isolated, stopped-writer rehearsal of the existing backup tool and consumers.
// All values are synthetic. No daemon, upstream fetch or notification is started.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {backup, verify, restore} = require('../scripts/disaster-recovery');
const {writePrivateSettings} = require('../src/server/settings-paths');
const {loadAccessSettings} = require('../src/server/access-settings');
const {openUserConfigStore} = require('../src/server/user-config-store');
const {createFastStockWatch} = require('../src/core/fast-stock-watch');
const {createPaperApplicationService} = require('../src/core/paper-application-service');
const S = require('../src/core/research-workspace-store');
const W = require('../src/core/research-workspace');
const D = require('../src/core/research-workspace-decision');
const F = require('../src/core/model-forward-evaluation');
const {fixture, dates, at} = require('./helpers/research-workspace-fixtures');
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function clock(now, fn) {const old = Date.now; Date.now = () => now; try {return fn();} finally {Date.now = old;}}

test('original backup restores configuration, revocations, watchlist, reconciled account, research, candidates and evaluation', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-restore-rehearsal-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const live = path.join(root, 'source'), packages = path.join(root, 'packages'), recovered = path.join(root, 'recovered');
  for (const dir of [live, packages, recovered]) fs.mkdirSync(dir, {mode:0o700});
  const configFile = path.join(live, 'config.json'), accessFile = path.join(live, 'access.json');
  const config = openUserConfigStore(configFile, configFile);
  const settings = {favoriteWorkspaces:['home','research'], notifyEnabled:true, feishuPrivateOverride:true,
    feishuSecWebhook:'https://open.feishu.cn/open-apis/bot/v2/hook/synthetic-rehearsal-only', feishuSecSecret:'synthetic-not-a-valid-secret'};
  config.persist(settings, 0);
  const access = {salt:'synthetic-salt', hash:'synthetic-password-hash', gen:3, devices:{}, revoked:{revoked_synthetic_device:1}};
  writePrivateSettings(accessFile, JSON.stringify(access));
  const watchFile = path.join(live, 'fast-stock-watch.json');
  const watch = createFastStockWatch(watchFile);
  watch.set('600000', true, '合成观察甲'); watch.set('600001', true, '合成观察乙');

  const now = Date.parse('2026-11-05T02:00:00Z'), accountFile = path.join(live, 'account.json');
  const accountOptions = file => ({file, clock:() => now, calendar:{isOpen:day => day === '2026-11-05'}});
  const account = createPaperApplicationService(accountOptions(accountFile));
  account.initialize(100000);
  account.submit({orderId:'rehearsal_buy', symbol:'600000', side:'buy', quantity:100, limitPrice:11, tradeDate:'2026-11-05'});
  const quote = {symbol:'600000', tradeDate:'2026-11-05', timestamp:now, source:'simulated', suspended:false,
    tradable:true, volumeUnit:'shares', volume:10000, price:10, lowerLimit:9, upperLimit:11};
  const filled = account.fill('rehearsal_buy', 'rehearsal_fill', quote);

  const workspace = path.join(live, 'workspace');
  const first = S.appendEvent(workspace, 'analysis', D.buildWorkspaceDecision(fixture()), {requestId:'rehearsal_original_analysis', now:at(70)});
  const input = F.prepareInput(first);
  clock(first.recordedAt+2000, () => W.saveModelForecast(workspace, {action:'freeze-forecast', runId:first.hash,
    requestId:'rehearsal_original_forecast', prediction:{schemaVersion:1, inputFingerprint:input.inputFingerprint,
      symbol:input.symbol, provider:input.provider, originDate:input.originDate, generatedAt:first.recordedAt+1000,
      model:{id:'M05', revision:'synthetic-restore-v1', weightsHash:'a'.repeat(64), trainingCutoff:dates[60], seed:0, temperature:0, sampleCount:1},
      forecasts:[{horizon:1, targetDate:input.targets[0].targetDate, point:11, quantiles:[]}]}
  }, {beforeCommit:() => true}));
  S.appendEvent(workspace, 'analysis', D.buildWorkspaceDecision(fixture({index:71})), {requestId:'rehearsal_original_outcome', now:at(71)});
  W.saveSettings(workspace, {action:'preferences', expectedRevision:0, requestId:'rehearsal_saved_preferences', value:{objective:'保存原始研究约束', horizonDays:20}});
  assert.equal(W.saveScreen(workspace, {items:[{symbol:'600000', score:0, quality:{usable:false, errors:['合成缺数']}}]}, 'synthetic-rehearsal-only').status, 'saved');
  const originalResearch = W.workspaceView(workspace);
  assert.equal(originalResearch.forecastEvaluation.rows.length, 1);
  assert.ok(S.readEvents(workspace).some(row => row.kind === 'candidate-lifecycle'));

  // No writers run from here until every package has its expected inventory.
  // The existing tool is flat: separate original directories stay separate.
  const groups = [
    {name:'settings', source:live, names:['config.json','config.json.guard','access.json','access.json.guard','fast-stock-watch.json']},
    {name:'account', source:live, names:['account.json','account.json.guard']},
    {name:'workspace', source:workspace, names:fs.readdirSync(workspace).sort()},
    {name:'workspace-forecasts', source:F.rootFor(workspace), names:fs.readdirSync(F.rootFor(workspace)).sort()}
  ];
  let checkedFiles = 0;
  for (const group of groups) {
    const expectedFiles = group.names.map(name => {const bytes = fs.readFileSync(path.join(group.source, name)); return {name, size:bytes.length, sha256:digest(bytes)};});
    const directory = path.join(packages, group.name), target = path.join(recovered, group.name);
    backup(group.names.map(name => path.join(group.source, name)), directory, {
      expectedFiles, maxTotalBytes:expectedFiles.reduce((sum, item) => sum+item.size, 0)
    });
    assert.deepEqual(verify(directory).files, expectedFiles);
    assert.equal(restore(directory, target).restored, false);
    assert.equal(fs.existsSync(target), false);
    assert.equal(restore(directory, target, {apply:true}).restored, true);
    for (const entry of expectedFiles) {
      assert.equal(digest(fs.readFileSync(path.join(target, entry.name))), entry.sha256);
      assert.equal(fs.statSync(path.join(target, entry.name)).mode & 0o077, 0);
      checkedFiles++;
    }
    assert.throws(() => restore(directory, target, {apply:true}), /must be empty/);
  }
  assert.equal(checkedFiles, 15);
  const recoveredSettings = path.join(recovered, 'settings');
  const restoredConfig = openUserConfigStore(path.join(recoveredSettings, 'config.json'), configFile);
  assert.deepEqual(restoredConfig.initial, {...settings, userSettingsRevision:1});
  assert.deepEqual(loadAccessSettings(path.join(recoveredSettings, 'access.json'), live), access);
  assert.deepEqual(createFastStockWatch(path.join(recoveredSettings, 'fast-stock-watch.json')).read(), watch.read());
  const restoredAccount = createPaperApplicationService(accountOptions(path.join(recovered, 'account', 'account.json')));
  assert.deepEqual(restoredAccount.read(), account.read());
  const repeated = restoredAccount.fill('rehearsal_buy', 'rehearsal_fill', quote);
  assert.equal(repeated.revision, filled.revision);
  assert.equal(repeated.account.events.length, 1);
  assert.equal(repeated.account.cash, 98995);
  const recoveredWorkspace = path.join(recovered, 'workspace');
  assert.deepEqual(S.readEvents(recoveredWorkspace), S.readEvents(workspace));
  const restoredResearch = W.workspaceView(recoveredWorkspace);
  for (const key of ['selectedRun','preferences','screening','forecastEvaluation']) assert.deepEqual(restoredResearch[key], originalResearch[key]);

  // Integrity failure and old-snapshot overwrite are independently rejected.
  fs.appendFileSync(path.join(packages, 'settings', 'config.json'), 'corruption');
  const forbidden = path.join(root, 'corrupt-restore');
  assert.throws(() => restore(path.join(packages, 'settings'), forbidden, {apply:true}), /integrity mismatch/);
  assert.equal(fs.existsSync(forbidden), false);
  assert.equal(config.verify(), 1);
  assert.deepEqual(account.read(), filled);
  t.diagnostic('15 synthetic files in 4 stopped-writer packages: hashes, permissions, original consumers and duplicate fill checked; no production volume or notifications used');
});
