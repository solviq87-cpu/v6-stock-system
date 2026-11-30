// 原止盈分级回归：固定申报阈值继续提醒；近10日高点仅作静默形态风险。
// 全部使用临时资产簿，不读写用户原始持仓，不发送真实推送。
const fs = require('fs'), path = require('path'),os=require('os');
const isolated=fs.mkdtempSync(path.join(os.tmpdir(),'holdings-take-'));
process.on('exit',()=>fs.rmSync(isolated,{recursive:true,force:true}));
fs.writeFileSync(path.join(isolated,'holdings.json'),JSON.stringify({items:[]}));
fs.writeFileSync(path.join(isolated,'.holdings_push.json'),JSON.stringify({rep:{},once:[]}));
const HD = require('./holdings.js')({
  fs, path, dir: isolated,
  S: { klines: new Map(), stocks: [], news: { badCodes: new Set() } },
  em: {}, sseSend() {}, sseSendEdit() {}, pushAll() {}
});

// 造一条持仓：成本 10，现价用 snap 传入
const HOLD = HD.raw;
HOLD.items = [{ code: '000001', name: '测试', cost: 10, shares: 1000, tags: [], locked: false }];
HOLD.takePct = 15;   // 止盈线 15%

// 近10日高点 20（第 5 根），其余都很低
const mkRows = hi => Array.from({ length: 10 }, (_, i) => ({ open: 12, close: 12, high: i === 5 ? hi : 12, low: 12 }));

function run(label, price) {
  const v = HD.verdict('000001', { price, pct: 0, name: '测试', mainInflow: 0 }, mkRows(20), { positionPct: null });
  const types = v.acts.map(a => `${a.type}${a.urgent ? '(urgent)' : ''}${a.once ? '(once)' : ''}${a.quiet ? '(quiet)' : ''}`);
  const dd = v.drawdown;
  console.log(`${label}\n  现价 ${price} | 回撤 ${dd}% | 等级 ${v.level}\n  建议: ${types.join(' , ') || '无'}`);
  const take = v.acts.find(a => a.type === '止盈');
  const ddAct = v.acts.find(a => a.type === '历史高点回落观察');
  return { v, take, ddAct, dd };
}

console.log('止盈线 15%（成本10 → 15% = 11.5），近10日高点 20\n');

// ⛔ 2026-10-07 补：以前这些 ✅ / ❌ 只是**打印**出来的，没人统计 —— 全量总榜数不到任何标记，
//    按 0 断言计还不标红，等于这个脚本跑了多少年都没进过回归。现在统一走 ok() 并给出汇总行。
let P = 0, F = 0;
function ok(name, cond, note) {
  if (cond) P++; else F++;
  console.log((cond ? '✅ ' : '❌ ') + name + (note ? '  ' + note : ''));
}

let r;
// ① 浮盈 20%（价12）越过止盈线，但没有回撤（相对高点20是-40%？不对，价12本来就低于高点20）
//    注意：回撤是相对高点算的，价12 距高点20 回撤40% → 会触发回撤！改用低点场景
r = run('① 浮盈20%（价12，未回撤，高点=现价）', 12);
console.log('   期望: 保留固定申报止盈提示；历史形态观察不外发\n');

// 重新造：高点 = 现价（无回撤）
HOLD.items[0].cost = 10;
function runAt(label, price, hi) {
  const v = HD.verdict('000001', { price, pct: 0, name: '测试', mainInflow: 0 }, mkRows(hi), { positionPct: null });
  const types = v.acts.map(a => `${a.type}${a.urgent ? '(urgent)' : ''}${a.once ? '(once)' : ''}${a.quiet ? '(quiet)' : ''}`);
  console.log(`${label}\n  现价 ${price} | 高点 ${hi} | 回撤 ${v.drawdown}% | 等级 ${v.level}\n  建议: ${types.join(' , ') || '无'}`);
  return v;
}
console.log('--- 正确场景：高点就是当前价（回撤 0） ---');
let v1 = runAt('② 浮盈20%（价12，高点12，回撤0）', 12, 12);
const t1 = v1.acts.find(a => a.type === '止盈');
ok('止盈 urgent + once（会推手机，且只推一次）', !!(t1 && t1.urgent && t1.once),
  `urgent=${!!(t1 && t1.urgent)} once=${!!(t1 && t1.once)}`);
ok('无回撤提醒（高点=现价时回撤为 0）', !v1.acts.some(a => a.type.startsWith('回撤')));
ok('卡片等级不标黄（赚钱的票仍是绿的）', v1.level === 'ok', 'level=' + v1.level);

console.log('--- 旧申报阈值与历史形态分别记录，历史高点不能制造第二条止盈 ---');
let v1b = runAt('②b 浮盈23%（价12.3，高点12.7，回撤3.1%）', 12.3, 12.7);
const hasBoth = v1b.acts.some(a => a.type === '止盈') && v1b.acts.some(a => a.type.startsWith('回撤'));
ok('⛔ 历史高点不生成本期回撤止盈；固定申报阈值保留', !hasBoth&&v1b.acts.some(a=>a.type==='止盈'));
ok('历史回落仍保留为形态风险且禁止盲目加仓', v1b.acts.some(a=>a.type==='历史高点回落观察'&&a.blocksAdding===true)&&!v1b.acts.some(a=>a.type==='加仓'));

console.log('--- 历史回落 3%：只观察，不外发 ---');
let v2 = runAt('③ 浮盈23%（价12.3，高点12.7，回撤≈3.1%）', 12.3, 12.7);
const d2 = v2.acts.find(a => a.type === '历史高点回落观察');
ok('历史回落约 3% 仅形态观察，不能冒充持仓利润回撤', !!(d2&&d2.quiet&&d2.canNotify===false&&!d2.urgent&&v2.holdingDrawdownPct===null),
  `quiet=${!!d2?.quiet} canNotify=${d2?.canNotify}`);

console.log('--- 历史回落 5%：依然不能生成自动利润保护 ---');
let v3 = runAt('④ 浮盈14%（价11.4，高点12，回撤5%）', 11.4, 12);
const d3 = v3.acts.find(a => a.type === '历史高点回落观察');
ok('历史回落 5% 保留非通知风险证据，旧记录仍是申报估算', !!(d3&&d3.quiet&&d3.canNotify===false&&d3.blocksAdding&&v3.userConfirmed===false&&v3.recordKind==='legacy-declared-estimate'),
  `basis=${d3?.basis}`);

console.log('--- 亏损时不应提示止盈回撤 ---');
HOLD.items[0].cost = 15;   // 现价低于成本 = 浮亏
let v4 = runAt('⑤ 浮亏（价12，成本15，高点20回撤40%）', 12, 20);
ok('⛔ 申报亏损不生成利润回撤，但原止损事实仍保留', !v4.acts.some(a=>a.type.startsWith('回撤'))&&v4.acts.some(a=>a.type==='止损')&&v4.acts.some(a=>a.type==='历史高点回落观察'));

console.log(`\n结果：${P} 通过 / ${F} 失败`);
process.exit(F ? 1 : 0);
