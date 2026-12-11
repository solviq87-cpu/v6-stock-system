#!/usr/bin/env python3
"""Run exactly four declared child-only ambient-clock scans, or verify saved evidence."""
from pathlib import Path
import argparse
import datetime
import hashlib
import gzip
import json
import os
import resource
import signal
import subprocess
import sys
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
BASE = '1c4fc67cb51a6db6768b61515f3dba46c69085e4'
CASES = [('past-utc', '2015-01-01T00:00:00Z', 'UTC'), ('past-shanghai', '2015-01-01T00:00:00Z', 'Asia/Shanghai'),
         ('future-utc', '2035-01-01T00:00:00Z', 'UTC'), ('future-shanghai', '2035-01-01T00:00:00Z', 'Asia/Shanghai')]
WRAPPER = ROOT / 'V6_BO/tests/helpers/deny-network-connect.py'
CHILD = HERE / 'ambient-clock-child.cjs'


def sha(payload):
    return hashlib.sha256(payload).hexdigest()


def identity(path):
    data = path.read_bytes()
    return {'path': path.relative_to(ROOT).as_posix(), 'bytes': len(data), 'sha256': sha(data)}


def store(path, value):
    with path.open('x', encoding='utf-8') as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write('\n')


def source_files():
    # String order matches the reused JS driver; never compare Path-tuple order.
    paths = list((ROOT / 'V6_BO/src').rglob('*')) + list((ROOT / 'V6_BO/strategies').rglob('*'))
    paths += [ROOT / 'V6_BO/myrules.js', ROOT / 'V6_BO/bazi.js']
    return [identity(path) for path in sorted(paths, key=lambda p: p.relative_to(ROOT).as_posix())
            if path.is_file() and path.suffix in ('.js', '.cjs', '.mjs', '.json')]


def child_limits():
    resource.setrlimit(resource.RLIMIT_CPU, (5, 5))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def run_case(run_id, spec):
    id, ambient, tz = spec
    stdout_path, stderr_path = HERE / f'ambient-clock-{run_id}-{id}.stdout.log', HERE / f'ambient-clock-{run_id}-{id}.stderr.log'
    env = dict(os.environ, TZ=tz)
    env.pop('V6_OPTIONAL_RESEARCH_FILE', None)
    command = [sys.executable, str(WRAPPER), 'node', '--max-old-space-size=256', str(CHILD), id]
    start = time.monotonic()
    with stdout_path.open('xb') as stdout, stderr_path.open('xb') as stderr:
        process = subprocess.Popen(command, cwd=ROOT, env=env, stdout=stdout, stderr=stderr,
                                   start_new_session=True, preexec_fn=child_limits)
        timed_out = False
        while True:
            pid, status, usage = os.wait4(process.pid, os.WNOHANG)
            if pid:
                process.returncode = os.waitstatus_to_exitcode(status)
                break
            if time.monotonic() - start >= 10:
                timed_out = True
                os.killpg(process.pid, signal.SIGKILL)
                _, status, usage = os.wait4(process.pid, 0)
                process.returncode = os.waitstatus_to_exitcode(status)
                break
            time.sleep(.01)
    wall = time.monotonic() - start
    parsed, parse_error = None, None
    try:
        parsed = json.loads(stdout_path.read_text(encoding='utf-8'))
    except (ValueError, UnicodeError) as error:
        parse_error = str(error)
    return {'case': id, 'ambientIso': ambient, 'tz': tz, 'command': command, 'exitCode': process.returncode,
            'signal': -process.returncode if process.returncode < 0 else None, 'timedOut': timed_out,
            'elapsedSecondsWholeChild': wall, 'postExitRusage': {'maxRssKiB': usage.ru_maxrss, 'userSeconds': usage.ru_utime, 'systemSeconds': usage.ru_stime},
            'rusageScope': 'os.wait4 exact child after exit, wrapper exec plus Node entire lifetime; not scanner-only memory',
            'stdout': identity(stdout_path), 'stderr': identity(stderr_path), 'parsed': parsed, 'parseError': parse_error,
            'state': 'matched' if process.returncode == 0 and parsed and all(parsed['comparisons'].values()) else 'difference-or-failure-preserved'}


