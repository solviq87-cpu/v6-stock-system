#!/usr/bin/env python3
"""One immutable 9000-symbol measurement; recovery child only after failure.

Only measurement/probe subprocesses are launched. No dependency installation,
acquisition, production interaction, global resource settings, search or retry.
"""
import argparse
import datetime
import hashlib
import json
import os
import pathlib
import re
import resource
import shutil
import signal
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[3]
BASE = 'ff0cf4b33c2ff7279821694e2d90ab623d9d20a6'
NOW = 1793775600000


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def exclusive(path, body):
    with path.open('x', encoding='utf-8') as stream:
        json.dump(body, stream, ensure_ascii=False, indent=2)
        stream.write('\n')


def impl():
    files = [p for directory in ('V6_BO/src', 'V6_BO/strategies')
             for p in (ROOT / directory).rglob('*') if p.is_file() and re.search(r'\.(?:[cm]?js|json)$', p.name)]
    files += [ROOT / 'V6_BO/myrules.js', ROOT / 'V6_BO/bazi.js']
    rows = [{'path': str(p.relative_to(ROOT)), 'sha256': sha(p)} for p in sorted(files)]
    fingerprint = hashlib.sha256(json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
    return {'fingerprint': fingerprint, 'fileCount': len(rows), 'totalBytes': sum(p.stat().st_size for p in files),
            'scannerSha256': sha(ROOT / 'V6_BO/src/strategy/universe-scanner.js'),
            'strategyPackSha256': sha(ROOT / 'V6_BO/strategies/a-share-strategy-pack.json')}


def memory():
    return int(next(line.split()[1] for line in pathlib.Path('/proc/meminfo').read_text().splitlines()
                    if line.startswith('MemAvailable:'))) * 1024


def usage():
    u = resource.getrusage(resource.RUSAGE_CHILDREN)
    return {'userSeconds': u.ru_utime, 'systemSeconds': u.ru_stime, 'maxRssKiB': u.ru_maxrss}


def child_limits():
    resource.setrlimit(resource.RLIMIT_CPU, (30, 30))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def run_case(run_id, case, first_child):
    stdout_path = HERE / f'scan-limit-{run_id}-{case}.stdout.log'
    stderr_path = HERE / f'scan-limit-{run_id}-{case}.stderr.log'
    command = [sys.executable, str(ROOT / 'V6_BO/tests/helpers/deny-network-connect.py'),
               shutil.which('node'), '--max-old-space-size=512', str(HERE / 'scan-limit-child.cjs'), case]
    env = dict(os.environ)
    env.pop('V6_OPTIONAL_RESEARCH_FILE', None)
    before = usage()
    start = time.monotonic()
    timed_out = False
    with stdout_path.open('xb') as output, stderr_path.open('xb') as errors:
        process = subprocess.Popen(command, cwd=ROOT, env=env, stdout=output, stderr=errors,
                                   start_new_session=True, preexec_fn=child_limits)
        try:
            exit_code = process.wait(timeout=35)
        except subprocess.TimeoutExpired:
            timed_out = True
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            exit_code = process.wait()
    elapsed = time.monotonic() - start
    after = usage()
    events, parse_errors = [], []
    for line in stdout_path.read_text(errors='backslashreplace').splitlines():
        if line.strip():
            try:
                events.append(json.loads(line))
            except json.JSONDecodeError as error:
                parse_errors.append({'lineExact': line, 'error': str(error)})
    completed = next((e for e in events if e['stage'] == 'completed'), None)
    return {'case': case, 'state': 'completed' if exit_code == 0 and completed and not timed_out and not parse_errors else 'failed-preserved',
            'exitCode': exit_code, 'signal': signal.Signals(-exit_code).name if exit_code < 0 else None,
            'outerTimedOut': timed_out, 'elapsedSecondsWholeChild': elapsed, 'command': command,
            'events': events, 'stdoutParseErrors': parse_errors, 'lastObservedStage': events[-1]['stage'] if events else None,
            'stdout': {'path': stdout_path.name, 'bytes': stdout_path.stat().st_size, 'sha256': sha(stdout_path)},
            'stderr': {'path': stderr_path.name, 'bytes': stderr_path.stat().st_size, 'sha256': sha(stderr_path),
                       'preservation': 'complete child bytes, no truncation; no environment/config contents logged'},
            'rusageChildrenBefore': before, 'rusageChildrenAfterExit': after,
            'cpuDeltaSeconds': {'user': after['userSeconds']-before['userSeconds'], 'system': after['systemSeconds']-before['systemSeconds']},
            'maxRssKiBWholeChildAtExit': after['maxRssKiB'] if first_child else None,
            'measurementScope': 'Linux RUSAGE_CHILDREN after wait: wrapper exec + Node construction/hash/scan/project/final output, full child lifetime; not scanner-only RSS. CPU is counter delta. Recovery maxRSS is cumulative and not separately attributable.'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--run-id', required=True)
    args = parser.parse_args()
    if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9-]{0,39}', args.run_id):
        parser.error('unique alphanumeric/hyphen run-id required')
    before_impl = impl()
    protected = ['scan-pressure.cjs', 'scan-pressure-baseline-summary.json',
                 'scan-pressure-baseline-up-100.json', 'scan-pressure-baseline-up-5000.json',
                 'scan-pressure-baseline-down-5000.json']
    before_evidence = {name: sha(HERE / name) for name in protected}
    source_files = ['scan-limit.py', 'scan-limit-child.cjs']
    plan = {'schemaVersion': 1, 'methodVersion': 'dtl80-single-load-bound-v1', 'baselineCommit': BASE,
            'ledger': 'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7615855583',
            'createdAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'case': {'direction': 'up', 'n': 9000, 'barsPerStock': 61, 'symbols': '600000..608999; all synthetic identifiers',
                     'source': 'simulated', 'now': NOW, 'requireReal': False},
            'limits': {'v8OldSpaceMiB': 512, 'outerSeconds': 35, 'cpuSecondsSoftAndHard': 30, 'coreBytes': 0,
                       'minimumMemAvailableBytes': 2*1024**3},
            'MemAvailableBytesBefore': memory(), 'implementationBefore': before_impl,
            'protectedEvidenceBefore': before_evidence, 'driverHashes': {f: sha(HERE / f) for f in source_files},
            'existingKernelWrapperSha256': sha(ROOT / 'V6_BO/tests/helpers/deny-network-connect.py'),
            'network': 'existing seccomp kernel wrapper and its negative control before Node exec; optional research file unset',
            'recoveryPolicy': 'only if 9000 fails, one up100 child; never retry 9000 or rerun the original eight cases',
            'seed': {'state': 'not-applicable', 'reason': 'original deterministic stocksFor fixture; no fitting/random draws'},
            'environment': {'python': sys.version, 'uname': list(os.uname()), 'nodeExecutable': shutil.which('node')},
            'canTrade': False, 'canNotify': False, 'productionChanged': False}
    # Claim the run before launching; all outputs are exclusive-create, never overwrite.
    exclusive(HERE / f'scan-limit-{args.run_id}-plan.json', plan)
    if plan['MemAvailableBytesBefore'] < plan['limits']['minimumMemAvailableBytes']:
        result = {'state': 'not-run-resource-condition', 'cases': [], 'reason': 'MemAvailable below 2GiB'}
    else:
        first = run_case(args.run_id, 'up-9000', True)
        cases = [first]
        recovery = {'state': 'not-applicable', 'reason': '9000 completed; no extra child permitted'}
        if first['state'] != 'completed':
            probe = run_case(args.run_id, 'recovery-up-100', False)
            cases.append(probe)
            old = json.loads((HERE / 'scan-pressure-baseline-up-100.json').read_text())
            complete = next((e for e in probe['events'] if e['stage'] == 'completed'), {})
            recovery = {'state': 'matched-original-baseline' if probe['state'] == 'completed' and
                        all(complete.get(k) == old[k] for k in ('inputFingerprint', 'projectionFingerprint', 'counts')) else 'failed-or-mismatched-preserved',
                        'expected': {k: old[k] for k in ('inputFingerprint', 'projectionFingerprint')},
                        'observed': {k: complete.get(k) for k in ('inputFingerprint', 'projectionFingerprint')},
                        'meaning': 'a new isolated child can resume the same small input; not crash recovery of a live service/account'}
        result = {'state': first['state'], 'cases': cases, 'recovery': recovery}
    after_impl = impl()
    after_evidence = {name: sha(HERE / name) for name in protected}
    result.update({'schemaVersion': 1, 'runId': args.run_id, 'classification': 'synthetic-scan-only-not-market-or-production',
                   'planPath': f'scan-limit-{args.run_id}-plan.json', 'planSha256': sha(HERE / f'scan-limit-{args.run_id}-plan.json'),
                   'implementationAfter': after_impl, 'implementationUnchanged': before_impl == after_impl,
                   'protectedEvidenceAfter': after_evidence, 'protectedEvidenceUnchanged': before_evidence == after_evidence,
                   'MemAvailableBytesAfter': memory(), 'noAutomaticSearchOrRetry': True})
    target = HERE / f'scan-limit-{args.run_id}-result.json'
    exclusive(target, result)
    print(json.dumps({'state': result['state'], 'result': target.name, 'sha256': sha(target),
                      'implementationUnchanged': result['implementationUnchanged'],
                      'protectedEvidenceUnchanged': result['protectedEvidenceUnchanged']}, ensure_ascii=False))
    return 0 if result['implementationUnchanged'] and result['protectedEvidenceUnchanged'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
