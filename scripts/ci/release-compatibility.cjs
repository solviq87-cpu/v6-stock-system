'use strict';
// Runs in V6 CI before lookup of reusable evidence. Changes in generic
// modules must be covered even if no path contains a release keyword.
const fs = require('node:fs');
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
function verify(root, plan) {
  const report = ['### FAYO-RELEASE-COMPAT', '',
    '比较基线 ' + plan.baseSha + ' → ' + plan.sourceSha,
    '影响提示 ' + impact(plan.changed).join(', ') + '。文件名仅辅助审阅，所有路径均执行隔离回归。',
    '签名与权限、连续更新、停写、恢复与中断、回退后读回。生产授权及现场验收另计。'];
  const run = ['--test', '--test-reporter=tap', '--test-concurrency=1',
    'scripts/ci/release-compatibility.test.cjs',
    'docs/operations/fayo-gateway-168-baseline-20261216/security-review.delta.test.cjs'];
  console.log(report.join('\n'));
  try {
    const tap = execFileSync(process.execPath, run, {
      cwd: root, encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024
    });
    console.log(tap);
    const count = Number(tap.match(/^# tests (\d+)$/m)?.[1]);
    const passed = Number(tap.match(/^# pass (\d+)$/m)?.[1]);
    if (!(count >= 35 && passed === count) || !/^# skipped 0$/m.test(tap) || !/^# todo 0$/m.test(tap))
      throw Error('release compatibility evidence incomplete');
    report.push('隔离回归通过 ' + passed + '/' + count);
  } catch (error) {
    if (error.stdout) console.error(String(error.stdout));
    report.push('发布兼容性回归未通过，禁止合并。');
    throw error;
  } finally {
    if (process.env.GITHUB_STEP_SUMMARY)
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report.join('\n\n') + '\n');
  }
}
module.exports = {impact, verify};