def render(plan, result):
    out = ['# 显式虚拟时间与环境时钟：四个合成小样本', '',
           '接续原DTL03/08/69，[唯一共享#168](' + plan['ledger'] + ')。不是新专项、历史行情或形态研究；未改核心、策略、账户、正式UI及OS/父进程时钟。', '',
           '## 查重与预声明', '',
           '在固定dev1c4fc67c的1673个测试/helper文件中定向查重；原北京时间标签/注入分页时钟与原扫描golden已有，未发现本次“同一显式NOW和输入，跨2015/2035无参Date及UTC/上海时区”的精确四组合。查重范围、5个文字交集及原源码身份保存在plan，不宣称已穷尽一切间接调用。', '',
           '只运行原up-100的4个组合，复用stocksFor/project和真实scanUniverse。显式NOW固定2026-11-04 15:00+08，100只×61根全部合成。旧up100输入、业务投影、counts和独立bar身份是固定预期，未按新输出更新expected；未重跑5000/9000。', '',
           '|组合|ambient Date/Date.now|TZ|真实退出码|对旧golden的输入/投影/counts/bar身份|wholechild秒|退出后RSS KiB|', '|---|---|---|---|---|---|---|']
    for case in result['cases']:
        out.append('|' + '|'.join(str(v) for v in [case['case'], case['ambientIso'], case['tz'], case['exitCode'], case['state'], f"{case['elapsedSecondsWholeChild']:.6f}", case['postExitRusage']['maxRssKiB']]) + '|')
    matched = sum(case['state'] == 'matched' for case in result['cases'])
    out += ['', '实际' + str(matched) + '/4组合与旧golden一致。若有difference-or-failure-preserved，按原始stdout/stderr和比较字段定位，不能改预期迁就结果。', '',
            '## 方法与边界', '',
            '每个child在原kernel禁网及负控制成功后exec Node；256MiB old-space、10秒外层、CPU5秒、core0，删除可选研究文件变量。仅child global Date的无参构造、Date.now与无new调用变为指定ambient；Date.UTC、Date.parse和显式构造保持原语义并实际检查。父时钟与OS不变，真实诊断时间使用保留的NativeDate，耗时使用单调计时。', '',
            '资源来自os.wait4对每个实际child退出后的独立rusage，不借前一子进程累计maxRSS；包含包装器exec及Node完整生命周期，不是scanner单独峰值或整个主机上限。', '',
            '业务比较仅旧输入/投影/counts/bar身份；环境诊断时间、耗时、RSS不作为golden预期。明确列出的两个时区和两个ambient时刻、一个小样本只能证明这个原入口的对应时间参数隔离，不签全系统虚拟时间、盘中/分钟回放、全部时区或真实市场判断。原eligible=0也不是市场合法零机会。', '',
            '全部失败和原始stdout/stderr保留；O_EXCL run-id拒绝覆盖。源码/wrapper/tool/golden摘要、源文件前后身份与每次真实退出在plan/result/receipt保存，不自动重试或添加probe。', '',
            '## 只读核验与接续', '',
            '```sh', 'python3 V6_BO/docs/validation/digital-twin-20261211/ambient-clock.py --check ' + plan['runId'], '```', '',
            '该--check只读取已保存文件与固定Git对象，不运行Node或扫描；新实验仅显式--run-id一个新身份才执行四个声明case。结果不混入市场样本、收益、真实战绩或新形态研究。没有行情采集、真实通知、交易、生产操作或新增费用。', '']
    return '\n'.join(out)


def assert_stdout_matches(raw, parsed):
    assert json.loads(raw) == parsed, 'raw stdout disagrees with stored parsed output'


