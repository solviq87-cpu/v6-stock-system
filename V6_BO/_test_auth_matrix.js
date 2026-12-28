// 单一所有者主门禁与各业务路由二次校验。
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const SV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const { stripNoise } = require('./_codescan.js');
const SVK = stripNoise(SV, { keepStrings: true });   // 去注释但保留字符串（路由名/模块名在字符串里）

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('✅ ' + name); }
  else { fail++; console.log('❌ ' + name + (detail ? '  → ' + detail : '')); }
}
function group(t) { console.log('\n── ' + t + ' ──'); }

// 取某个路由的处理段：路由判定行 → 下一条路由判定行之前
function segOf(routeName) {
  const lines = SVK.split('\n');
  const hit = new RegExp("p\\s*(?:===|==)\\s*'" + routeName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "'");
  let start = -1;
  for (let i = 0; i < lines.length; i++) if (hit.test(lines[i])) { start = i; break; }
  if (start < 0) throw new Error('未找到路由段: ' + routeName);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/p\s*(?:===|==)\s*'\/api\/|p\.indexOf\(\s*'\/api\/|p\.startsWith\(\s*'\/api\//.test(lines[i])) { end = i; break; }
  }
  return { code: lines.slice(start, end).join('\n'), raw: SV.split('\n').slice(start, end).join('\n'), start: start + 1 };
}
const AUTH_RE = /requireEditor\s*\(|isEditorReq\s*\(|roleOf\s*\([^)]*\)\s*(?:===?\s*'edit'|!==?\s*'view')/;

group('[1] 会改数据的接口必须拦住只读身份');
// ⚠️ 同一路由常有多段（GET 读 / POST 写），共享门禁同时保护读取和写入，写入另有校验；
//    一律取带 POST 判定的那段（没有 POST 段的取首段，如 GET 触发的 /api/backtest）。
for (const r of ['/api/config', '/api/source', '/api/sync/export', '/api/paper', '/api/holdings', '/api/backtest']) {
  let hit = null, s = segOf(r);
  const lines = SVK.split('\n');
  const re = new RegExp("p\\s*(?:===|==)\\s*'" + r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "'");
  for (const seg of [s]) {
    // 逐段扫描：找到相邻两段中的 POST 段
    let all = [];
    for (let i = 0; i < lines.length; i++) if (re.test(lines[i]) && !lines[i].includes('req.__replicaRoute')) all.push(i);
    for (const st of all) {
      let en = lines.length;
      for (let i = st + 1; i < lines.length; i++) {
        if (/p\s*(?:===|==)\s*'\/api\/|p\.indexOf\(\s*'\/api\/|p\.startsWith\(\s*'\/api\//.test(lines[i])) { en = i; break; }
      }
      const body = lines.slice(st, en).join('\n');
      if (/req\.method\s*===?\s*'POST'/.test(body)) { hit = { code: body, raw: SV.split('\n').slice(st, en).join('\n'), start: st + 1 }; break; }
    }
    if (!hit && r === '/api/sync/export') {
      const start = all.find(i => lines[i].includes("if (p === '/api/sync/export')"));
      if (start !== undefined) hit = {code:lines.slice(start,start+4).join('\n'),start:start+1};
    }
    if (!hit) hit = seg;
  }
  ok(`${r} 的写操作段里有权限校验`, AUTH_RE.test(hit.code), '段起始行 ' + hit.start);
}

group('[2] 所有刷新模块使用本人会话，撤销后不回退到行情刷新');
const RF = segOf('/api/refresh');
const entry=RF.code.indexOf('if (!requireEditor(res, refreshToken, req)) return;');
const endGate=RF.code.lastIndexOf('if (!requireEditor(res, refreshToken, req)) return;');
const before=RF.code.indexOf("const frozenCards=");
ok('会话来自主门禁',/const refreshToken\s*=\s*req\.__tok;/.test(RF.code));
ok('本人身份校验位于冻结判断和任务创建之前',entry>=0&&entry<before&&before<RF.code.indexOf('const tasks ='));
ok('撤销旧凭据与只读降级路径',!/RO_MODS|ED_MODS|_rfEdit|_rfTok|searchParams\.get\(['"]token/.test(RF.code));
ok('行情发布引用请求绑定的本人身份',RF.code.includes('authorize:()=>isEditorReq(req,refreshToken)'));
ok('缺少身份时不得用任何模块名跳过门禁',entry<RF.code.indexOf("if (mod === 'paper')")&&entry<RF.code.indexOf("if (mod === 'holdings')"));

group('[3] 本人刷新仍遵守原有模块选择和休市冻结');
const want=RF.code.match(/const _want = \(m\) =>[^\n]*/)?.[0];
const frozen=RF.code.match(/const frozenModules\s*=\s*new Set\(\[[^\]]*\]\)/)?.[0];
ok('存在原有模块选择器与冻结列表',!!want&&!!frozen);
if(want&&frozen){
 const make=new Function('mod','frozenCards',frozen+';\n'+want+'\nreturn _want');
 for(const module of ['stocks','global','ext','auction','sectors','review-evidence','pool','bigmoney','abmove','yier','lianban','paper','review','news','holdings','nextplan','myrules','pre']){
  const dispatched=RF.code.includes("_want('"+module+"')")||RF.code.replace(/\s+/g,'').includes("mod==='"+module+"'");
  ok('本人刷新保留原模块分派 '+module,
    dispatched&&make(module,false)(module)&&make('all',false)(module)&&!make('other',false)(module));
 }
 const locked=['stocks','global','ext','auction','sectors','pool','bigmoney','abmove','nextplan','myrules','pre'];
 ok('休市不重算已冻结模块',locked.every(m=>!make('all',true)(m)&&!make(m,true)(m)));
 ok('本人仍可在休市复盘',make('review',true)('review'));
}

group('[4] 执行期间撤销权限也不得补跑或回显');
ok('复盘完成行情读取后复核本人身份',/await guardedSectorRefresh\(\)[\s\S]*?if \(!isEditorReq\(req, refreshToken\)\) return;\s*await computeReview\(\)/.test(RF.code));
ok('持仓事件发出前复核本人身份',/HD\.compute\(true\)[\s\S]*?if \(!isEditorReq\(req, refreshToken\)\) return false;\s*sseSendEdit\('holding'/.test(RF.code));
ok('全部刷新补跑及返回前必须再次检查本人会话',endGate>entry&&endGate>RF.code.indexOf('Promise.allSettled(tasks)')&&endGate<RF.code.indexOf("if (mod === 'all' && !S.review"));

group('[5] /api/backtest 及结果均需所有者会话');
const BT = segOf('/api/backtest');
const BTR = segOf('/api/backtest/result');
ok('跑回测要求本人身份', /requireEditor\s*\(/.test(BT.code));
ok('取结果仅接受 GET 并复用主门禁', /req\.method!==.GET./.test(BTR.code) && SVK.indexOf('if (!isAsset && !isAuth') < SVK.indexOf("if (p === '/api/backtest/result'"));
ok('/api/backtest 仍保留防重入（S.backtestPending）', /S\.backtestPending/.test(BT.code));

group('[6] 自证入口必须在门禁白名单里（它们是「手头没令牌」时的唯一通路）');
// ⛔ 2026-10-27：白名单尾部一直在长（srcpkg → client-error…），旧写法把正则尾巴钉在 /srcpkg/ 那行，
//    后面每加一条白名单，整个 GATE 就抽不出来 → 六条断言一起假红。改成按边界切片：
//    从 `const isAuth` 切到紧跟其后的 `if (!isAsset && !isAuth`
const _gi = SVK.indexOf('const isAuth');
const _ge = _gi < 0 ? -1 : SVK.indexOf('if (!isAsset && !isAuth', _gi);
const GATE = _gi < 0 ? '' : SVK.slice(_gi, _ge > _gi ? _ge : _gi + 3000);
for (const r of ['/api/lock/unlock', '/api/lock/forgot', '/api/lock/verify-code', '/api/lock/reset-pwd', '/api/auth/redeem', '/api/lock/trust', '/api/lock/setup']) {
  ok(`${r} 已在门禁白名单（否则外网永远走不通）`, GATE.indexOf("'" + r + "'") >= 0);
}
for(const route of ['pending-list','pending-status','pending-approve'])
  ok('已退役设备共享入口 '+route, !SVK.includes('/api/lock/'+route));
ok('主门禁拒绝匿名心跳、数据和推送订阅', !/heartbeat|\/api\/state|\/api\/stream/.test(GATE));
{
  const HB = (SVK.match(/if \(p === '\/api\/heartbeat'\)[\s\S]{0,300}?\}/) || [''])[0];
  ok('/api/heartbeat 路由体只记心跳、不外发数据', /recordReplicaHeartbeat\s*\(/.test(HB) && !/atomicWrite|writeFile|accessSecret/.test(HB), HB.slice(0, 120));
}

group('[7] 敏感接口双保险：8124 的统一收口仍在');
const COLLECT = (SVK.match(/if \(p === '\/api\/source'[\s\S]{0,600}?isEditorReq\(req, _st\)\)/) || [''])[0];
ok('统一收口含 /api/source + /api/sync/export + /api/config',
  /\/api\/source/.test(COLLECT) && /\/api\/sync\/export/.test(COLLECT) && /\/api\/config/.test(COLLECT));
ok('统一收口用 isEditorReq 判身份', /isEditorReq\(req, _st\)/.test(COLLECT));

group('[8] 会话只从已校验的请求头或 POST 请求体取得');
const TOKEN_SRC=SVK.slice(SVK.indexOf('const headerToken = sessionHeaderToken(req);'),SVK.indexOf('  req.__replicaRoute ='));
ok('handle 统一解析凭证并挂在请求上',TOKEN_SRC.includes('req.__tok = headerToken || bodyToken;'));
if(TOKEN_SRC){
 const {sessionHeaderToken}=require('./src/server/session-header-token');
 const parse=new Function('req','body','sessionHeaderToken',TOKEN_SRC+'\nreturn req.__tok;');
 const read=(headers,method='GET')=>parse({headers,method},JSON.stringify({token:'fixture-body'}),sessionHeaderToken);
 ok('优先使用 Bearer',read({authorization:'Bearer fixture-bearer','x-qd-token':'fixture-app'})==='fixture-bearer');
 ok('网关保留应用会话头',read({authorization:'Basic fixture-gateway','x-qd-token':'fixture-app'})==='fixture-app');
 ok('读取请求不接收请求体凭证',!read({}));
 ok('POST 请求保留原请求体凭证',read({},'POST')==='fixture-body');
 ok('粘贴链接不能登录',!TOKEN_SRC.includes('searchParams')&&SVK.includes("if (u.searchParams.has('token') && (!req.__tok"));
}
const ISE_SRC=SVK.slice(SVK.indexOf('function isEditorReq('),SVK.indexOf('function confirmAccountSetting('));
const isEd=new Function('roleOf','authorizedReplica','clientIp',ISE_SRC+'\nreturn isEditorReq;')(
 t=>t==='EDIT'?'edit':null,()=>false,()=> '127.0.0.1');
ok('已核验的会话可读取业务数据',isEd({__tok:'EDIT'},''));
ok('不再认可历史观看令牌',!isEd({__tok:'VIEW'},''));
ok('本地匿名请求拒绝',!isEd({},''));
ok('不接受另一个请求体令牌覆盖被拒会话',!isEd({__tok:'VIEW'},'EDIT'));
group('[9] 仪表盘与持仓的会话边界');
const ST={code:SVK.slice(SVK.indexOf("if (p === '/api/state') {"),SVK.indexOf("if (p === '/api/state') {")+1200)};
function dashboardRoleProjection(code) {
  const calls = [...code.matchAll(/const\s+state\s*=\s*(sharedMarketRead\(\s*'state'\s*,\s*isEditorReq\(\s*req\s*,\s*''\s*\)\s*\))\s*;/g)];
  return calls.length === 1 ? calls[0][1] : null;
}
const dashboardCall = dashboardRoleProjection(ST.code);
ok('/api/state 将编辑身份传入仪表盘数据投影',
  !!dashboardCall, '段起始行 ' + ST.start);
ok('/api/state 实际投影表达式分别传递只读和编辑身份', !!dashboardCall && [false, true].every(edit => {
  let roles = 0, targets = 0;
  const project = new Function('req', 'isEditorReq', 'sharedMarketRead', 'buildDashboardState', 'return ' + dashboardCall);
  const value = project({}, () => { roles++; return edit; }, (kind, role) => { targets++; return {kind, role}; },
    role => { targets++; return {kind:'state', role}; });
  return roles === 1 && targets === 1 && value.kind === 'state' && value.role === edit;
}));
ok('/api/state 反证：硬编码私密或只读身份均不满足真实角色传递', [false, true].every(edit =>
  dashboardRoleProjection(ST.code.replace(/isEditorReq\(\s*req\s*,\s*''\s*\)/g, String(edit))) === null));
const sharedReader = SVK.slice(SVK.indexOf('function sharedMarketRead('), SVK.indexOf('const {createQuoteCrossCheck'));
function sharedProjection(code) {
  const calls = [...code.matchAll(/const\s+state\s*=\s*(marketCardState\(\s*kind\s*,\s*kind\s*===\s*'state'\s*\?\s*buildDashboardState\(\s*edit\s*\)\s*:\s*buildMobileDigest\(\s*edit\s*\)\s*\))\s*;/g)];
  return calls.length === 1 ? calls[0][1] : null;
}
const forwarded = sharedProjection(sharedReader);
ok('共享读取层将实际身份继续传入原仪表盘，不提升只读权限', !!forwarded && [false, true].every(edit => {
  const project = new Function('kind', 'edit', 'marketCardState', 'buildDashboardState', 'buildMobileDigest', 'return ' + forwarded);
  return project('state', edit, (_kind, value) => value, role => role, () => { throw Error('state不得读取手机分支'); }) === edit;
}));
ok('共享读取层反证：把原投影身份硬编码后检查必红', [false, true].every(edit =>
  sharedProjection(sharedReader.replace(/buildDashboardState\(\s*edit\s*\)/g, 'buildDashboardState(' + edit + ')')) === null));
const dashboard = SVK.slice(SVK.indexOf('function buildDashboardState('), SVK.indexOf('function buildMobileDigest('));
const paperSource = (dashboard.match(/^\s*paper:\s*([^\n]+),$/m) || [])[1];
ok('读取仪表盘的模拟盘投影', !!paperSource);
if (paperSource) {
  const projectPaper = new Function('_stEdit', 'mkPaper', 'isReplica', 'return (' + paperSource + ');');
  const calls = [];
  const mkPaper = lane => { calls.push(lane); return { lane }; };
  const view = projectPaper(false, mkPaper, () => false);
  ok('模拟盘按身份裁剪（非开发者不回明细）',
    view.hidden === true && view.pool === null && view.pre === null);
  ok('只读分支不调用 mkPaper（不返回现金/持仓/成交）', calls.length === 0);
  const edit = projectPaper(true, mkPaper, () => false);
  ok('开发者分支仍返回完整两个账户',
    edit.pool?.lane === 'pool' && edit.pre?.lane === 'pre' && calls.join(',') === 'pool,pre');
}
const holdings=segOf('/api/holdings').code;
ok('持仓在请求和回包阶段核对会话', /if \(!isEditorReq\(req,tok\)\)/.test(holdings)&&/createResearchReadReply\(res,\(\)=>isEditorReq\(req,tok\)\)/.test(holdings));
group('[10] 每一条实时推送都只发给当前已授权所有者设备');
ok('SSE 登记需所有者会话',SVK.includes("if (_role !== 'edit')")&&SVK.includes('SSE.add(res)'));
ok('广播前重新核对会话并断开失效连接',SVK.includes("roleOf(meta.authToken, meta.authIp) !== 'edit'")&&SVK.includes('SSE_CLIENTS.delete(res)'));
ok('通用和敏感事件均通过同一个受保护的订阅集合', (SVK.match(/_write\(SSE, evt, data\)/g)||[]).length===2);
ok('模拟盘动态走私密通道',/模拟盘动态[\s\S]{0,300}?private:\s*true/.test(SV));
ok('持仓事件全部走私密通道（sseSendEdit 没有漏到 sseSend）', (() => {
  const all = SVK.split('\n');
  let bad = 0;
  for (const l of all) if (/sseSend\(\s*'holding'/.test(l)) bad++;
  return bad === 0;
})());

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
