'use strict';
/*
 * DTL timer enablement preflight (batch40 #16) — READ-ONLY.
 *
 * This script only reads the templates in deploy/dtl-research/ and stats
 * paths the operator explicitly passes. It never installs, enables, starts
 * or removes any cron/systemd unit, never runs the research agent, never
 * reads the private config contents, and never writes anything.
 * Deployment / enabling / rollback remain with the main Codex; see
 * the preflight checklist section in deploy/dtl-research/README.md.
 *
 * Usage (from V6_BO/):
 *   node scripts/dtl-timer-preflight.js [--json]
 *   node scripts/dtl-timer-preflight.js --config <private-config.json> \
 *        --journal-dir <agent-output-or-journal-dir> [--json]
 *
 * Exit codes: 0 = templates structurally sound (placeholder warnings are
 * expected for templates), 2 = a structural check or a supplied path
 * failed. Warnings never fail the run; failures always do.
 */
const fs = require('node:fs');
const path = require('node:path');

const TEMPLATES = [
  'fayo-dtl-research.service.example',
  'fayo-dtl-research.timer.example',
  'fayo-dtl-heartbeat.service.example',
  'fayo-dtl-heartbeat.timer.example',
  'crontab.example',
];

function inspectTemplates({ deployDir, readFile = f => fs.readFileSync(f, 'utf8') } = {}) {
  const checks = [];
  const add = (level, id, message) => checks.push({ level, id, message });
  const texts = {};
  for (const name of TEMPLATES) {
    try { texts[name] = readFile(path.join(deployDir, name)); }
    catch { add('fail', 'template-present:' + name, name + ' is missing or unreadable'); }
  }
  for (const [name, text] of Object.entries(texts)) {
    if (!/TEMPLATE ONLY — NOT DEPLOYED/.test(text)) {
      add('fail', 'not-deployed-marker:' + name, name + ' lost its NOT DEPLOYED marker');
    }
    if (/<[A-Z_]+>/.test(text)) {
      add('warn', 'placeholders:' + name,
        name + ' still contains <PLACEHOLDER> values; the deployer must replace every one before installing (expected for a template)');
    }
    if (!/Asia\/Shanghai/.test(text) && !name.endsWith('.timer.example')) {
      add('fail', 'timezone:' + name, name + ' does not pin Asia/Shanghai');
    }
  }
  const research = texts['fayo-dtl-research.service.example'] || '';
  if (!/factor-research-agent\.js once \S+ --apply/.test(research)) {
    add('fail', 'research-entry', 'research service must run the existing once entry with --apply');
  }
  if (/^\s*Restart\s*=/m.test(research)) {
    add('fail', 'research-no-restart',
      'research service must not auto-restart: failed-stop-and-audit-before-retry needs human audit before --ack-failure');
  }
  for (const name of ['fayo-dtl-research.service.example', 'fayo-dtl-heartbeat.service.example']) {
    const text = texts[name] || '';
    if (!/UMask=0077/.test(text)) add('fail', 'umask:' + name, name + ' must keep UMask=0077');
    if (!/NoNewPrivileges=true/.test(text)) add('fail', 'no-new-privileges:' + name, name + ' must keep NoNewPrivileges=true');
  }
  const heartbeat = texts['fayo-dtl-heartbeat.service.example'] || '';
  if (!/factor-research-agent\.js status \S+/.test(heartbeat) || /--apply/.test(heartbeat.replace(/^#.*$/gm, ''))) {
    add('fail', 'heartbeat-readonly', 'heartbeat must run status without --apply (read-only probe)');
  }
  const researchTimer = texts['fayo-dtl-research.timer.example'] || '';
  if (!/OnCalendar=Mon\.\.Fri 20:51:00/.test(researchTimer) || !/Persistent=true/.test(researchTimer)) {
    add('fail', 'research-timer', 'research timer must keep weekday 20:51 Asia/Shanghai schedule with Persistent=true');
  }
  const heartbeatTimer = texts['fayo-dtl-heartbeat.timer.example'] || '';
  if (!/Persistent=false/.test(heartbeatTimer)) {
    add('fail', 'heartbeat-timer', 'heartbeat timer must keep Persistent=false (a missed probe is not replayed)');
  }
  const cron = texts['crontab.example'] || '';
  if (!/factor-research-agent\.js once \S+ --apply/.test(cron) ||
      !/factor-research-agent\.js status \S+/.test(cron)) {
    add('fail', 'cron-entries', 'crontab template must mirror the same once/status entries');
  }
  add('warn', 'choose-one-scheduler',
    'cron and systemd templates both exist: enable exactly one set, never both for the same job');
  add('warn', 'once-preview-first',
    'before enabling, the deployer manually runs status and a once preview WITHOUT --apply (zero writes) and reads the plan; this script does not run them');
  add('warn', 'rollback-plan',
    'rollback = disable/stop the timers first, keep the private journal for audit, never auto-retry a failed-stop state; see the preflight checklist in deploy/dtl-research/README.md');
  return checks;
}

function modeOf(stat) { return stat.mode & 0o777; }

// Stats only: the private config contents are never read here.
function inspectPaths({ configPath, journalDir, statSync = fs.lstatSync } = {}) {
  const checks = [];
  const add = (level, id, message) => checks.push({ level, id, message });
  // Match the real agent's local path policy. A leaf-only stat would
  // follow symlinks and could approve a different owner original.
  const inspect = filename => {
    if (typeof filename !== 'string' || !path.isAbsolute(filename) || filename.includes('\0')) return null;
    const absolute = path.resolve(filename), root = path.parse(absolute).root;
    let current = root;
    for (const part of absolute.slice(root.length).split(path.sep).filter(Boolean)) {
      current = path.join(current, part);
      const stat = statSync(current);
      if (stat.isSymbolicLink()) return null;
      if (current === absolute) return stat;
      if (!stat.isDirectory()) return null;
    }
    return statSync(root);
  };
  if (configPath !== undefined) {
    let stat = null;
    try { stat = inspect(configPath); } catch { /* handled below */ }
    if (!stat || !stat.isFile()) {
      add('fail', 'config-present', 'private config path is missing or not a file (path not echoed)');
    } else if (modeOf(stat) & 0o077) {
      add('fail', 'config-permissions',
        'private config must not be group/world accessible (want 0600, got 0' + modeOf(stat).toString(8) + ')');
    } else {
      add('pass', 'config-permissions', 'private config exists with owner-only permissions');
    }
    if (!path.isAbsolute(configPath || '')) {
      add('fail', 'config-absolute', 'private config path must be absolute (templates and CLI expect it)');
    }
  }
  if (journalDir !== undefined) {
    let stat = null;
    try { stat = inspect(journalDir); } catch { /* handled below */ }
    if (!stat || !stat.isDirectory()) {
      add('fail', 'journal-present', 'journal/output directory is missing or not a directory (path not echoed)');
    } else if (modeOf(stat) & 0o077) {
      add('fail', 'journal-permissions',
        'journal/output directory must not be group/world accessible (want 0700, got 0' + modeOf(stat).toString(8) + ')');
    } else {
      add('pass', 'journal-permissions', 'journal/output directory exists with owner-only permissions');
    }
    if (configPath && journalDir) {
      const rel = path.relative(path.resolve(journalDir), path.resolve(configPath));
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
        add('fail', 'config-outside-output',
          'private config must not live inside the agent output/journal directory (the CLI rejects the overlap)');
      }
    }
  }
  return checks;
}

function runPreflight(options = {}) {
  const deployDir = options.deployDir || path.resolve(__dirname, '..', 'deploy', 'dtl-research');
  const checks = [
    ...inspectTemplates({ deployDir, readFile: options.readFile }),
    ...inspectPaths(options),
  ];
  const failed = checks.filter(c => c.level === 'fail');
  return { ok: failed.length === 0, deployed: false, checks };
}

function main(argv) {
  const args = {}, seen = new Set();
  for (let i = 0; i < argv.length; i++) {
    const option = argv[i];
    if (!['--json','--config','--journal-dir'].includes(option) || seen.has(option) ||
        option !== '--json' && (typeof argv[i+1] !== 'string' || !argv[i+1] || argv[i+1].startsWith('--'))) {
      console.error('PREFLIGHT FAILED: invalid arguments (nothing was installed, enabled or run)');
      return 2;
    }
    seen.add(option);
    if (option === '--json') args.json = true;
    else args[option === '--config' ? 'configPath' : 'journalDir'] = argv[++i];
  }
  const result = runPreflight(args);
  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const c of result.checks) console.log(c.level.toUpperCase().padEnd(4) + ' [' + c.id + '] ' + c.message);
    console.log(result.ok
      ? 'PREFLIGHT OK (templates only; nothing was installed, enabled or run)'
      : 'PREFLIGHT FAILED (nothing was installed, enabled or run)');
  }
  return result.ok ? 0 : 2;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { inspectTemplates, inspectPaths, runPreflight, TEMPLATES };
