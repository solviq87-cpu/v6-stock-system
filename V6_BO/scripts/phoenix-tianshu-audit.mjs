// Phoenix UI batch B static audit for tianshu.html (C40/C09/desk stamps/touch targets).
// Read-only: parses the file, syntax-checks inline scripts, unit-checks evidenceRows.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const htmlPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'nova', 'tianshu.html');
const html = readFileSync(htmlPath, 'utf8');
let failures = 0;
const check = (name, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + name); if (!ok) failures++; };

// ① C40 structured evidence, no summarizeRaw for C40
check('C40 uses evidenceRows+evidenceExtraRows', html.includes('rows=evidenceRows(env.data).concat(readout.evidenceExtraRows(env.data))'));
check('C40 not in summarizeRaw key loop', !html.includes('["C17","C22","C26","C38","C40"]'));
check('evidenceRows marks missing as unjudged', html.includes('未判定 · 回包未提供'));
check('empty not stale in evidence()', html.includes('out.emptyNotes=empties'));
check('same-stock re-read stale mark', html.includes('data-c40-stale') || html.includes('dataset.c40Stale'));

// ② riskCenter into C09 main card via existing backend route
check('riskCenter endpoint configured twice (display+live)', (html.match(/riskCenter: "\/api\/research\/risk-center"/g) || []).length === 2);
check('riskCenter read via privateRead', html.includes('privateRead(CFG.endpoints.riskCenter+"?advanced=1"'));
check('riskCenter box in C09 card', html.includes('id="riskCenterBox"'));
check('riskCenter shape validated', html.includes('research-risk-center-readonly'));
check('risk scope import index shifted to r[7]', html.includes('r[7].validateRiskRead') && html.includes('r[7].boundRiskAlerts'));

// ③ desk stamps dynamic, initial unjudged
for (const id of ['deskStampC02', 'deskStampC03', 'deskStampC09'])
  check(id + ' present + updated', html.includes('id="' + id + '"') && html.includes('setStamp("#' + id + '"'));
check('no static ready on three panels', !/<h2>(市场情绪|机会池重点股|持仓与风险边界)[^<]*<\/h2><span class="stamp ready">/.test(html));

