"""#168 C03, POOL10 and read-authority regression. Node 22, full local history.

An exit code of zero certifies the comparison and current receipt tests.
It never means that unsuccessful legacy assertions passed on the new build.
All fixtures are offline. No owner data, services or notifications are used.
"""
import csv
from hashlib import sha256
import io
import json
from pathlib import Path
import re
import subprocess
import tarfile
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[4]
CURRENT = ROOT / 'V6_BO'
HANDOFF = 'docs/validation/fayo-muse-handoff-20261215/integration/'
REGISTER = 'e0551c85c6bb776235d6b683d6222e15e363394b'
EXPANDED = '07a761db33a72e1937690a2a6de3f9fc6d3d18c5'
FILES = ['test/muse-' + stem + '.test.mjs' for stem in (
    '12-closure116', '12-public-supply103', 'card-evidence-display', 'card-evidence',
    'card-wiring-tiers', 'central6-p3bc29-card-gap', 'p1a43-extract')]
CURRENT_TESTS = ['tests/fayo-1151-' + stem + '.test.mjs' for stem in (
    'card-read-scope', 'p1a-scan-supply', 'p1a43-pool-sources')]
# The six card files predate the tightening of read authority. The final
# version of the independent 9-case extractor file is replayed from 31d.
HISTORY = (
    ('88b1a0a011ea372029c7bd00ef5b72def1b72ee9', 6, False, 0),
    ('37e59195cc29c165b2024af8246fb699598bfc8b', 6, True, 0),
    ('31d5adaf82bd3532858128062ee3e64e5dc90465', 7, True, 1),
    ('462901e887f558f96fd14da6eefc3026f1ea97f3', 7, True, 3),
)


def require(ok, info):
    if not ok:
        raise RuntimeError(info)


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def compare_register():
    def source(name, ref):
        path = HANDOFF + name + '.csv'
        return git('show', ref + ':' + path) if ref else (ROOT / path).read_bytes()

    def rows(name, ref):
        return list(csv.DictReader(io.StringIO(source(name, ref).decode('utf-8-sig'))))

    def cards(ref):
        records = rows('cards', ref)
        require(len(records) == 40, 'Card rows differ from handoff')
        return [(r['卡片'], r['名称'], [s.strip() for s in r['对应路由'].split('、')
                                    if s.strip().startswith('/api/')]) for r in records]

    js = ("import {CARD_REGISTRY as cards,FIELD_BINDINGS as fields} "
          "from './public/nova/muse-wiring-registry.mjs';console.log(JSON.stringify({cards,fields}))")
    data = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', js], cwd=CURRENT))
    old = cards(REGISTER)
    require(old == [(r['id'], r['name'], r['routes']) for r in data['cards']], 'Original routes differ')
    require(source('fields', REGISTER) == source('fields', None), 'Historical field contract changed')
    expected = [[r[k] for k in ('方法', '路径', '字段', '类型或约定', '权限')] for r in rows('fields', REGISTER)]
    actual = [[r[k] for k in ('method', 'path', 'field', 'type', 'permission')] for r in data['fields']]
    require(expected == actual and len(actual) == 268, 'Field type, permission or identity mismatch')
    later = cards(EXPANDED)
    require(later == cards(None), 'Recheck the changed route inventory')
    require([(k, '机会池（22池）' if k == 'C03' else name) for k, name, _ in old] ==
            [r[:2] for r in later], 'Card identity drift')
    require(old[2][:2] == ('C03', '机会池（七池）'), 'Original C03 identity changed')
    unique = {path for _, _, paths in old for path in paths}
    require(len(unique) == 105 and sum(len(v[2]) for v in old) == 126, 'Original route census')
    additions = {}
    for (card, _, routes), (_, _, updated) in zip(old, later):
        require([r for r in updated if r in routes] == routes, 'Original route changed on ' + card)
        delta = [r for r in updated if r not in routes]
        if delta:
            additions[card] = sorted(delta)
    require(additions == {
        'C03': ['/api/steady-up', '/api/trend-scan', '/api/ztpre'], 'C04': ['/api/auction-strong'],
        'C09': ['/api/research/risk-center'], 'C37': ['/api/review-digest'], 'C38': ['/api/abnormal-move']
    }, 'Expanded routes may not silently change the original denominator')
    return {'cards': len(old), 'fields': len(actual), 'originalRoutes': len(unique),
            'laterRoutesOutsideOriginalRegister': additions}


