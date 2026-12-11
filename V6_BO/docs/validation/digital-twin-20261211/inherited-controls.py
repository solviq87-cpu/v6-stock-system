#!/usr/bin/env python3
"""Verify/render reuse of exact existing CI control evidence; never execute JS tests."""
from pathlib import Path
import argparse
import hashlib
import json
import re
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
MANIFEST = HERE / 'inherited-controls.json'
DOC = HERE / 'inherited-controls.md'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def git_bytes(ref, path):
    assert path.startswith('V6_BO/') and '..' not in Path(path).parts
    return subprocess.check_output(['git', 'show', ref + ':' + path], cwd=ROOT)


def names_in_source(path, source):
    names = re.findall(r"test\('([^'\n]+)'", source)
    if path.endswith('/paper-crash-recovery.test.js'):
        names += ['SIGKILL ' + label + ': recovery yields one complete state and retry is idempotent'
                  for label in ['提交前', '写入中', '提交后响应前']]
    if path.endswith('/phase4-paper-session-backup-commit.test.js'):
        names += ['save refuses final primary commit after newly published backup is ' + label
                  for label in ['replaced inode', 'deleted backup', 'changed bytes in the same inode']]
    return names


def verify(data, original_passed_lines):
    assert data['kind'] == 'reuse-existing-controls-not-new-fault-or-market-experiment'
    assert data['canonicalLedger'].endswith('/issues/168')
    assert data['safety']['testsExecutedByThisTask'] == 0
    assert data['safety']['faultsInjectedByThisTask'] == 0
    assert data['safety']['marketComputationsExecutedByThisTask'] == 0
    assert data['safety']['productionChanged'] is False
    assert data['verificationScriptSha256'] == sha(Path(__file__).read_bytes())
    subset_path = HERE / data['logSubset']['path']
    assert subset_path.parent == HERE
    assert sha(subset_path.read_bytes()) == data['logSubset']['sha256']
    subset = json.loads(subset_path.read_text(encoding='utf-8'))
    assert subset['testedCommit'] == data['testedCommit']
    assert subset['sourcePassedLinesSha256'] == data['logSubset']['fullPassedLinesSha256']
    assert subset['sourcePassedLineCount'] == data['ci']['mainTopLevelPassedLines'] == 15319
    assert len(subset['selected']) == len(data['controls']) == data['logSubset']['selectedCount'] == 41
    assert len({row['id'] for row in data['controls']}) == len(data['controls'])
    revision = data['evidenceRevision']
    old_manifest = git_bytes(revision['priorVersionCommit'], revision['priorManifestPath'])
    old_subset = git_bytes(revision['priorVersionCommit'], revision['priorLogSubsetPath'])
    assert sha(old_manifest) == revision['priorManifestSha256']
    assert sha(old_subset) == revision['priorLogSubsetSha256']
    assert data['controls'][:revision['priorControlCount']] == json.loads(old_manifest)['controls']
    assert subset['selected'][:revision['priorControlCount']] == json.loads(old_subset)['selected']
    source_map = {}
    for source in data['sources']:
        payload = git_bytes(data['testedCommit'], source['path'])
        assert len(payload) == source['bytes'] and sha(payload) == source['sha256'], source['path']
        object_id = subprocess.check_output(['git', 'rev-parse', data['testedCommit'] + ':' + source['path']], cwd=ROOT, text=True).strip()
        assert object_id == source['gitBlob']
        source_map[source['path']] = payload.decode('utf-8')
    assert 'tests/*.test.js' in source_map['V6_BO/scripts/run-full-regression.sh']
    original_lines = None
    if original_passed_lines:
        payload = Path(original_passed_lines).read_bytes()
        assert sha(payload) == data['logSubset']['fullPassedLinesSha256']
        original_lines = payload.decode('utf-8').splitlines()
        assert len(original_lines) == 15319
    for control, selected in zip(data['controls'], subset['selected']):
        assert control['id'] == selected['id']
        assert control['newExecution'] is False
        assert control['testPath'] == selected['testPath']
        assert control['testName'] == selected['testName']
        assert control['testName'] in names_in_source(control['testPath'], source_map[control['testPath']])
        assert re.fullmatch(r'ok \d+ - ' + re.escape(control['testName']), selected['exactPassedLine'])
        assert all(path in source_map for path in control['implementationPaths'])
        if original_lines is not None:
            assert original_lines[selected['sourceLineNumber'] - 1] == selected['exactPassedLine']
            assert original_lines.count(selected['exactPassedLine']) == 1
    assert [row['id'] for row in data['originalItems']] == [7, 8, 67, 68, 69, 72, 73]
    ids = {row['id'] for row in data['controls']}
    for row in data['originalItems']:
        assert row['wholeItemAccepted'] is False
        for condition in row['conditions']:
            assert condition['wholeConditionAcceptedByThisProjection'] is False
            assert set(condition['controlRefs']).issubset(ids)
    return original_lines is not None


