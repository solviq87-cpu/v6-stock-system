'use strict';
// Runs in V6 CI before lookup of reusable evidence. Changes in generic
// modules must be covered even if no path contains a release keyword.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const areas = {
  identity: /auth|permission|identity|principal|credential|signature|signing|access|token|policy|认证|权限|签名/i,
  management: /gateway|guardian|workbuddy|supervis|watchdog|maintenance|网关|维护/i,
  recovery: /backup|restor|recover|rollback|archive|备份|恢复|回滚/i,
  lifecycle: /server|bootstrap|drain|writer|freeze|quiescen|restart|shutdown|停写|重启/i,
  release: /release|deploy|upgrade|\.github\/workflows|scripts\/ci|发布|部署/i
};
function impact(paths) {
  const selected = Object.keys(areas).filter(key => paths.some(p => areas[key].test(p)));
  // Always exercise the whole contract. Path labels aid review only.
  return selected.length ? selected : ['shared dependencies'];
}
// The fixed R2 delivery writes its receipt to /workspace. Hosted CI has
// no such mount. Give its disposable fixture an actual private run directory
// without creating /workspace, changing the signed source or faking mktemp.
function isolatedR2(root, temp) {
  const source = fs.realpathSync(path.join(root,'docs/operations/fayo-gateway-168-baseline-20261216'));
  const tests = 'security-review.delta.test.cjs';
  const wrapper = 'workbuddy-run.sh';
  const sums = fs.readFileSync(path.join(source,'SHA256SUMS'),'utf8').split('\n');
  for (const name of [tests,wrapper,'security-review/fixture.cjs','maintenance.cjs','reference/audit.js',
    'reference/self-upgrade.js','payload/self-upgrade.js','release.json']) {
    const bytes = fs.readFileSync(path.join(source,name));
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (!sums.includes(digest+'  '+name)) throw Error('R2 fixture mismatch: '+name);
    fs.mkdirSync(path.dirname(path.join(temp,name)), {recursive:true});
    fs.writeFileSync(path.join(temp,name), bytes);
  }
  const script = path.join(temp,wrapper);
  const original = fs.readFileSync(script,'utf8');
  const template = 'mktemp -d /workspace/fayo-baseline-run.XXXXXX';
  if (original.split(template).length !== 2) throw Error('R2 receipt template changed');
  fs.writeFileSync(script,original.replace(template,'mktemp -d "$PWD"/fayo-baseline-run.XXXXXX'));
  return path.join(temp,tests);
}
function verify(root, plan) {
  const report = ['### FAYO-RELEASE-COMPAT', '',
    '比较基线 ' + plan.baseSha + ' → ' + plan.sourceSha,
    '影响提示 ' + impact(plan.changed).join(', ') + '。文件名仅辅助审阅，所有路径均执行隔离回归。',
    '签名与权限、连续更新、停写、恢复与中断、回退后读回。生产授权及现场验收另计。'];
  const run = ['--test', '--test-reporter=tap', '--test-concurrency=1',
    'scripts/ci/release-compatibility.test.cjs'];
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-ci-r2-'));
  console.log(report.join('\n'));
  try {
    run.push(isolatedR2(root,temp));
    const tap = execFileSync(process.execPath, run, {
      cwd: root, encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024
    });
    console.log(tap);
    const count = Number(tap.match(/^# tests (\d+)$/m)?.[1]);
    const passed = Number(tap.match(/^# pass (\d+)$/m)?.[1]);
    if (!(count >= 37 && passed === count) || !/^# skipped 0$/m.test(tap) || !/^# todo 0$/m.test(tap))
      throw Error('release compatibility evidence incomplete');
    report.push('隔离回归通过 ' + passed + '/' + count);
  } catch (error) {
    if (error.stdout) console.error(String(error.stdout));
    report.push('发布兼容性回归未通过，禁止合并。');
    throw error;
  } finally {
    fs.rmSync(temp,{recursive:true,force:true});
    if (process.env.GITHUB_STEP_SUMMARY)
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report.join('\n\n') + '\n');
  }
}
module.exports = {impact, verify};
if (require.main === module) verify(path.resolve(__dirname,'../..'), {
  baseSha:'checked-in reference',sourceSha:'local checkout',changed:[]
});