def expected_failures(retired, gap):
    failures = {}
    if retired:
        failures.update({'evidence-display: 40': ('4', '0'), 'card-evidence: 40': ('297', '293'),
                         'tiers: 40': ('297', '293'), '40卡 gap+evidence+tier': ('4', '0')})
    if gap:
        for name, base in [('D1 ready5', 94), ('C1 missing103', 108), ('C2 公开14', 94), ('C3 源失败', 98)]:
            failures[name] = (str(base), str(base + gap))
    if gap == 3:
        failures.update({'complex22 all dispatch': ("'ready'", "'missing'"),
                         'C03 seven pools via': ('7', '~'),
                         'candidate/core adapters': ("'ready'", "'missing'")})
    return failures


def run(directory, names, size, expected):
    proc = subprocess.run(['node', '--experimental-test-isolation=none', '--test',
                           '--test-reporter=tap', *names], cwd=directory, capture_output=True,
                          encoding='utf-8', timeout=120)
    cases = list(re.finditer(r'^(ok|not ok) \d+ - (.+)$', proc.stdout, re.M))
    require(len(cases) == size and len({m[2] for m in cases}) == size, 'Missing or duplicate cases')
    failed = {}
    for match in cases:
        if match[1] == 'ok':
            continue
        title = match[2]
        key = next((k for k in expected if title.startswith(k)), None)
        require(key is not None and key not in failed, 'Unexpected failure ' + title)
        detail = proc.stdout[match.end():].split('\n  ...', 1)[0]
        require("code: 'ERR_ASSERTION'" in detail, 'Runtime error in ' + title)
        for field, value in zip(('expected', 'actual'), expected[key]):
            require(re.search(rf'^  {field}:(?: {re.escape(value)}$|\n(?:    .+\n)*?    missing: {value}$)',
                              detail, re.M), 'Changed ' + field + ' in ' + title)
        failed[key] = title
    require(failed.keys() == expected.keys() and proc.returncode == int(bool(failed)), 'Unexpected outcome')
    for field, value in {'skipped': 0, 'todo': 0, 'cancelled': 0, 'tests': size,
                         'pass': size - len(failed), 'fail': len(failed)}.items():
        require(re.search(rf'^# {field} {value}$', proc.stdout, re.M), 'Incomplete test run')
    return [m[2] for m in cases], {'tests': size, 'passed': size - len(failed),
                                   'failed': len(failed), 'failedTitles': list(failed.values()),
                                   'exitCode': proc.returncode}


def main():
    register = compare_register()
    digests = {name: sha256((CURRENT / name).read_bytes()).hexdigest() for name in FILES}
    history, titles = {}, []
    for ref, count, retired, gap in HISTORY:
        names = FILES[:count]
        archive = git('archive', ref, 'V6_BO/public/nova', 'V6_BO/package.json',
                      *['V6_BO/' + name for name in names])
        with TemporaryDirectory(prefix='c03-cards-') as tmp:
            with tarfile.open(fileobj=io.BytesIO(archive)) as files:
                files.extractall(tmp, filter='data')
            root = Path(tmp) / 'V6_BO'
            for name in names:
                require(sha256((root / name).read_bytes()).hexdigest() == digests[name],
                        'Original assertion bytes differ in ' + name)
            cases, history[ref] = run(root, names, 25 if count == 6 else 34, expected_failures(retired, gap))
        require(cases[:len(titles)] == titles, 'Original test cases changed')
        titles = cases
    observed, old = run(CURRENT, FILES, 34, expected_failures(True, 3))
    require(observed == titles, 'Current legacy selection differs from history')
    _, active = run(CURRENT, CURRENT_TESTS, 13, {})
    print(json.dumps({'register': register, 'originalTestSha256': digests,
                      'originalsByVersion': history, 'originalsOnCurrent': old,
                      'currentReceiptTests': active, 'formallyAcceptedNew': 0},
                     indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
