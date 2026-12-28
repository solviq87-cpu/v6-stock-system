"""#168 C03 POOL02/04/10/20. Run with Node 22 on PATH from a full checkout.

Replay the seven original files, including all 47 assertions and their archived
HTTP evidence. The current legacy failure count stays visible. The exit status
describes reproducibility of this comparison and the active receipt tests only.
The separate loopback suite is tests/fayo-1151-c03-wash-publication.test.js.
"""
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import io
import json
import re
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[4]
REF = '6b2adaff3a7d23e443736005b6b5898e3f4dd55d'
FILES = ['test/muse-' + stem + '.test.mjs' for stem in (
    '326-wave19-extractor63', 'batch69-radar-p2a', 'batch72-wire07',
    'c03-pool-board', 'c03-receipts', 'closure-batch23a', 'wiring-shell')]
# Original order in test-legacy-31d. Titles identify individual cases even
# when an unrelated test changes the test runner's numeric order.
CASES = dict(zip((7, 10, 11, 12, 13, 18, 20), (
    'W19-2 池分母供数', 'P2A poolBoard元字段透传', 'adaptPoolBoard07保留',
    'C03 keeps delivered rows', 'C03 top-list counts',
    'H6 poolBoard ranked', '22池：state派生')))
CURRENT = ['tests/fayo-1151-c03-published-scopes.test.mjs']


def run(directory, files):
    result = subprocess.run(
        ['node', '--experimental-test-isolation=none', '--test', '--test-reporter=tap', *files],
        cwd=directory, stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding='utf-8', timeout=90)
    cases = re.findall(r'^(ok|not ok) \d+ - (.+)$', result.stdout, re.M)
    failed = [title for state, title in cases if state == 'not ok']
    if not cases or result.returncode != int(bool(failed)):
        raise RuntimeError('Test runner unavailable or output incomplete')
    for field in ('skipped', 'todo', 'cancelled'):
        if not re.search(rf'^# {field} 0$', result.stdout, re.M):
            raise RuntimeError('The full selection did not execute')
    return {'tests': len(cases), 'passed': len(cases) - len(failed), 'failed': len(failed),
            'failedTitles': failed, 'exitCode': result.returncode}


def digests(base):
    return {name: sha256((base / name).read_bytes()).hexdigest() for name in FILES}


def main():
    current = ROOT / 'V6_BO'
    paths = ['V6_BO/src', 'V6_BO/public/nova', 'V6_BO/strategies', 'V6_BO/package.json',
             ':(glob)V6_BO/*.js', *['V6_BO/' + name for name in FILES],
             *[f'docs/validation/fayo-1149-{f}.json' for f in ('momentum200', 'wash185', 'short189')]]
    with TemporaryDirectory(prefix='c03-history-') as tmp:
        archive = subprocess.check_output(['git', 'archive', REF, *paths], cwd=ROOT)
        with tarfile.open(fileobj=io.BytesIO(archive)) as files:
            files.extractall(tmp, filter='data')
        old = Path(tmp) / 'V6_BO'
        hashes = digests(old)
        if hashes != digests(current):
            raise RuntimeError('Historical test bytes differ')
        baseline = run(old, FILES)
    observed = run(current, FILES)
    active = run(current, CURRENT)
    ids = [n for n, prefix in CASES.items() if any(
        title.startswith(prefix) for title in observed['failedTitles'])]
    print(json.dumps({
        'historicalRef': REF, 'testSha256': hashes, 'historical': baseline,
        'currentOriginalTests': observed, 'legacyCaseNumbers': ids,
        'currentPublicationTests': active,
    }, ensure_ascii=False, indent=2))
    if (baseline['tests'] != 47 or baseline['failed'] or observed['tests'] != 47
            or observed['failed'] != len(ids) or ids != list(CASES)
            or active['tests'] < 5 or active['failed']):
        raise SystemExit('Coverage or outcome changed. Investigate the individual assertions.')


if __name__ == '__main__':
    main()
