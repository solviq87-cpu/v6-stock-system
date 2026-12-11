#!/usr/bin/env python3
"""原DTL01静态能力投影：只读Git/原证据，不运行业务、JS或网络。"""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
DATA = HERE / 'capability-twin-map.json'
DOC = HERE / 'capability-twin-map.md'
CAP = 'docs/research/fayo-capability-fusion-20261211/'
NAMES = ['行情', '市场分析', '板块', '资金', '技术形态', '策略', '评分', '风险', '机会池', '通知', '跟踪', '复盘', '学习']


def sha(b):
    return hashlib.sha256(b).hexdigest()


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT, timeout=20)


def validate(d, passed_lines=None):
    assert d['originalItem'] == 1 and d['capabilityCount'] == 13 and d['originalConditionCount'] == 16
    assert d['fixedSourceCommit'] == '4b70a75e49c3e822c9eebff253c9af66fa0e1e19'
    assert d['canonicalLedger'].endswith('/issues/168')
    assert d['claim'].endswith('#issuecomment-7617679968')
    rows = d['rows']
    assert [(r['id'], r['name']) for r in rows] == [('01.'+chr(98+i), n) for i, n in enumerate(NAMES)]
    original = json.loads((HERE/'acceptance-80.json').read_text())['items'][0]['acceptanceConditions']
    assert [(x['id'], x['requirement']) for x in d['originalConditions']] == [(x['id'], x['requirement']) for x in original]
    assert len(original) == 16
    bindings = {x['id']: x for x in d['sourceBindings']}
    assert len(bindings) == len(d['sourceBindings'])
    bodies = {}
    for k, x in bindings.items():
        assert k == x['commit']+':'+x['path']
        assert re.fullmatch('[0-9a-f]{40}', x['commit']) and '..' not in Path(x['path']).parts
        b = git('show', k)
        assert len(b) == x['bytes'] and sha(b) == x['sha256'], k
        assert git('rev-parse', k).decode().strip() == x['gitBlob'], k
        bodies[k] = b
        # Fixed artifacts are the public existing bytes used here. Old tested implementation
        # bindings are intentionally checked against their own Git snapshot, not current code.
        if x['commit'] == d['fixedSourceCommit'] and x['path'].startswith('V6_BO/docs/validation/digital-twin-20261211/'):
            assert sha((ROOT/x['path']).read_bytes()) == x['sha256'], 'existing artifact changed: '+x['path']
    assert sha(Path(__file__).read_bytes()) == d['checkerSha256'], 'checker source identity'
    upstream = d['upstreamReuse']
    caps = {x['id']: x for x in json.loads(bodies[upstream['capabilities']])}
    relations = list(csv.DictReader(io.StringIO(bodies[upstream['relations']].decode()), delimiter='\t'))
    manifest = json.loads(bodies[upstream['manifest']])
    assert manifest['baseline'] == d['inheritedCapBaseline']
    mf = {CAP+x['path']:x for x in manifest['files']}
    for field in ('capabilities', 'relations', 'provenance', 'reuseTests'):
        b = bindings[upstream[field]]
        assert b['sha256'] == mf[b['path']]['sha256'] and b['bytes'] == mf[b['path']]['bytes']
    study_ids = {x['id'] for x in d['existingStudyEvidence']}
    ci = d['existingCiEvidence']
    assert ci['testedCommit'] == 'e10ffff165ddfa5db4e9c57930ea8613c149f957' and ci['newTestRuns'] == 0
    assert len(ci['selected']) == 12 and ci['originalTopLevelLines'] == 15319
    ci_ids = {x['id'] for x in ci['selected']}
    assert len(ci_ids) == 12
    for x in ci['selected']:
        assert x['testName'] in bodies[x['testSourceRef']].decode()
        assert re.fullmatch(r'ok \d+ - '+re.escape(x['testName']), x['exactPassedLine'])
        assert int(x['exactPassedLine'].split()[1]) == x['sourceLineNumber']
        b = bindings[x['testSourceRef']]
        assert b['commit'] == ci['testedCommit']
        assert (bodies[x['testSourceRef']] == git('show', d['fixedSourceCommit']+':'+b['path'])) == x['testFileMatchesFixedSource']
        for impl in x['implementationBindings']:
            assert bindings[impl['testedSourceRef']]['commit'] == ci['testedCommit']
            assert bindings[impl['fixedSourceRef']]['commit'] == d['fixedSourceCommit']
            assert (bodies[impl['testedSourceRef']] == bodies[impl['fixedSourceRef']]) == impl['bytesMatch']
    if passed_lines:
        b = Path(passed_lines).read_bytes()
        assert len(b) == ci['originalPassedLinesBytes'] and sha(b) == ci['originalPassedLinesSha256']
        lines = b.decode().splitlines()
        assert len(lines) == ci['originalTopLevelLines']
        for x in ci['selected']:
            assert lines[x['sourceLineNumber']-1] == x['exactPassedLine']
    for x in d['existingStudyEvidence']:
        assert x['sourceRef'] in bindings and x['evidenceType']
        assert x['relatedArtifactRefs'] and all(ref in bindings for ref in x['relatedArtifactRefs'])
    for r in rows:
        assert r['inheritedCapRefs'] and all(x in caps for x in r['inheritedCapRefs'])
        assert r['inheritedCapOwners'] == {x:caps[x]['owner'] for x in r['inheritedCapRefs']}
        assert r['inheritedRelationRowCount'] == sum(x['id'] in r['inheritedCapRefs'] for x in relations)
        for field in ('productionSourceEntries','isolatedEntries'):
            assert r[field]
            for e in r[field]:
                lines = bodies[e['sourceRef']].decode().splitlines()
                assert e['anchors'] and e['meaning']
                assert all(lines[a['line']-1] == a['text'] and e['symbolOrCall'] in a['text'] for a in e['anchors'])
        assert r['actualSharedReuse'] and r['limitedSimulationOrReconstruction'] and r['historicalDataNeeded'] and r['wiringStatus']
        assert r['currentIsolationActualEvidenceRefs'] and set(r['currentIsolationActualEvidenceRefs']) <= study_ids|ci_ids
        assert r['productionRuntimeVerifiedByThisMap'] is False and set(r['owner']) == {'DTL','C','A','QS','D','OPS'}
    ids = [r['id'] for r in rows]
    for c in d['originalConditions']:
        assert c['mappingRowRefs'] == (ids if c['id'] in ['01.a','01.o','01.p'] else [c['id']])
        assert c['mappingFieldsComplete'] is True and c['acceptedInOriginalRegistryByThisAttachment'] is False
    a = d['assessment']
    assert a['all16MappingCriteriaDocumented'] is True and a['all13ProductionRuntimeVerified'] is False
    assert a['allSystemReplayVerified'] is False and a['originalRegistryChanged'] is False
    assert all(v == 0 for v in d['actionsThisTask'].values())
    assert d['d06Reuse']['originalItems'] == [2,7,8] and set(d['d06Reuse']['evidenceRefs']) <= ci_ids
    return bindings