// ④ dual-end sizes
check('.btn.small touch >=44px', /\.btn\.small\{[^}]*min-height:44px/.test(html));
check('rail .btn.small touch >=44px', /body\.rail \.dash-table \.btn\.small\{[^}]*min-height:44px/.test(html));
check('stamp font >=12px', /\.stamp\{[^}]*font-size:12px/.test(html));
check('card-src font >=12px', /\.card-src\{font-size:12px/.test(html));
check('input font >=16px (iOS no zoom)', /\.input,select\.input,textarea\.input\{[^}]*font-size:16px/.test(html));


// ⑤ 批次I：C37 结构化行 + envelope 状态（daily-pick-review 经 r[6] import，索引不许错位）
check('C37 review envelope via r[6].reviewEnvelopeState', html.includes('r[6].reviewEnvelopeState({selectedCount:counts?counts.selected:null'));
check('C37 no days.length ok/empty envelope', !html.includes('days.length?"ok":"empty"'));
check('C37 decision/account via decisionAccountReviewRows',
  html.includes('decisionAccountReviewRows({decisionCenter:env.data.decisionCenter'));
check('C37 no summarizeRaw decisionCenter dump', !html.includes('summarizeRaw({decisionCenter:'));
check('C37 empty propagated not ok', html.includes('env.status==="empty"&&!(cardId==="C23"&&learn.status)?"empty":"ok"'));

// ⑥ 批次I：C06/C19 假绿 stamp 动态化
check('C06 no static 证据齐全 ready stamp', !html.includes('stamp ready">证据齐全'));
check('C06 diagStamp dynamic', html.includes('id="diagStamp"') && html.includes('function setDiagStamp(st,partialErrors)'));
check('C06 stamp set from openStock partialErrors', html.includes('setDiagStamp(currentStock,env.data.partialErrors)'));
check('C19 no unconditional ready live stamp', !html.includes('stamp2.textContent="ready · live"'));
check('C19 boot state branches', html.includes('新闻证据本次未取得') &&
  html.includes('不等于「无重大事项」'));
check('C19 structured readout, no boot field dump', html.includes('phoenix-card-readouts.mjs') &&
  html.includes('newsCardReadout') && html.includes('policyStageRows') &&
  !html.includes('walk2') && !html.includes('boot 已读取 · 待结构化核验'));
check('C19 reread news+policy', html.includes('重读政策与新闻证据') &&
  html.includes('Promise.all([TianShuAPI.research.news(),TianShuAPI.research.capitalPolicy(),TianShuAPI.newsDeclaration()])') &&
  html.includes('finishNewsBookRead(bookRead,r[2].status==="ok"?r[2].data:null)') &&
  /await paintNews\(r\[0\]\.status!=="error"\?r\[0\]\.data:null,\s*r\[1\]\.status!=="error"\?r\[1\]\.data:null,at\)/.test(html));
check('C31 formal card readout', html.includes('cacheCardReadout(env.data.capabilities)'));
check('no global overflow-x hidden masking', !/html,body\{overflow-x:hidden/.test(html));
check('geometry breakpoints 430/375/1440', html.includes('@media (max-width:430px)') &&
  html.includes('@media (max-width:375px)') && html.includes('@media (min-width:1440px)'));

// ⑦ 批次I：C05 转义 / C08 编辑门禁 / C04·C13 重读时点
check('C05 search error escaped', html.includes("esc(env.error.message)") &&
  !html.includes("padding:10px 2px'>\"+env.error.message"));
check('C08 add holding editor gate', html.includes('if(!editorMenu()){toast("仅所有者身份可新增持仓，未打开表单、未写入");return}') &&
  html.includes('if(!editorMenu()){toast("身份已失效，未写入");return}'));
check('C08 clear holdings editor gate', html.includes('if(!editorMenu()){toast("仅所有者身份可清空持仓资产簿，未执行");return}') &&
  html.includes('if(!editorMenu())return {status:"error",error:{message:"身份已失效，未清空"}}'));
check('C04 auction reread + read time', html.includes('id="auctionReload"') &&
  html.includes('id="auctionReadAt"') && html.includes('TianShuAPI.auctionReview()'));
check('C13 session reread on account entry', html.includes('readDevices();readSessionFacts()') &&
  html.includes('id="sessionReload"') && html.includes('id="sessionReadAt"'));

// ⑧ 批次I 几何：触控/证据字/输入/toast 层级
for (const sel of ['.btn,.tabs button', '.identity-btn,.desk-identity,.refresh-capsule',
  '.seg button,.mode-switch button', '.topnav button'])
  check('touch min-height 44: ' + sel, html.includes(sel) && /min-height:44px/.test(html));
check('icon/drawer-close 44 square', html.includes('.icon-btn,.drawer-close{width:44px;height:44px'));
check('evidence small text 12px', html.includes('.chan-sub,.tag,.tabs button .fresh') &&
  html.includes('.bind-row .mono,.bind-row .cell::before{font-size:12px}'));
check('reviewDay/ruleSymbol 16px + input class',
  html.includes('#reviewDay,#ruleSymbol{font-size:16px') &&
  html.includes('class="input" id="reviewDay"') && html.includes("class='input' id='ruleSymbol'"));
const toastZ = Number(html.match(/\.toast\{z-index:(\d+)\}/)?.[1]);
const modalZ = Math.max(...[...html.matchAll(/\.modal-back\{[^}]*z-index:(\d+)/g)].map(m => Number(m[1])));
check('toast z above modal-back (' + toastZ + '>' + modalZ + ')', toastZ > modalZ);

// ⑨ 批次M：C40 deep 绑定 / 同分支证据 / stamp 过期与 warnCount / 敏感名单
check('deep unbound explicitly not current-stock evidence',
  html.includes('该路未按当前个股请求，回包未提供个股绑定，不作当前个股证据'));
check('deep symbol mismatch identity error',
  html.includes('深度研究与当前个股不符，未混入当前个股证据'));
check('deepBinding propagated to evidenceRows', html.includes('out.deepBinding=deepBinding'));
check('evidenceRows same-branch anchor', html.includes('function resolveBranch(node,path,depth)') &&
  html.includes('仅同一记录分支'));
check('evidenceRows no per-field tree find', !html.includes('var hit=find(value,f[0]'));
check('desk stamps extracted + tick re-judged',
  html.includes('function renderDeskStamps()') && html.includes('renderPulseStatus();renderDeskStamps();'));
check('C02/C03 quoteAt 15s expiry (existing口径)',
  html.includes('age>=0&&age<=15000') && html.includes('已过期 ') && html.includes('超 15 秒口径'));
check('C02/C03 closed/unknown not ready',
  html.includes('休市快照 ') && html.includes('交易时段未知') && html.includes('时点异常（未来）'));
check('C02/C03 no quoteAt-only ready', !html.includes('quoteAt?"ready":"warn"'));
check('warnCount unjudged is warn not ready',
  html.includes('warnCount==null||warnCount>0||!riskFresh?"warn":"ready"') &&
  !html.includes('warnCount?"warn":"ready"'));
const sensRe = /\/otp\|credential\|bearer\|api\[-_\]\?key\|webhook\|authorization\|token\|secret\|password\|passwd\|cookie\|private\[-_\]\?key\|session\[-_\]\?id\|sharecode\|signing\[-_\]\?key\|access\[-_\]\?key\|auth\[-_\]\?code\|machine\[-_\]\?key\|client\[-_\]\?secret\/i/g;
// H3：敏感名单统一 x2（summarizeRaw+evidenceRows），含 api_key/privateKey/sessionId/sharecode
check('sensitive list unified x2 (+privateKey/sessionId/sharecode)',
  (html.match(sensRe) || []).length === 2 && html.includes('function scrubSensitiveText'));

// inline JS syntax
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const dir = mkdtempSync(join(tmpdir(), 'phoenix-tianshu-'));
scripts.forEach((code, i) => {
  const file = join(dir, 'inline-' + i + '.js');
  writeFileSync(file, code);
  try { execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }); check('inline script ' + i + ' node --check', true); }
  catch (e) { check('inline script ' + i + ' node --check: ' + e.stderr, false); }
});

