// 守门：所有者设备登记和清理，不读取部署环境凭据。
const fs = require('fs');
const SV = fs.readFileSync('server.js', 'utf8');
let passed = 0, failed = 0;
function ok(cond, msg) { if (cond) { passed++; } else { failed++; console.log('FAIL:', msg); } }

ok(SV.includes('const bag = accessSecret;')&&!SV.includes('accessSecret.view'),
  '签发设备只写所有者登记表');
ok(/if \(v && v\.fp === fp\)/.test(SV), '② 同 fp 去重逻辑存在');
// ⛔ #291：同 fp 重签的 revoked 词条现在还带 graceUntil（24 小时宽限，旧标签页不当场掉线）。
//    断言钉语义（写了 revoked + 带宽限 + 宽限是常量 DEVICE_GRACE_MS），不钉死 reason 整句文案。
ok(/if \(!_rev\[k\]\) _rev\[k\] = .*reason: '同一设备\(fp\)重新签发.*graceUntil: Date\.now\(\) \+ DEVICE_GRACE_MS/.test(SV),
  '③ 去重时写 revoked（带宽限）');

// ② hz 轮新增：有 fp 设备登录后清除同 role 下无 fp 的 restored 占位
ok(/有fp设备登录后清除旧占位/.test(SV), '④ 无 fp 占位清理注释存在');
ok(/if \(v && v\.restored && !v\.fp\)/.test(SV), '⑤ 无 fp restored 占位清理逻辑存在');

ok(SV.includes("record?.role !== 'edit'"),'会话依赖已登记所有者设备');
ok(!SV.includes("function viewStore("),'只读身份存储不参与鉴权');
ok(SV.includes("const rev = _revokedBag()"),'保留原撤销记录');
const required = require('./src/core/maintenance-fingerprints');
ok(required.includes('FPUB_SYNC02') && required.includes('FPUBLISH01'),'同步与发布保留指纹存在');
// ⑦ 启动时自动清理 compactDeviceRegistry 存在且挂到启动链
ok(/function compactDeviceRegistry\(\)/.test(SV), '⑬ compactDeviceRegistry 函数存在');
ok(/compactDeviceRegistry\(\); .*hz 轮：启动时自动清理/.test(SV), '⑭ 启动链调用 compactDeviceRegistry');
ok(SV.includes("const SYSTEM_FP = new Set(require('./src/core/maintenance-fingerprints'))"),'引用统一维护指纹名录');
ok(SV.includes('function cleanBag(bag)'),'所有者设备清理函数存在');
ok(SV.includes("kind === 'isolated-fixture'")||SV.includes("kind==='isolated-fixture'"),'只清理显式标识的隔离测试设备');
ok(/byFp\[v\.fp\] !== k/.test(SV), '⑱ 同 fp 去重逻辑存在');

console.log(`${passed} 通过 / ${failed} 失败`);
process.exit(failed ? 1 : 0);
