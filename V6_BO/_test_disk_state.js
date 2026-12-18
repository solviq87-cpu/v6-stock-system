// 同一份状态在内存与磁盘之间的一致性（本轮新角度）。
//
// 前几轮修的都是"内存里该怎么写"，这一轮盯的是"写完之后磁盘上到底是不是那样"：
//   · **落盘失败没人管**：saveCfg / savePaper / saveAccess / saveLearn 四个函数清一色不看
//     atomicWrite 的返回值 —— 写不进去照样往下走，接口回 ok:true、面板显示新值，
//     而磁盘上还是旧的。这个"内存改了、磁盘没改"的中间态会一直悄悄持续到下次重启才暴露，
//     届时改动凭空消失，且这期间没有任何一处提示过。
//     最刺眼的是 /api/config：上一轮（bx）刚把顺序改成"先算后写"，可落盘那一步失败了照样回成功 ——
//     **顺序对了不等于写上了**。
//     后果最重的是改密码：内存里旧哈希当场作废、世代 bump、设备清空，一旦没落盘，
//     重启后旧密码与被作废的令牌一并复活 —— 这既是不一致，也是实打实的安全漏洞。
//   · **非原子写**：直接 writeFileSync 覆盖目标文件，写到一半进程被回收/磁盘满 →
//     磁盘上留下一个截断的半个 JSON。业务数据（板块码表 / 题材映射 / 个股题材反查）会整张空掉；
//     而 /api/source 改的是**源码本身** —— server.js 被截断，服务下一次直接起不来。
//
// 基础设施本身是好的（atomicWrite = tmp+rename 且返回 bool、readJsonSafe 坏文件留档），
// 缺的只是"调用方有没有拿返回值当回事"。本测试就钉这件事。
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const ROOT = __dirname;
const SV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
// ⛔ 判活代码一律用剥注释版本（本项目注释里会引用旧写法，已踩 11 次）
const { stripNoise } = require('./_codescan.js');
const CODE_K = stripNoise(SV, { keepStrings: true });
function section(start, next) {
  const at = SV.indexOf(start), end = SV.indexOf(next, at + start.length);
  if (at < 0 || end < 0) throw Error('Cannot locate current implementation: ' + start);
  return SV.slice(at, end);
}

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('对勾 ' + name); }
  else { fail++; console.log('❌ ' + name + (detail ? '  → ' + detail : '')); }
}
function group(t) { console.log('\n── ' + t + ' ──'); }

group('[1] 基础设施：写要原子、读要能识别坏文件');
{
  ok('atomicWrite 是 tmp + rename（不存在半截文件的中间态）',
    /function atomicWrite\(file, text, onFailure\)[\s\S]{0,200}writeFileSync\(tmp[\s\S]{0,120}renameSync\(tmp, file\)/.test(SV));
  ok('atomicWrite 失败返回 false（调用方才有的判）', /return false;[\s\S]{0,60}\n\}/.test(SV));
  ok('readJsonSafe 解析失败会留档坏文件再返回 null',
    /\.corrupt-/.test(SV) && /function readJsonSafe/.test(SV));
}