def check(run_id):
    plan_path, result_path, receipt_path = [HERE / f'ambient-clock-{run_id}-{suffix}.json' for suffix in ['plan', 'result', 'run-receipt']]
    plan, result, receipt = [json.loads(path.read_text(encoding='utf-8')) for path in [plan_path, result_path, receipt_path]]
    for row in receipt['artifacts']:
        path = ROOT / row['path']
        raw = path.read_bytes()
        if path == Path(__file__) and sha(raw) != row['sha256']:
            revision = json.loads((HERE / 'clock-review-revision.json').read_text())['ambientVerifierRevision']
            archived = (HERE / revision['originalGzipFile']).read_bytes()
            original = gzip.decompress(archived)
            assert sha(archived) == revision['originalGzipSha256']
            assert sha(original) == row['sha256'] == revision['originalToolSha256'] and len(original) == row['bytes']
            assert sha(raw) == revision['currentToolSha256']
        else:
            assert sha(raw) == row['sha256'] and len(raw) == row['bytes'], row['path']
    for row in plan['sourceFiles']:
        payload = subprocess.check_output(['git', 'show', BASE + ':' + row['path']], cwd=ROOT)
        assert sha(payload) == row['sha256'] and len(payload) == row['bytes'], row['path']
    assert len(result['cases']) == 4 and [row['case'] for row in result['cases']] == [row[0] for row in CASES]
    golden = json.loads((HERE / 'scan-pressure-baseline-up-100.json').read_text(encoding='utf-8'))
    for row in result['cases']:
        if row['parsed']:
            actual = row['parsed']
            assert actual['case'] == row['case'] and actual['explicitVirtualNow'] == 1793775600000
            assert actual['comparisons']['inputFingerprint'] == (actual['inputFingerprint'] == golden['inputFingerprint'])
            assert actual['comparisons']['projectionFingerprint'] == (actual['projectionFingerprint'] == golden['projectionFingerprint'])
            assert actual['comparisons']['counts'] == (actual['counts'] == golden['counts'])
            assert actual['comparisons']['barIdentity'] == (actual['inputIdentity'] == golden['inputIdentity'])
        retained_stdout = (ROOT / row['stdout']['path']).read_text(encoding='utf-8')
        if row['parsed'] is not None:
            assert_stdout_matches(retained_stdout, row['parsed'])
        else:
            try:
                json.loads(retained_stdout)
            except (ValueError, TypeError):
                pass
            else:
                raise AssertionError('stored parse failure disagrees with valid JSON stdout')
    assert (HERE / f'ambient-clock-{run_id}.md').read_text(encoding='utf-8') == render(plan, result)
    return {'verified': True, 'casesRetained': 4, 'matched': sum(row['state'] == 'matched' for row in result['cases']), 'newScanRunsByThisCheck': 0}