def render(data):
    ci = data['ci']
    out = ['# 原恢复与故障控制：复用已有准确通过证据', '',
           '接续原DTL 07/08/67/68/69/72/73；不是新专项、新故障演练或市场研究。唯一协调仍为[共享#168](' + data['claim'] + ')，未修改原80项投影、原182/Radar分母、核心或生产。', '',
           '本包复用' + str(len(data['controls'])) + '条既有CI顶层通过行，绑定' + str(len(data['sources'])) + '份准确Git源码；**本次执行测试0、注入故障0、市场计算0**。这些通过行不是新实验数量、市场样本或故障发生预测。', '',
           '## 已有结果从哪里来', '',
           '准确提交：`' + data['testedCommit'] + '`；[原CI运行/作业](' + ci['url'] + ')。原完整日志由父执行线取得并报告15331 pass、fail/cancel/skip均0；其中主全量15319个顶层通过行、另12个嵌套。本包直接核对的是' + str(len(data['controls'])) + '条选中通过行及其源码，不用通过行子集独立证明整份CI完整成功。', '',
           '来源是父执行线已去除GitHub时间前缀的通过行文件，原剩余行内容逐字保存在[inherited-controls-log-subset.json](inherited-controls-log-subset.json)；全15319行文件SHA256：`' + data['logSubset']['fullPassedLinesSha256'] + '`。它不是原6MB日志全文。', '',
           '源码身份及条款映射见[inherited-controls.json](inherited-controls.json)。源码一律以`git show ' + data['testedCommit'] + ':<path>`核对SHA256及Git blob，不借当前分支代码冒已测版本。', '',
           '## 既有控制实际证明什么', '',
           'C保留既有研究账户/日期实现职责，A保留既有恢复与安全复核职责；DTL只消费证据，不接管真实生产修复。这里按AGENTS职责记录责任线，未虚构历史PR作者或新的认领。', '',
           '|控制|既有责任线|原条款条件|源码断言的中文说明|', '|---|---|---|---|']
    for row in data['controls']:
        out.append('|' + '|'.join([row['id'], row['originalOwnerLine'], '、'.join(row['originalConditionRefs']), row['proved'].replace('|', '\\|')]) + '|')
    out += ['', '三阶段SIGKILL确由原测试子进程对自身发送，账户、事务和文件均在临时合成夹具内；本轮没有发送任何信号。其现金8999、事件1条与重试0条等是原断言，不是交易收益。SIGKILL不能解释SIGABRT/OOM，更不能被写成真实生产崩溃根因。', '',
            'EIO来自原fs mock注入；半写来自原临时文件/子进程中断。新增复用的ENOSPC来自既有/dev/full真实内核拒写：原server atomicWrite返回false、可选回执报告ENOSPC，临时原文件original字节不变且tmp清理。不是填满真实磁盘卷，也不自动证明原始信号、所有文件系统或断电恢复。本轮未重跑内核写入。', '',
            '日历跨2026/2027及闭市日期均为synthetic-test-only夹具；时钟倒退/跨午夜来自注入时钟，TZ只在原测试子进程改变。不是未来真实行情、交易所日历认证或生产系统改时。', '',
            '## 原条款逐条件对应与剩余缺口', '']
    for row in data['originalItems']:
        out += ['### ' + row['originalNumber'] + '　' + row['title'], '', row['specificRemainingGap'], '',
                '|原条件|要求|可复用控制|当前边界|', '|---|---|---|---|']
        for condition in row['conditions']:
            out.append('|' + '|'.join([condition['id'], condition['requirement'], '、'.join(condition['controlRefs']) or '本组无直接证明', condition['status']]) + '|')
        out += ['', '本包不签本条任何整条件或整项通过；有效旧成果保留，由原80投影后续按完整证据接续。', '']
    out += ['v2仅增加原68.a的control-41；原40条事实和通过行逐字不变，v1完整保留于提交`' + data['evidenceRevision']['priorVersionCommit'] + '`。本校验同时读取原Git版本核对前40条，补证不伪造新执行。', '', '## 只核身份，不重复演练', '',
            '需要本地Git保留准确e10提交。以下仅使用Python标准库及只读Git命令，不加载Node模块、启动账户、恢复进程或重跑市场：', '',
            '```sh', 'python3 V6_BO/docs/validation/digital-twin-20261211/inherited-controls.py --check', '```', '',
            '如果原15319行文件仍在本机，可用`--source-passed-lines <本机文件>`同时核对其整体SHA及' + str(len(data['controls'])) + '条原行位置。该参数不是必须依赖的临时存档；永久子集和准确CI链接已随本包保存。浅克隆缺Git对象时明确失败，不补造源码。', '',
            '原测试文件已处于原`tests/*.test.js`发现机制且在准确CI通过；本轮没有增加新回归或修改工作流。合成恢复路径可供原72/73复用，不冒真实历史全业务、正常/极端行情或合法零入选全集。', '',
            '## 安全与真实性边界', '']
    out.extend('- ' + value for value in data['limits'])
    out += ['', '保留所有原失败与既有SIGABRT/OOM研究；本包仅提取特定已通过控制，不能用本子集删改或掩盖其他失败。零新增费用，不采集行情、不通知、不交易、不操作生产。', '']
    return '\n'.join(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--write', action='store_true')
    action.add_argument('--check', action='store_true')
    parser.add_argument('--source-passed-lines')
    args = parser.parse_args()
    data = json.loads(MANIFEST.read_text(encoding='utf-8'))
    source_checked = verify(data, args.source_passed_lines)
    expected = render(data)
    if args.write:
        DOC.write_text(expected, encoding='utf-8')
    else:
        assert DOC.read_text(encoding='utf-8') == expected, 'Chinese projection drift'
    print(json.dumps({'verified': True, 'existingPassedLinesReused': len(data['controls']),
                      'boundGitSourceFiles': len(data['sources']), 'originalItemsMapped': 7,
                      'originalPassedLinesIndependentlyChecked': source_checked,
                      'testsExecutedByThisTask': 0, 'faultsInjectedByThisTask': 0,
                      'marketComputationsExecutedByThisTask': 0}, ensure_ascii=False))


if __name__ == '__main__':
    main()