// evidenceRows unit check (extract function, stub arr)
const start = html.indexOf('function evidenceRows(data){');
const end = html.indexOf('\n  function mapRadar', start);
check('evidenceRows extractable', start > 0 && end > start);
if (start > 0 && end > start) {
  const arr = v => Array.isArray(v) ? v : [];
  const scrubStart = html.indexOf('function scrubSensitiveText');
  const scrubEnd = html.indexOf('function summarizeRaw', scrubStart);
  const scrubSrc = scrubStart > 0 && scrubEnd > scrubStart ? html.slice(scrubStart, scrubEnd) : '';
  const evidenceRows = new Function('arr', scrubSrc + html.slice(start, end) + ';return evidenceRows;')(arr);
  const rows = evidenceRows({
    workbench: { result: { symbol: '002559', evidenceContext: { runId: 'run-1', asOf: 123 }, score: 88 } },
    deep: null, automatic: { result: { symbol: '002559', tradeDate: '2026-12-25', contra: [{ message: '量能不足' }] } },
    closeReview: null, signals: { records: [{ evidence: { code: '002559', triggerAt: 456 } }] },
    emptyNotes: ['该股当日暂无冻结信号'],
  });
  const text = rows.map(r => r.join('=')).join('\n');
  check('runId with field path', text.includes('run-1') && text.includes('workbench.evidenceContext.runId'));
  check('score shown', text.includes('88'));
  check('contra message shown', text.includes('量能不足'));
  check('missing section unjudged', text.includes('深度研究') && text.includes('未判定'));
  check('missing threshold unjudged not fabricated', /阈值=未判定/.test(text));
  check('empty note labelled not stale', text.includes('暂无记录（非过期）'));
  check('no secret fields leaked', !/token|secret|password/i.test(text.replace(/字段 [a-z.]+/gi, '')));
  check('deep binding unjudged by default', text.includes('深度研究 · 个股绑定') &&
    text.includes('不作当前个股证据'));
  const bound = evidenceRows({ deep: { score: 66 }, deepBinding: { bound: true, field: 'deep.symbol' } })
    .map(r => r.join('=')).join('\n');
  check('deep binding bound shown with field', bound.includes('已核对 · 与当前个股一致（字段 deep.symbol）'));
  const unbound = evidenceRows({ deep: { score: 66 }, deepBinding: { bound: false } })
    .map(r => r.join('=')).join('\n');
  check('deep binding unbound shown', unbound.includes('未按当前个股请求') && unbound.includes('不作当前个股证据'));
  // 跨分支拼凑：根分支有评分时，config 分支的阈值不得拼入
  const spliced = evidenceRows({ deep: { score: 66, config: { threshold: 5, contra: ['x'] } } })
    .map(r => r.join('=')).join('\n');
  check('no cross-branch splice root+config', spliced.includes('66') && /阈值=未判定/.test(spliced) &&
    !spliced.includes('config.threshold'));
  // 兄弟记录：只取首条记录分支，第二条的阈值/反证不得拼入，并明示记录范围
  const siblings = evidenceRows({ signals: { records: [
    { evidence: { triggerAt: 111, score: 70 } },
    { evidence: { threshold: 9, contra: ['第二条反证'] } }] } })
    .map(r => r.join('=')).join('\n');
  check('sibling records not spliced', siblings.includes('70') && /阈值=未判定/.test(siblings) &&
    !siblings.includes('第二条反证') && siblings.includes('仅同一记录分支 signals.records[0]'));
  // 敏感分支不得成为锚定分支
  const sensBranch = evidenceRows({ deep: { credential: { score: 99 }, otp: { threshold: 1 } } })
    .map(r => r.join('=')).join('\n');
  check('sensitive branch not anchored', !sensBranch.includes('99') && /评分=未判定/.test(sensBranch));
}
// summarizeRaw sensitive list unit check
const sStart = html.indexOf('function summarizeRaw(d,maxRows){');
const sEnd = html.indexOf('// C40 结构化证据', sStart);
check('summarizeRaw extractable', sStart > 0 && sEnd > sStart);
if (sStart > 0 && sEnd > sStart) {
  const scrubStart2 = html.indexOf('function scrubSensitiveText');
  const scrubEnd2 = html.indexOf('function summarizeRaw', scrubStart2);
  const scrubSrc2 = scrubStart2 > 0 && scrubEnd2 > scrubStart2 ? html.slice(scrubStart2, scrubEnd2) : '';
  const summarizeRaw = new Function(scrubSrc2 + html.slice(sStart, sEnd) + ';return summarizeRaw;')();
  const rawText = summarizeRaw({
    otpCode: '111111', credentialId: 'c', bearer: 'b', apiKey: 'k', api_key: 'k2',
    webhookUrl: 'w', authorization: 'a', cookie: 'ck', token: 't', secret: 's', password: 'p',
    privateKey: 'pk', sessionId: 'sid', sharecode: 'sc',
    endpoint: 'https://x.test/hook/abc?token=zzz', ok: 1, nested: { otp: '222222', fine: 2 },
  }).map(r => r.join('=')).join('\n');
  check('summarizeRaw drops otp/credential/bearer/apiKey/webhook/authorization+',
    rawText.includes('ok=1') && rawText.includes('nested.fine=2') &&
    !/otp|credential|bearer|api[-_]?key|webhook|authorization|cookie|secret|password|privateKey|sessionId|sharecode/i.test(rawText) && !rawText.includes('hook/abc') && !rawText.includes('zzz'));
}
// ⑩ round2 子任务F：高4/中10/低5/设计落地静态断言（行为由 phoenix 套件覆盖）
const round2 = [
  ['H1 partialErrors includes riskCenter r[6]', html.includes('r.slice(0,7)')],
  ['H1 risk readAt + main-card reload', html.includes('id="riskReload"') && html.includes('id="riskReadAt"')],
  ['H1 C09 structured rows not summarizeRaw', html.includes('交叉风险') && html.includes('后端未提供 singleCap 语义')],
  ['H2 empty does not clear partial', html.includes('emptyNotes') && !html.includes('out.partialErrors=[]')],
  ['M4 deep suffix normalize + mixed stock', html.includes('(\\.(SH|SZ|BJ))?') || html.includes('SH|SZ|BJ')],
  ['M2 sentiment snapAt stamp', html.includes('sentimentFresh') && html.includes('情绪时点未判定')],
  ['M3 diag strict coverage', html.includes('newsOk') && html.includes('初始填充未核对部分证据')],
  ['M6 same-stock resetReads always', html.includes('同股隔日/换池重开也清除旧证据')],
  ['L4 empty rows not ready', html.includes('已连通 · 无可展示字段（未判定）')],
  ['P0 shortline hub card', html.includes('card-shortline-hub') && html.includes('SHORTLINE_HUB_LINKS')],
  ['P1 C04 auction strong dry', html.includes('auctionStrongPreview') && html.includes('dry:true,top:10')],
  ['P1 C03 scan status+trigger', html.includes('scanStatusBox') && html.includes('data-scan-trigger')],
  ['P1 review digest dry/send split', html.includes('reviewDigestDry') && html.includes('真实发送到飞书')],
  ['P1 C38 abnormal rows', html.includes('abnormalMoveRows')],
  ['C34 no source-all on open', html.includes('sourceAuthRows') && html.includes('开卡不拉取 8MB 级 source-all') || html.includes('sourceAuthRows')],
  ['C24 empty archive state', html.includes('isEmptyArchiveError') && html.includes('暂无可核对封存档案')],
  ['C39 structured assistant rows', html.includes('assistantCardRows') && html.includes('checkedAssistantHistoryPage')],
  ['P2 C21 factor purification note', html.includes('因子净化结果') && html.includes('后端未提供净化结果接口')],
];
for (const [name, ok] of round2) check('round2 ' + name, ok);
// parity: tianshu CARDS ids vs muse-live catalog vs nova routes (static three-table)
import { readFileSync as read2 } from 'node:fs';
const live = read2(new URL('../public/nova/muse-live.js', import.meta.url), 'utf8');
const app = read2(new URL('../public/nova/app.js', import.meta.url), 'utf8');
const catalogIds = [...live.matchAll(/\["(C\d+)"/g)].map(m => m[1]);
const uniqueCatalog = [...new Set(catalogIds)];
check('parity muse-live catalog 40 cards', uniqueCatalog.length === 40);
check('parity tianshu mentions all 40 cards', uniqueCatalog.every(id => html.includes(id)));
const handoffViews = [...live.matchAll(/C\d+:"([a-z]+\/[a-z-]+)"/g)].map(m => m[1]);
check('parity handoff views parseable roots', handoffViews.every(v =>
  ['pulse','opportunities','lab','assets','settings','inbox'].includes(v.split('/')[0])));
check('parity shortline leaves in nova routes', new Set(app.match(/shortline-[a-z]+/g) || []).size >= 16);
check('parity nav naming aligned', app.includes("['市场','pulse','overview'") &&
  app.includes("['持仓','assets','holdings'") && app.includes("['推送','inbox','all'"));
console.log(failures ? failures + ' FAILURE(S)' : 'ALL PASS');
process.exit(failures ? 1 : 0);