def render(d, bindings):
    def src(e):
        b = bindings[e['sourceRef']]
        return '[%s:%s](https://github.com/solviq87-cpu/v6-stock-system/blob/%s/%s#L%s) `%s`' % (Path(b['path']).name,e['anchors'][0]['line'],b['commit'],b['path'],e['anchors'][0]['line'],e['symbolOrCall'])
    def art(ref):
        b = bindings[ref]
        return '[%s](%s)' % (Path(b['path']).name,Path(b['path']).name)
    out = ['# 原01：生产源码与隔离实验能力对应', '',
        '13项原业务能力、16个原条件已逐项列清；此附件复用既有CAP关系和实际证据，没有新建研究系统。**完成的是能力映射材料，当前生产运行与全链历史回放尚未验收。** 原80验收投影未改，由原总表负责人据此签认。', '',
        '唯一总表：[共享#168](%s)；[本次原01认领](%s)。固定源码 `%s`；CAP沿原 `%s`，其词法引用与runtime unknown不升级为运行证明。所有列出的生产接点均为源码观察，本次没有访问生产。'%(d['canonicalLedger'],d['claim'],d['fixedSourceCommit'],d['inheritedCapBaseline']), '',
        '|原条件/能力|生产源码接点|实际隔离入口|已有实际证据|当前对应状态|', '|---|---|---|---|---|']
    for r in d['rows']:
        out.append('|%s %s|%s|%s|%s|%s|'%(r['id'],r['name'],'<br>'.join(src(x) for x in r['productionSourceEntries']),'<br>'.join(src(x) for x in r['isolatedEntries']),'、'.join(r['currentIsolationActualEvidenceRefs']),r['wiringStatus']))
    for r in d['rows']:
        out += ['', '## %s %s'%(r['id'],r['name']), '', '**真实可复用：** '+r['actualSharedReuse'], '', '**有限模拟/重建与未证边界：** '+r['limitedSimulationOrReconstruction'], '', '**所需历史资料：** '+'；'.join(r['historicalDataNeeded'])+'。', '', '既有CAP对应：'+ '、'.join('%s（原owner %s）'%(x,r['inheritedCapOwners'][x]) for x in r['inheritedCapRefs'])+'；复用原关系表%d行，不重新索引。'%r['inheritedRelationRowCount']]
    out += ['', '## 已运行证据如何复用', '', '以下12条原通过行均来自准确e10的既有主CI（[原作业](%s)），本附件没有重跑测试。已绑定原测试源码及列出的相关实现的Git blob/SHA；它们证明原受控断言，不认证全部传递依赖、当前生产运行或真实历史收益。原主通过行共15319条顶层，完整15331含12嵌套的身份沿原回执，本子集不重新签全量。'%d['existingCiEvidence']['run'], '', '|引用|原始通过行|测试源码与当前固定源码一致|相关实现字节相同|', '|---|---|---|---|']
    for c in d['existingCiEvidence']['selected']:
        out.append('|%s|`%s`|%s|%s|'%(c['id'],c['exactPassedLine'],'是' if c['testFileMatchesFixedSource'] else '否','、'.join(Path(bindings[x['testedSourceRef']]['path']).name+('：是' if x['bytesMatch'] else '：否，仅保留旧身份') for x in c['implementationBindings'])))
    out += ['', 'D06旧CI可直接复用于原02/07/08的注册、输入/参数冻结、执行前暂停及显式恢复。其边界：'+d['d06Reuse']['limit'], '', '|既有研究引用|实际证据类型|结果及来源/独立核验回执|', '|---|---|---|']
    for s in d['existingStudyEvidence']:
        out.append('|%s|%s|%s|'%(s['id'],s['evidenceType'],'、'.join(art(x) for x in [s['sourceRef']]+s['relatedArtifactRefs'])))
    out += ['', '形态oracle原验证绑定private运行中间结果，public文件由publication逐字段映射校验；本附件绑定公开派生、publication和原独立回执的原字节，不把它们混作同一个body哈希。原native时点缺口仍在：原C研究owner接续，DTL仅保留反例，不修改策略、参数或生产。', '', '## 原16条件的对应', '', '|原条件|原文|本附件对应|', '|---|---|---|']
    out += ['|%s|%s|%s；映射字段齐，不自动签生产接线|'%(x['id'],x['requirement'],'、'.join(x['mappingRowRefs'])) for x in d['originalConditions']]
    out += ['', '## 责任与核验', '', '原owner沿CAP保留。DTL只做映射及隔离复用；C负责正式接线/发布，A负责真实生产安全/连续性/事故，QS负责统计研究与解释合同，D负责正式界面，OPS负责长期资源/供数。本附件不接管这些业务。', '', d['assessment']['recommendedDisposition'], '', '此批新增市场扫描、业务CLI、测试、网络供数请求、生产操作、真实消息、真实交易与新增费用均为0。只读标准库检查不导入JS、不重跑市场或故障。', '', '```bash', 'python V6_BO/docs/validation/digital-twin-20261211/capability-twin-map.py --check', '# 原下载日志仍在本环境时可额外核12条与原15319行文件一致：', 'python V6_BO/docs/validation/digital-twin-20261211/capability-twin-map.py --check --passed-lines /workspace/scratch/e10-main-passed-lines.txt', '```', '', '检查固定Git源码/原artifact SHA与blob、13项/16条件原文、旧CI精确测试名/行、原CAP关系和中文渲染一致性。`--write`只重建本中文文件；不会执行CAP inventory、业务CLI或测试。校验程序自身SHA保存于JSON。', '', '边界：']
    out += ['- '+x for x in d['limitations']]
    return '\n'.join(out)+'\n'


def main():
    p = argparse.ArgumentParser(description=__doc__)
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument('--check', action='store_true')
    g.add_argument('--write', action='store_true')
    p.add_argument('--passed-lines', type=Path)
    a = p.parse_args()
    d = json.loads(DATA.read_text())
    bindings = validate(d, a.passed_lines)
    md = render(d, bindings)
    if a.write:
        DOC.write_text(md)
    else:
        assert DOC.read_text() == md, 'Chinese projection differs'
    print(json.dumps({'capabilities':13,'originalConditions':16,'gitSourceAndArtifactBindings':len(bindings),'existingCiReferences':12,'newMarketScans':0,'newBusinessRuns':0,'originalRegistryChanged':False,'mode':'write-Chinese-only' if a.write else 'read-only-check','originalPassedLinesRechecked':bool(a.passed_lines)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
