"""Join current, executed receipts without promoting partial cases to full acceptance.

Run after api-reproduce.sh and functional-reproduce.sh in a fixed source tree.
The original 117 rows and previous evidence are preserved; closure columns are
refreshed only from this run. Source-string matches never establish a pass.
"""
import csv
import gzip
import json
import re
import sys
from collections import Counter
from pathlib import Path

root, receipts = [Path(p).resolve() for p in sys.argv[1:3]]
ledger = root / 'docs/validation/fayo-unified-acceptance-20261202/validation/api-capabilities.tsv'
rows = list(csv.DictReader(ledger.open(), delimiter='\t'))
functional = {r['id']: r for r in csv.DictReader((receipts/'functional-matrix.tsv').open(), delimiter='\t')}
browser = json.loads((receipts/'capability-browser.json').read_text())
assert not browser['pageErrors'] and not browser['externalRequests']
assert browser.get('completed') is True and browser.get('mode') == 'full', 'incomplete/partial browser run cannot be accepted'
by_id = {}
for case in browser['cases']:
    by_id.setdefault(case['id'], []).append(case)
expected_browser = {'ruleComparison','ruleComparison-input-change','strategy36Catalog','scan','ledger','nativeDaily','complete',
                    'historicalPaper','workbook','learnRead','runtimeRead','devicePrune','setup',
                    'holdings.add','holdings.update','holdings.mute','holdings.setlocked','holdings.lock','holdings.removeMany',
                    'source','sourceSave','sourceAll'}
assert set(by_id) == expected_browser
assert all({c['width'] for c in cases} == {390,1366} and len(cases)==2 for cases in by_id.values())
for name in ['api-business.tap.gz', 'api-digest-unit.tap.gz', 'functional-original.tap.gz', 'capability-access.tap.gz']:
    tap = gzip.decompress((receipts/name).read_bytes()).decode()
    assert re.search(r'^# fail 0$', tap, re.M), name
    assert re.search(r'^# skipped 0$', tap, re.M), name
for name in ['api-actions.json', 'api-behavior.json', 'functional-actions.json']:
    assert all(c['passed'] for c in json.loads((receipts/name).read_text())['cases'].values()), name
assert len(rows) == len(functional) == 117
assert {r['original_id'] for r in rows} == set(functional)
current = {r['original_id']: r for r in csv.DictReader((receipts/'api-capabilities.tsv').open(), delimiter='\t')}
extra = ['closure_result_scope', 'closure_result_evidence', 'closure_native_browser',
         'closure_persistence', 'closure_sync', 'closure_status', 'closure_remaining']
for row in rows:
    key = row['original_id']; result = functional[key]
    scope, evidence = result['scope'], result['receipt']
    if key in ('setup', 'devicePrune'):
        scope = 'http'; evidence = 'capability-access.tap.gz / 117/'+key
    assert scope != 'open', key
    row['closure_result_scope'] = 'current-http-or-browser' if scope == 'prior' else scope
    row['closure_result_evidence'] = 'capability-closure/'+evidence
    cases = by_id.get(key, [])
    if cases:
        assert {c['width'] for c in cases} == {390, 1366}
        row['closure_native_browser'] = 'capability-closure/capability-browser.json#'+key+' (390/1366; original HTTP)'
    else:
        refs = [r for r in current[key]['this_run_native_or_service_behavior'].split(',') if r.startswith('api-behavior.json#') or r.startswith('api-digest-native.json#')]
        row['closure_native_browser'] = ','.join('capability-closure/'+r for r in refs) or '尚缺该动作的完整原生页面结果证据；接口拒绝/服务测试不代替前端验收'
    if key.startswith('holdings.') or key in ('setup','devicePrune','sourceSave','releaseUpdate','historicalPaper','workspaceWrite'):
        row['closure_persistence'] = '原文件或原接口读回；仅限所引合成案例，不认证生产数据/跨重启全部路径'
    elif row['method'] == 'GET' or 'preview' in key or key in ('workbook','ruleComparison','scan','ledger','nativeDaily','complete'):
        row['closure_persistence'] = '读取/预览/计算不应据此推定新增持久化；写入保护限所引案例'
    else:
        row['closure_persistence'] = '按所引案例核对；未单独认证该动作所有保存与重启恢复条件'
    row['closure_sync'] = '双客户端自动更新已实测，同一合成会话；非物理设备' if any(c.get('secondClientAutomaticallyUpdated') for c in cases) else '本轮未单独证明该能力所有事件、后台切换和多设备更新条件'
    row['closure_status'] = '有限案例通过；不等于完整业务/生产验收'
    row['closure_remaining'] = result['what_was_verified']+'；其余原验收要求保留，见 CAPABILITY_CLOSURE.md。'
fields = list(rows[0])
with ledger.open('w') as f:
    writer = csv.DictWriter(f, fields, delimiter='\t', lineterminator='\n'); writer.writeheader(); writer.writerows(rows)
summary = {'originalCapabilities':117, 'currentScopedResultEvidence':117,
           'newNativeBrowserIds':len(set(by_id)-{'ruleComparison-input-change'}),
           'newNativeBrowserCases':len(browser['cases']),
           'nativePresentationReceipts':sum(not r['closure_native_browser'].startswith('尚缺') for r in rows),
           'withoutScopedNativePresentationReceipt':sum(r['closure_native_browser'].startswith('尚缺') for r in rows),
           'fullBusinessAcceptanceClaimed':False, 'productionAcceptanceClaimed':False,
           'resultScopes':dict(Counter(r['closure_result_scope'] for r in rows))}
(receipts/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(summary,ensure_ascii=False))