group('[2] 四个 save 函数必须把落盘成败交回调用方');
{
  const cfgState={S:{config:{}},userConfigStore:{persist:()=>12},_diskFail:()=>false};
  vm.runInNewContext(section('const saveCfg = () => {','\n};')+'\n};this.saveCfg=saveCfg;',cfgState);
  ok('saveCfg 成功时返回 true 并写回版本',cfgState.saveCfg()===true&&cfgState.S.config.userSettingsRevision===12);
  let cfgFailure='';
  cfgState.userConfigStore.persist=()=>{throw Error('fixture write failed')};
  cfgState._diskFail=tag=>{cfgFailure=tag;return false;};
  ok('saveCfg 失败如实返回并保留已提交版本',cfgState.saveCfg()===false&&cfgFailure.startsWith('config.json')&&cfgState.S.config.userSettingsRevision===12);
  const accessContext={ACCESS_FILE:'private-fixture',accessSecret:{devices:{}},console:{error(){}}};
  let stored;
  accessContext.writePrivateSettings=(file, content)=>{stored={file,content};};
  vm.runInNewContext(section('function saveAccess() {', 'function saveAccessOrRestore('),accessContext);
  ok('saveAccess 使用私有写入器并返回成功',accessContext.saveAccess()===true && stored.file==='private-fixture' && stored.content===JSON.stringify(accessContext.accessSecret));
  accessContext.writePrivateSettings=()=>{throw Error('fixture disk error');};
  ok('saveAccess 对落盘失败返回 false',accessContext.saveAccess()===false);
  ok('saveLearn 返回成败', /const saveLearn = \(\) => \{ const _o = atomicWrite\(STAT_FILE[\s\S]{0,160}_diskFail\('stats\.json/.test(SV));
  const savePaperSource = section('function savePaper(', '// ---------------- 模拟盘对账');
  function paperRun(replica, commitFails) {
    let restored = false, failures = 0;
    const context = { PAPER: { pool: { cash: 200 } }, PAPER_CFG: { pool: { initial: 100 } },
      PAPER_FILE: 'fixture-paper', _paperAuthorityRevision: { pool: 0 },
      _paperAuthority: { pool: { saveLegacy() { if (commitFails) throw Error('fixture commit failure'); return { revision: 1, legacy: { cash: 200, initial: 100 } }; } } },
      isReplica: () => replica, atomicWrite: () => false, paperAuthorityQuotes: () => ({}),
      refreshPaperAuthority(force) { restored = force; context.PAPER.pool = { cash: 100 }; },
      _diskFail() { failures++; return false; }, console: { error() {} } };
    vm.createContext(context); vm.runInContext(savePaperSource, context);
    return { result: context.savePaper('sync', 'pool'), restored: () => restored,
      failures: () => failures, context };
  }
  const primary = paperRun(false, false), replica = paperRun(true, false), failed = paperRun(false, true);
  ok('savePaper 区分权威提交成功与副本快照写入失败',
    primary.result === true && primary.context._paperAuthorityRevision.pool === 1 && replica.result === false);
  ok('savePaper 权威提交异常返回 false并重载持久账户恢复内存',
    failed.result === false && failed.restored() === true && failed.failures() === 1 && failed.context.PAPER.pool.cash === 100);
  ok('落盘失败统一留痕 _diskFail（计次 + 说清后果）',
    /function _diskFail\(tag, publicationPreserved = false\)[\s\S]{0,400}内存已改、磁盘未变/.test(SV));
}

group('[3] 关键调用点必须检查返回值（不许写失败还回 ok:true）');
{
  const config = {old:1};
  const method = SV.match(/function commitUserConfig\(patch,[\s\S]*?^}/m)[0];
  const failure = {code:'CONFIG_UNAVAILABLE',statusCode:503,message:'设置存储无法核验，请检查私有卷和备份'};
  const commit = vm.runInNewContext('('+method+')',{S:{config}, userConfigStore:{persist(){throw failure;}}});
  let thrown;
  try { commit({old:2,newlyAdded:true},{expectedRevision:0}); } catch(error) { thrown=error; }
  ok('配置落盘失败原地保留现有及未设置字段',thrown===failure && config.old===1 && !Object.hasOwn(config,'newlyAdded'));
  const report = vm.runInNewContext('('+section('function userConfigFailure(', 'const saveCfg =')+')');
  let status,body;
  report({writeHead(code){status=code;},end(value){body=JSON.parse(value);}},thrown);
  ok('配置持久化失败与恢复说明返回客户端',status===503 && body.ok===false && body.code==='CONFIG_UNAVAILABLE' && /私有卷/.test(body.error));
  // /api/paper —— 模拟盘持仓与成交只有这一份（jr 轮新增 repairPositions 修复路径 5 处；
  // 2026-10-28 持仓空间再加「幽灵流水已归档」第 6 处 → 原断言钉死「五处」变假红）。
  // ⛔ 改钉语义：不再钉死个数，而是**逐个操作**必须各有一处落盘检查 —— 以后再加第 7 处不假红，
  //    哪一项被删掉（又变成"写失败还回 ok:true"）必红。
  const paperChecks = [...SV.matchAll(/if \(!savePaper\(c\.action,key\)\) throw new Error\('([^']+)'\)/g)].map(m => m[1]);
  const paperOps = ['模拟盘已重置', '本金已改', '本金已修正', '启停状态已改', '持仓已修复', '幽灵流水已归档'];
  const paperMiss = paperOps.filter(op => !paperChecks.some(c => c.indexOf(op) >= 0));
  ok('⛔ /api/paper 各操作落盘都检查了返回值（重置/本金改/本金修正/启停/持仓修复/幽灵流水归档）',
    paperChecks.length >= paperOps.length && paperMiss.length === 0,
    '缺: ' + (paperMiss.join(',') || '无') + ' | 现有 ' + paperChecks.length + ' 处：' + paperChecks.join(' | '));
  // 改密码必须事务回滚；真实故障注入见 tests/access-change-persistence.test.js。
  ok('⛔ 改观看密码检查保存返回值并恢复原状态',
    /if \(!saveAccessOrRestore\(previousAccessSecret\)\) return json\(res, \{ ok: false, error: '观看密码保存失败/.test(SV));
  ok('⛔ 改开发者密码检查保存返回值并恢复原状态',
    /if \(!saveAccessOrRestore\(previousAccessSecret\)\) return json\(res, \{ ok: false, error: '开发者密码保存失败/.test(SV));
  ok('改密码落盘失败明确回滚，原密码与设备授权保持有效',
    /观看密码保存失败，本次修改已回滚；原密码与设备授权保持有效/.test(SV) && /开发者密码保存失败，本次修改已回滚；原密码与设备授权保持有效/.test(SV));
  // 另外三处"收回/作废"类的用户操作：没落盘 = 重启后原样回来
  const reset = section("  if (p === '/api/lock/reset-pwd'", "  if (p === '/api/lock/bind-phone'");
  ok('⛔ 找回密码保存失败恢复深快照且先于票据核销',
    /const previousAccessSecret = structuredClone\(accessSecret\);/.test(reset) &&
    /if \(!saveAccess\(\)\) \{\s*accessSecret = previousAccessSecret;/.test(reset) &&
    reset.indexOf('if (!saveAccess())') < reset.indexOf('invalidateSensitiveOtp()'));
  ok('⛔ 撤销设备保存失败恢复原状态并早于会话撤销',
    /if \(!saveAccessOrRestore\(beforeRevoke\)\) return json\(res, \{ ok: false/.test(CODE_K));
  ok('⛔ 清理重复/过期设备保存失败恢复原状态',
    /if \(!saveAccessOrRestore\(beforePrune\)\) return json\(res, \{ ok: false/.test(CODE_K));
  const retryMessages = ['观看密码保存失败，本次修改已回滚',
    '开发者密码保存失败，本次修改已回滚', '新密码保存失败，原密码及设备授权保持有效',
    '撤销未能持久化，已回滚本次修改', '清理未能持久化，已回滚本次修改'];
  ok('配置与登录保存失败均提供重试说明', /设置存储无法核验，请检查私有卷和备份后重试/.test(fs.readFileSync(path.join(ROOT,'src/server/user-config-store.js'),'utf8')) && retryMessages.every(message => {
    const at = SV.indexOf(message); return at >= 0 && /重试/.test(SV.slice(at, SV.indexOf("'", at)));
  }));
}

group('[4] 业务数据不许非原子写（写一半崩掉会留下截断文件）');
{
  for (const [f, tag] of [
    ['sectorCodes.json', '板块码表'], ['themeMap.json', '题材映射'], ['stockBoards.json', '个股题材反查'],
  ]) {
    ok(`⛔ ${f}（${tag}）改走 atomicWrite`,
      new RegExp("atomicWrite\\(path\\.join\\(__dirname, '" + f.replace('.', '\\.') + "'\\)").test(CODE_K));
    ok(`⛔ ${f} 不再直接 writeFileSync 覆盖`,
      !new RegExp("writeFileSync\\(path\\.join\\(__dirname, '" + f.replace('.', '\\.') + "'\\)").test(CODE_K));
    ok(`${f} 落盘失败有留痕`, new RegExp("_diskFail\\('" + f.replace('.', '\\.')).test(SV));
  }
  // /api/source：改的是源码本身，写坏了服务起不来
  ok('⛔ /api/source 写源码改走 atomicWrite',
    /if \(!atomicWrite\(path\.join\(__dirname, f\), content\)\) \{\s*return json\(res, \{ ok: false/.test(SV));
  ok('⛔ /api/source 不再直接覆盖目标文件',
    !/writeFileSync\(path\.join\(__dirname, f\), content\)/.test(CODE_K));
  ok('备份失败不再空 catch（假的兜底比没有兜底更危险）',
    /备份失败，已中止保存/.test(SV));
  ok('源码写入仍保留语法检查这道闸', /new \(require\('vm'\)\.Script\)\(content/.test(SV));
}

group('[5] 行为验证：抠出 _diskFail 真跑（计次 + 文案都说清楚后果）');
{
  const mN = SV.match(/const _diskFailN = \{\};/);   // 只用来确认源码里有这个计数器
  const mF = SV.match(/function _diskFail\(tag, publicationPreserved = false\) \{[\s\S]*?\n\}/);
  ok('_diskFail 可抠出', !!mN && !!mF);
  const logs = [], context = { console: { error: (...args) => logs.push(args.join(' ')) } };
  vm.createContext(context);
  vm.runInContext(mN[0] + mF[0] + '\nglobalThis.counts = _diskFailN;', context);
  const N = context.counts, diskFail = context._diskFail;
  ok('失败返回 false（调用方能据此决定答复）', diskFail('config.json') === false);
  ok('同一个文件第二次失败会累加计数', (diskFail('config.json'), N['config.json'] === 2));
  ok('不同文件分开计数', (diskFail('paper.json'), N['paper.json'] === 1 && N['config.json'] === 2));
  ok('实际日志标明文件、累计次数与重启后丢失后果', logs.length === 3 && /config\.json（第 2 次）/.test(logs[1]) && /重启后这部分改动会丢失/.test(logs[2]));
  ok('拒发的全A数据没有误报已发布',diskFail('all-market',true)===false&&logs[3].includes('未推进全A数据发布')&&!logs[3].includes('内存已改'));
  // 反证：不看返回值的旧写法，落盘失败时接口照样回成功
  let attempted = 0;
  const oldResult = (() => { const oldSave = () => { attempted++; return false; }; oldSave(); return { ok: true }; })();
  ok('反证：真正执行旧写法忽略保存失败仍返回成功', attempted === 1 && oldResult.ok === true);
}

console.log(`\n===== 内存与磁盘一致性 守门测试：${pass} 通过 / ${fail} 失败 =====`);
process.exit(fail ? 1 : 0);
