"""Join the original browser's 128 missing positions to one Phoenix read.
Usage: python verify-1149-historical-missing.py MATRIX.json OUTPUT.json
Never count an earlier result toward a later run, change signoffs or replace a missing value.
"""
import argparse
from collections import Counter
import csv
from hashlib import sha256
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2] / 'docs/validation'


def compare(matrix_path):
    sources = {}

    def read(path):
        raw = path.read_bytes()
        sources[path.name] = sha256(raw).hexdigest()
        return json.loads(raw)

    original = read(ROOT / 'fayo-1149-browser-review.json')
    ledger = read(ROOT / 'fayo-1149-development.json')
    baseline = read(ROOT / 'fayo-1149-matrix218.json')
    candidate = read(matrix_path)
    with (ROOT / 'fayo-168-20261217/items.csv').open(encoding='utf-8-sig') as stream:
        contracts = {r['编号']: r['独立验收对象'] for r in csv.DictReader(stream)}
    assert len(contracts) == len(ledger['tasks']) == 1229
    keys = {}
    for task in ledger['tasks']:
        for card, status in task.get('fields', {}).items():
            route, field = contracts[task['id']].split(' GET ', 1)[1].split(' ', 1)
            key = card, route, field
            assert key not in keys
            keys[key] = (task['id'], status)
    assert len(keys) == 297

    def positions(run):
        result = {(card, route, field): state for card, route, field, state in run['fields']}
        assert len(run['fields']) == 297 and result.keys() == keys.keys()
        assert run['cards'] == 40 and len(run['routes']) == 68 and run['pushCalls'] == 0
        assert sum(status == 'ok' for status in result.values()) == run['totals']['exactFields']
        return result

    prior, current = positions(baseline), positions(candidate)
    assert candidate['routes'].keys() == baseline['routes'].keys()
    assert candidate['scope'] == 'isolated-original-browser-archive' and candidate['live'] is False
    assert len(original['cards']) == 40
    rows = []
    for i, card in enumerate(original['cards'], 1):
        cid = card[0][:3]
        assert cid == f'C{i:02}'
        for line in card[1:]:
            parts = line.split(' · ')
            if len(parts) != 3 or parts[-1] != 'missing':
                continue
            key = cid, parts[0], parts[1]
            number, cumulative = keys[key]
            rows.append(dict(card=cid, route=parts[0], field=parts[1], id=number,
                             original='missing', priorCumulative=cumulative, matrix218=prior[key],
                             candidate=current[key]))
    assert len(rows) == len({(r['card'], r['route'], r['field']) for r in rows}) == 128
    counts = {k: dict(Counter(row[k] for row in rows)) for k in ('priorCumulative', 'matrix218', 'candidate')}
    return dict(scope='Historical browser crosswalk only. No live market, physical device or signoff.',
                inputs=sources,
                candidate={k: candidate[k] for k in ('version', 'baseVersion', 'changes', 'day', 'snapshot',
                                                      'archiveReplay', 'totals') if k in candidate},
                sameSnapshot=baseline['snapshot'] == candidate['snapshot'], counts=counts,
                unresolvedIDs=sorted({r['id'] for r in rows if r['candidate'] != 'ok'}),
                rows=rows)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('matrix', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    report = compare(args.matrix)
    with args.output.open('x', encoding='utf8') as out:
        json.dump(report, out, ensure_ascii=False, indent=2)
        out.write('\n')
    print(report['counts'])