def run(run_id):
    assert subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip() == BASE
    plan_path, result_path, receipt_path = [HERE / f'ambient-clock-{run_id}-{suffix}.json' for suffix in ['plan', 'result', 'run-receipt']]
    all_targets = [plan_path, result_path, receipt_path, HERE / f'ambient-clock-{run_id}.md']
    all_targets += [HERE / f'ambient-clock-{run_id}-{id}.{stream}.log' for id, _, _ in CASES for stream in ['stdout', 'stderr']]
    assert not any(path.exists() for path in all_targets), 'run-id already has evidence; no overwrite/retry'
    files = source_files()
    test_inventory = list((ROOT / 'V6_BO/tests').rglob('*.js')) + list((ROOT / 'V6_BO/tests').rglob('*.cjs')) + list((ROOT / 'V6_BO/tests').rglob('*.mjs'))
    intersection = []
    for path in test_inventory:
        text = path.read_text(encoding='utf-8', errors='replace')
        if 'scanUniverse' in text and any(word in text for word in ['Date.now', 'global.Date', 'globalThis.Date', 'extends Date', 'TZ', 'ambient']):
            intersection.append(identity(path))
    plan = {'schemaVersion': 1, 'runId': run_id, 'originalItems': [3, 8, 69], 'sourceCommit': BASE,
            'ledger': 'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7616821358',
            'classification': 'four-synthetic-ambient-clock-method-cases-not-market', 'createdAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'cases': [{'id': id, 'ambientIso': instant, 'tz': tz} for id, instant, tz in CASES],
            'fixed': {'securities': 100, 'barsPerStock': 61, 'virtualNow': 1793775600000, 'source': 'simulated', 'baseline': 'scan-pressure-baseline-up-100.json', 'randomSeed': 'not-applicable; deterministic original fixture'},
            'dedup': {'searchedTestFiles': len(test_inventory), 'intersection': intersection, 'preciseScenarioLocated': False,
                      'knownReusedControls': ['deterministic-clock-stage4.test.js', 'dtl-scan-golden-replay.test.js', 'feed-scan-backtest.test.js', 'fayo-r-opportunity-decision-clock.test.js'],
                      'limit': 'bounded literal/source review; not a claim of exhaustive indirect-call analysis'},
            'limits': {'heapOldSpaceMiB': 256, 'outerSecondsPerCase': 10, 'cpuSecondsPerCase': 5, 'coreBytes': 0},
            'sourceFiles': files, 'sourceFileCount': len(files), 'boundToolsAndGolden': [identity(path) for path in [Path(__file__), CHILD, WRAPPER, HERE / 'scan-pressure.cjs', HERE / 'scan-pressure-baseline-up-100.json']],
            'toolsUncommittedAtExecution': True, 'parentAmbientDateNotModified': True, 'osClockNotModified': True,
            'canTrade': False, 'canNotify': False, 'productionChanged': False}
    store(plan_path, plan)  # predeclare before any child execution
    cases = [run_case(run_id, spec) for spec in CASES]
    stable = files == source_files()
    result = {'schemaVersion': 1, 'runId': run_id, 'classification': plan['classification'], 'cases': cases,
              'sourceFilesUnchanged': stable, 'noAutomaticRetry': True, 'scanRuns': 4, 'marketResearchRuns': 0,
              'canTrade': False, 'canNotify': False, 'productionChanged': False}
    store(result_path, result)
    doc = HERE / f'ambient-clock-{run_id}.md'
    with doc.open('x', encoding='utf-8') as stream:
        stream.write(render(plan, result))
    artifacts = [identity(path) for path in [plan_path, result_path, doc, Path(__file__), CHILD, WRAPPER, HERE / 'scan-pressure.cjs', HERE / 'scan-pressure-baseline-up-100.json']]
    artifacts += [row[stream] for row in cases for stream in ['stdout', 'stderr']]
    receipt = {'schemaVersion': 1, 'operation': 'exactly-four-ambient-clock-child-scans', 'sourceCommit': BASE,
               'network': 'each child original kernel seccomp deny-network-connect before Node exec, negative control required',
               'resourceMeasurement': 'exact os.wait4 child rusage after exit, not cumulative RUSAGE_CHILDREN',
               'artifacts': artifacts, 'sourceFilesUnchanged': stable, 'canTrade': False, 'canNotify': False, 'productionChanged': False}
    store(receipt_path, receipt)
    print(json.dumps({'scanRuns': 4, 'matched': sum(row['state'] == 'matched' for row in cases), 'sourceUnchanged': stable, 'runId': run_id}, ensure_ascii=False))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--run-id')
    mode.add_argument('--check')
    args = parser.parse_args()
    run_id = args.run_id or args.check
    assert run_id and len(run_id) <= 40 and all(c.isascii() and (c.isalnum() or c == '-') for c in run_id)
    if args.check:
        print(json.dumps(check(run_id), ensure_ascii=False))
    else:
        run(run_id)
