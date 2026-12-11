#!/usr/bin/env python3
"""Project an existing frozen decision; no strategy, price or outcome evaluation.

Run from repository root through tests/helpers/deny-network-connect.py. Python
standard library only. A changed archive fails closed before writing outputs.
"""
import collections
import datetime
import gzip
import hashlib
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[4]
OUT = pathlib.Path(__file__).resolve().parent
BASE = ROOT / 'docs/validation/fayo-intelligence-quality-20261130/live-intake'
EXPECTED_GZ = '5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8'
EXPECTED_RAW = '2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67'
VERSION = 'dtl80-archived-decisions-projection-v1'


def sha(b):
    return hashlib.sha256(b).hexdigest()


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    packet = (BASE / 'archive/000001.json.gz').read_bytes()
    require(sha(packet) == EXPECTED_GZ, 'compressed archive identity changed')
    with gzip.open(BASE / 'archive/000001.json.gz', 'rb') as stream:
        raw = stream.read(1024 * 1024 + 1)
    require(len(raw) == 220957 and sha(raw) == EXPECTED_RAW, 'raw archive identity changed')
    index = json.loads((BASE / 'ARCHIVE_INDEX.json').read_text())
    original = next(x for x in index['items'] if x['path'] == 'archive/000001.json.gz')
    require(original['sha256'] == EXPECTED_RAW and original['compressedSha256'] == EXPECTED_GZ,
            'archive index identity mismatch')
    archive = json.loads(raw.decode('utf-8', errors='strict'))
    data = archive['data']
    rows = data['conditions']
    counts = lambda rs: {s: sum(r['status'] == s for r in rs) for s in ('pass', 'fail', 'unknown')}
    expected = {'fourteen': (1, 4, 9), 'bazi': (3, 0, 1), 'gpt': (0, 0, 15),
                'python': (0, 0, 1), 'research36': (13, 24, 63)}
    require(len(rows) == 134 and len({r['id'] for r in rows}) == 134, 'condition identity/count changed')
    groups = []
    for system, values in expected.items():
        selected = [r for r in rows if r['system'] == system]
        group = counts(selected)
        require(tuple(group.values()) == values, 'frozen count changed: ' + system)
        groups.append({'system': system, 'rows': len(selected), **group,
                       'coverageOnlyRows': sum(r['coverageOnly'] is True for r in selected),
                       'versions': sorted({r['version'] for r in selected})})
    require({r['system'] for r in rows} == set(expected), 'unexpected condition system')
    families = [{k: s.get(k) for k in ('id', 'label', 'total', 'known', 'verdict',
                                      'nativeVerdict', 'coverageOnly', 'version')}
                for s in data['systems']]
    require(len(families) == 4 and all(s['verdict'] == 'unknown' for s in families),
            'frozen family verdict changed')
    require(all(r['coverageOnly'] for r in rows if r['system'] == 'bazi'), 'bazi coverage boundary changed')
    # Group the original reason EXACTLY, including null; do not infer a new cause.
    reason_counts = collections.Counter((r['system'], r['status'], r['coverageOnly'], r['reason']) for r in rows)
    reasons = [{'system': key[0], 'status': key[1], 'coverageOnly': key[2],
                'reasonExact': key[3], 'rows': n}
               for key, n in sorted(reason_counts.items(), key=lambda x: json.dumps(x[0], ensure_ascii=False))]
    require(sum(r['rows'] for r in reasons) == 134, 'reason grouping lost rows')
    protocol = data['evaluationProtocol']
    require(protocol['specification']['horizons'] == [1, 5, 20, 60], 'legacy protocol changed')
    source = {'archivePath': str((BASE / 'archive/000001.json.gz').relative_to(ROOT)),
              'compressedSha256': EXPECTED_GZ, 'uncompressedSha256': EXPECTED_RAW,
              'originalBytes': len(raw), 'archiveIndexSha256': sha((BASE / 'ARCHIVE_INDEX.json').read_bytes()),
              'runId': archive['hash'], 'inputHash': archive['inputHash'],
              'codeVersion': data['codeVersion'], 'recordedAt': archive['recordedAt'],
              'analysisAsOf': data['asOf'], 'firstKnownBarTimes': sorted({b['knownAt'] for b in data['bars']}),
              'originalSourceReceipts': data['sourceRefs'], 'sourceStatus': data['sourceStatus'],
              'symbol': data['symbol'], 'provider': data['provider'], 'tradeDate': data['tradeDate'],
              'scope': 'one original frozen analysis, not a historical universe or new market experiment',
              'license': 'existing user-authorized local archived public-source research only; continuous/commercial rights not certified',
              'rawResponseCoverage': 'mixed preserved archive/context; all independent supplier response bodies not revalidated',
              'firstKnownPolicy': 'retain original receipt/bar knownAt and decision recordedAt; never backfill historical decision knowledge'}
    maturity = {'state': 'not-evaluable', 'sampleCount': None, 'independentMatureSamplesAvailable': 0,
                'missing': ['complete historical candidate/selection/exclusion universe',
                            'identity-bound independent mature forward labels and preregistered benchmark'],
                'reassessment': 'reuse original freeze/producer journal and naturally mature source-bound outcomes; do not synthesize labels'}
    four_samples = [{'class': name, **maturity} for name in
                    ['选中后表现良好', '选中后表现不佳', '未选中后表现突出', '排除后表现不佳']]
    reuse = {'legacyProtocol': protocol, 'requiredHorizons': [1, 3, 5, 10, 20],
             'sharedHorizonIdentityOnly': [1, 5, 20], 'legacyExtra': [60], 'targetAbsentFromLegacy': [3, 10],
             'migrationOrNewOutcomesPerformed': False,
             'existingEntryPoints': [
                 {'path': 'V6_BO/src/core/pick-producer-freeze.js',
                  'exports': ['captureProducerPublication', 'freezeProducerPublication', 'reviewProducerPublications'],
                  'purpose': 'original publication identity/registration and natural maturity'},
                 {'path': 'V6_BO/src/core/daily-pick-review.js', 'exports': ['readPickReviewResearch'],
                  'field': 'producerStrategyEvaluation', 'purpose': 'existing five-horizon consumer; no call in this projection'},
                 {'path': 'V6_BO/src/core/pick-review-horizons.js', 'horizons': [1, 3, 5, 10, 20]},
                 {'path': 'docs/validation/fayo-intelligence-quality-20261130/producer-evaluation-20261211/README.md',
                  'purpose': 'permanent continuation; old valid evidence reused without re-running'}],
             'blockers': maturity['missing'],
             'warning': 'matching horizon numbers alone does not match entry/exit/identity/benchmark or authorize relabeling'}
    examples = [next(r for r in rows if r['id'] == identifier) for identifier in
                ['fourteen:1', 'fourteen:2', 'fourteen:3', 'bazi:trend', 'gpt:market-context', 'ma_trend:ma5Over10']]
    result = {'schemaVersion': 1, 'methodVersion': VERSION,
              'calculatedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
              'researchOnly': True, 'canTrade': False, 'canNotify': False,
              'strategyOrMarketRecomputed': False, 'source': source,
              'method': {'operation': 'exact archived-row grouping and copying only', 'unit': 'condition row, not security/sample/vote',
                         'parameters': 'fixed archived identity and original statuses; no fitted thresholds',
                         'randomSeed': {'state': 'not-applicable', 'reason': 'no random sampling, training or fitting'},
                         'scriptSha256': sha(pathlib.Path(__file__).read_bytes())},
              'conditionCounts': {'rows': len(rows), **counts(rows)}, 'groups': groups,
              'familyVerdicts': families, 'originalDecisionAssessment': data['decisionAssessment'],
              'exactReasonGroups': reasons, 'exampleRows': examples, 'originalConditionRows': rows,
              'fourSampleClasses': four_samples, 'evaluationContinuation': reuse,
              'limitations': ['17 pass and 28 fail are original condition states, not successful selections or failed signals',
                              '134 correlated/nested condition rows are not independent samples or resonance votes',
                              'bazi coverageOnly and nativeVerdict 回避 do not override formal verdict unknown',
                              'unknown family verdict does not prove legitimate zero selection, scanner failure or correct rejection',
                              'exact null reason remains null; no root-cause inference from status/value',
                              'no current-system performance, market regime, causal or predictive conclusion']}
    labels = ['名称', '目的', '研究对象', '数据来源', '统计期间', '更新时间', '样本范围', '应有样本数',
              '实际样本数', '有效样本数', '排除样本', '缺失数据', '研究方法', '计算口径', '对照基准',
              '公式及版本', '当前结果', '历史分布', '统计不确定性', '支持证据', '反对证据', '适用场景',
              '不适用场景', '风险与限制', '结论', '置信边界', '后续验证', '复用入口', '原始证据', '状态']
    values = [VERSION, '解释原封存判断，避免状态误读', '600000原11/30单次封存分析', source,
              '原判断2026-11-30；基础日线2026-06-05至11-30，未重算', result['calculatedAt'],
              '一份判断；非历史全集', None, {'decisions': 1, 'conditionRows': 134},
              '134行精确复用；独立成熟效果样本可用0', '未删除原条件/失败/未知', maturity['missing'],
              result['method'], '按system/status/coverageOnly/reason原文计数', '原字节/原状态，不评价超额表现',
              data['codeVersion'], result['conditionCounts'], '无新收益或独立样本分布',
              '单次档案；不能估计胜率/不确定性区间', '原hash/版本/状态/原reason',
              result['limitations'], '原29/31/41/52的档案解释与接续', '全市排名/当前诊断/真实交易',
              result['limitations'], '四正式family均unknown；四类效果不可评价',
              '原档身份核对不等于供应商真实性或交易认证', reuse, reuse['existingEntryPoints'], source,
              '原封存解释投影完成；效果评价not-evaluable']
    states = {8: 'missing', 12: 'missing', 18: 'not-applicable', 19: 'sample-insufficient'}
    result['displayContract'] = {'version': 'qs-research-result-contract-v1', 'adaptation': VERSION,
                                 'sourceContract': 'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7613735314',
                                 'fields': [{'field': i, 'name': name, 'state': states.get(i, 'observed'), 'value': value}
                                            for i, (name, value) in enumerate(zip(labels, values), 1)]}
    output = OUT / 'archived-decisions-result.json'
    write_json(output, result)
    md = ['# 原封存决策解释投影（原80条29/31/41/52）', '',
          '这是2026-11-30同一档案当次判断的中文解释复用，不是新的历史市场实验。未调用策略回放、workspaceView或重算市场。', '',
          '| 原条件分组 | 行数 | pass | fail | unknown | coverageOnly行 |',
          '|---|---:|---:|---:|---:|---:|']
    for g in groups:
        md.append('| {system} | {rows} | {pass} | {fail} | {unknown} | {coverageOnlyRows} |'.format(**g))
    md += ['', '合计134行：17 pass、28 fail、89 unknown。这是相关、嵌套条件的原状态，不能当134独立样本或共振票数；17 pass不是选股成功，28 fail不是信号失败。research36是100个子条件，不是100个独立策略。', '',
           '四正式family verdict均为unknown。八字原nativeVerdict为“回避”，但4行均coverageOnly，不能据此升级正式判定。原decisionAssessment为insufficient-evidence/defer，原blockers仍原文保存在JSON；本次不把unknown认证为合法零入选、漏扫或正确拒绝。', '',
           '| 原条件例子 | 原状态 | reason原文 |', '|---|---|---|']
    for r in examples:
        reason = 'null（原档无reason，不推断原因）' if r['reason'] is None else r['reason']
        md.append('| {} | {} | {} |'.format(r['id'], r['status'], reason.replace('|', '\\|')))
    md += ['', '所有reason按原文、system/status/coverageOnly分组保存在JSON的exactReasonGroups，null不补写；originalConditionRows保留134行。上表只解释原档写了什么，不推断缺数根因，也不对当前系统作结论。', '',
           '四类样本（选中后好/差、漏选后突出、排除后差）均not-evaluable，sampleCount=null。缺历史完整候选/选择/排除分母，以及绑定原身份的独立成熟标签与基准；本投影可用独立成熟效果样本0，不是0失败或0正确拒绝。', '',
           '老封存协议版本frozen-paper-evaluation-v1，期限[1,5,20,60]；原80第52要求[1,3,5,10,20]。仅期限数字交集为1/5/20，不能据此迁移样本或认定同口径；旧60保留，3/10不补造。后续沿原pick-producer-freeze的冻结/自然成熟、daily-pick-review.readPickReviewResearch返回producerStrategyEvaluation及pick-review-horizons五期限入口接续。参见[原永久接续说明](../../../../docs/validation/fayo-intelligence-quality-20261130/producer-evaluation-20261211/README.md)。本次未调用这些入口。', '',
           f"原runId `{archive['hash']}`；原codeVersion.commit=null，fingerprint `{data['codeVersion']['fingerprint']}`，不能冒称已知Git提交。原family版本逐项见JSON。原decision asOf={data['asOf']}、recordedAt={archive['recordedAt']}；日线knownAt=1796043917596，其他来源receivedAt逐项原样保留。历史日期不能被回填为首次已知时间。", '',
           f'原压缩SHA `{EXPECTED_GZ}`；解压SHA `{EXPECTED_RAW}`。来源原标记observed-unverified；本地复用原公开研究档案，不认证全部供应商原文、全市覆盖或持续/商业许可。', '',
           '复现：在仓库根运行 `python3 V6_BO/tests/helpers/deny-network-connect.py python3 V6_BO/docs/validation/digital-twin-20261211/archived-decisions.py`。仅Python标准库与既有kernel禁网包装，无随机种子适用、无新参数拟合、无新采集。实际退出、环境和脚本/源/产物SHA见archived-decisions-run-receipt.json；30字段数据合同随结果提供QS/D，正式API/UI仍归原责任线。', '']
    (OUT / 'ARCHIVED_DECISIONS.md').write_text('\n'.join(md), encoding='utf-8')
    print(json.dumps({'operation': VERSION, 'rows': len(rows), 'counts': counts(rows),
                      'familyVerdicts': [s['verdict'] for s in families],
                      'resultSha256': sha(output.read_bytes())}, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, StopIteration, UnicodeError) as exc:
        print('archive projection rejected: ' + str(exc), file=sys.stderr)
        sys.exit(1)
