'use strict';
/*
 * PR preflight gate (batch41). Catches the four recurring verify/visual
 * failure classes BEFORE the heavy jobs run:
 *  1. changed file is pinned by a DTL binding/manifest but no manifest
 *     was updated in the same diff;
 *  2. added/deleted file lands in a directory whose exact file list is
 *     locked by a test (清单锁);
 *  3. a deleted string literal is still referenced elsewhere (incl.
 *     browser-check scripts) — the classic visual-geometry timeout;
 *  4. a removed export still has consumers;
 *  5. public/sw.js content hash is stale (run sw-cache-version --check).
 *
 * Usage: node scripts/ci/preflight.cjs [baseRef]   (default origin/dev)
 * Exit 1 on hard findings, 0 otherwise. Warnings never fail.
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');

function git(args, opts = {}) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
}
function gitOk(args) {
  try { return git(args); } catch { return ''; }
}

// --- pure helpers (unit-tested) -------------------------------------------
function deletedLiterals(diffText) {
  const out = new Set();
  for (const line of diffText.split('\n')) {
    if (!line.startsWith('-') || line.startsWith('---')) continue;
    for (const m of line.matchAll(/'([^'\n]{4,80})'|"([^"\n]{4,80})"|`([^`\n]{4,80})`/g)) {
      const s = m[1] || m[2] || m[3];
      if (/^[\w./-]+$/.test(s) && !s.includes(' ')) continue; // paths/ids: noisy
      out.add(s);
    }
  }
  return [...out];
}
function removedExports(diffText) {
  const out = new Set();
  for (const line of diffText.split('\n')) {
    if (!line.startsWith('-') || line.startsWith('---')) continue;
    const m = /exports\.([A-Za-z_$][\w$]*)\s*=/.exec(line)
      || /module\.exports\s*=\s*\{([^}]*)\}/.exec(line)
      || /export\s+(?:async\s+)?(?:function|const|class)\s+([A-Za-z_$][\w$]*)/.exec(line);
    if (!m) continue;
    for (const name of m[1].split(',').map(s => s.trim().split(':')[0].trim())) {
      if (/^[A-Za-z_$][\w$]*$/.test(name)) out.add(name);
    }
  }
  return [...out];
}
function grepRepo(needle, { fixed = true } = {}) {
  const args = ['grep', '-l', ...(fixed ? ['-F'] : []), '-e', needle, '--', '.', ':!node_modules'];
  return gitOk(args).split('\n').filter(Boolean);
}

// --- checks ----------------------------------------------------------------
function main() {
  const base = process.argv[2] || process.env.PREFLIGHT_BASE || 'origin/dev';
  const baseRef = gitOk(['rev-parse','--verify','-q',base+'^{commit}']).trim() ? base : 'HEAD^';
  const range = `${baseRef}...HEAD`;
  const nameStatus = gitOk(['diff', '--name-status', range]).trim().split('\n').filter(Boolean);
  const changed = nameStatus.map(l => { const [st, ...p] = l.split('\t'); return { st, file: p[p.length - 1] }; });
  const diffText = gitOk(['diff', range]);
  const hard = [], warn = [];
  if (!changed.length) { console.log('preflight: empty diff, nothing to check'); return 0; }
  console.log(`preflight: ${changed.length} changed file(s) vs ${baseRef}`);

  // 1. binding/manifest pins
  const manifestChanged = changed.some(c => /manifest|acceptance-80/.test(c.file));
  for (const c of changed) {
    if (c.st === 'A' || /manifest|acceptance-80|\.test\.|browser-check/.test(c.file)) continue;
    const baseName = path.basename(c.file);
    const pins = grepRepo(baseName).filter(f => /manifest.*\.json$|acceptance-80\.json$/.test(f) && !/archive\/|cancelled-evidence/.test(f));
    if (pins.length && !manifestChanged) {
      hard.push(`binding: ${c.file} is pinned in ${pins.join(', ')} but no manifest/acceptance-80 changed in this diff`);
    } else if (pins.length) {
      warn.push(`binding: ${c.file} pinned in ${pins.join(', ')} — manifest updated, verify history registration`);
    }
  }

  // 2. 清单锁: added/deleted file in a directory referenced by a test list lock
  for (const c of changed) {
    if (c.st !== 'A' && c.st !== 'D') continue;
    const dir = path.dirname(c.file);
    const locks = grepRepo(dir).filter(f => /tests?\//.test(f) && f !== c.file);
    for (const t of locks) {
      const src = fs.existsSync(path.join(ROOT, t)) ? fs.readFileSync(path.join(ROOT, t), 'utf8') : '';
      if (/readdir|deepEqual|deepStrictEqual/.test(src)) {
        warn.push(`清单锁?: ${c.st} ${c.file} — ${t} references ${dir} with a list assertion; confirm exact-list locks updated`);
      }
    }
  }

  // 3. deleted literals still referenced
  const changedSet = new Set(changed.map(c => c.file));
  for (const lit of deletedLiterals(diffText)) {
    const refs = grepRepo(lit).filter(f => !changedSet.has(f));
    if (refs.length) hard.push(`deleted literal still referenced: ${JSON.stringify(lit)} in ${refs.join(', ')}`);
  }

  // 4. removed exports still consumed
  for (const name of removedExports(diffText)) {
    const refs = grepRepo(name).filter(f => !changedSet.has(f));
    if (refs.length) warn.push(`removed export ${name} still mentioned in ${refs.slice(0, 5).join(', ')} — confirm consumers migrated`);
  }

  // 5. sw.js hash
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
module.exports = { deletedLiterals, removedExports };
