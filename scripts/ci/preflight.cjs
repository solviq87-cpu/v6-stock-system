'use strict';
/*
 * Deterministic PR preflight (batch41 PR2). Only exact, non-heuristic checks:
 *  1. a changed file whose BASE-version sha256 is pinned verbatim in a DTL
 *     binding manifest / acceptance-80.json, while no manifest changed in
 *     the same diff -> FAIL (the #1110 verify failure class). Basename-only
 *     matching is NOT used: it false-positives on mere mentions.
 *  2. public/sw.js precache content hash stale -> FAIL (the #1118 class),
 *     via the existing sw-cache-version --check.
 * The heuristic checks from closed #1119 (list-lock guessing, deleted-literal
 * and removed-export scanning) are deliberately NOT restored: they produced
 * unreliable findings. Run locally before pushing; not a required CI gate.
 *
 * Usage: node scripts/ci/preflight.cjs [baseRef]   (default origin/dev)
 */
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..', '..');
function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}
function gitOk(args) { try { return git(args); } catch { return ''; } }
function isManifest(file) { return /manifest.*\.json$|acceptance-80\.json$/.test(file) && !/archive\/|cancelled-evidence/.test(file); }
function bindingFindings(changed, pinsFor) {
  const manifestChanged = changed.some(c => /manifest|acceptance-80/.test(c.file));
  const hard = [], warn = [];
  for (const c of changed) {
    if (c.st === 'A' || /manifest|acceptance-80|\.test\.|browser-check/.test(c.file)) continue;
    const pins = pinsFor(c.file).filter(isManifest);
    if (!pins.length) continue;
    if (!manifestChanged) hard.push(`binding: ${c.file} is pinned in ${pins.join(', ')} but no manifest/acceptance-80 changed in this diff`);
    else warn.push(`binding: ${c.file} pinned in ${pins.join(', ')} — manifest updated, verify history registration`);
  }
  return { hard, warn };
}
function main() {
  const base = process.argv[2] || process.env.PREFLIGHT_BASE || 'origin/dev';
  const baseRef = gitOk(['rev-parse', '--verify', '-q', base + '^{commit}']).trim() ? base : 'HEAD^';
  const changed = gitOk(['diff', '--name-status', `${baseRef}...HEAD`]).trim().split('\n').filter(Boolean)
    .map(l => { const [st, ...p] = l.split('\t'); return { st, file: p[p.length - 1] }; });
  console.log(`preflight: ${changed.length} changed file(s) vs ${baseRef}`);
  const crypto = require('node:crypto');
  const pinsFor = file => {
    let baseBytes;
    try { baseBytes = execFileSync('git', ['show', `${baseRef}:${file}`], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }); }
    catch { return []; }
    const sha = crypto.createHash('sha256').update(baseBytes).digest('hex');
    return gitOk(['grep', '-l', '-F', '-e', sha, '--', '*manifest*.json', '*acceptance-80.json']).split('\n').filter(Boolean);
  };
  const { hard, warn } = bindingFindings(changed, pinsFor);
  try {
    execFileSync('node', ['scripts/sw-cache-version.js', '--check'], { cwd: path.join(ROOT, 'V6_BO'), encoding: 'utf8' });
    console.log('preflight: sw.js hash ok');
  } catch (e) {
    hard.push(`sw.js hash stale: run (cd V6_BO && node scripts/sw-cache-version.js --write). ${(e.stdout || '') + (e.stderr || '')}`.trim());
  }
  for (const w of warn) console.log('WARN ' + w);
  for (const h of hard) console.log('FAIL ' + h);
  console.log(`preflight: ${hard.length} hard, ${warn.length} warning(s)`);
  return hard.length ? 1 : 0;
}
if (require.main === module) process.exit(main());
module.exports = { bindingFindings, isManifest };
