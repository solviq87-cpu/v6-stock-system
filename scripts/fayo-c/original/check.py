"""Check the supplied handoff against the separate long taskbook and repository IDs.
Only aggregate verification results are emitted. No personal material is copied.
"""
from collections import Counter
from pathlib import Path
import csv
import hashlib
import json
import sys

def read(file, expected):
    raw = Path(file).read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if digest != expected:
        raise ValueError('附件版本与当次复核不符')
    return raw.decode('utf-8-sig').splitlines(), digest

def verify(handoff, taskbook):
    a, ah = read(handoff, '634c7913f990c183aa38e8ffab7a2c257b758c276f03a9d69c9813ebbf282db3')
    b, bh = read(taskbook, '92037a884bf57d154a6a50a4e43f5842c32573549614e95816600bda15eb2d36')
    if a[3631:7376] != b:
        raise ValueError('总交接内嵌麒麟任务书版本不一致')
    root = Path(__file__).resolve().parents[3]
    source = root / 'docs/validation/fayo-168-20261217/items.csv'
    with source.open(encoding='utf-8-sig', newline='') as f:
        items = [r[0] for r in list(csv.reader(f))[1:]]
    original = [x.split('\t')[0] for x in b[482:1731] if '\t' in x and x.split('\t')[0] in items]
    prior = [r[0] for r in list(csv.reader(a[147:425]))[1:] if r]
    if len(set(items)) != 1229 or Counter(items) != Counter(original):
        raise ValueError('原始编号集合或次数不一致')
    if len(prior) != 276 or len(set(prior)) != 276 or not set(prior).issubset(items):
        raise ValueError('旧版附录编号在原表外或重复')
    return dict(handoffSHA256=ah, taskbookSHA256=bh, archiveLines=len(a), separateLines=len(b),
                exactTextMatchAfterLineSplitting=True, embeddedLines=[3632,7376],
                repositoryConditionSHA256=hashlib.sha256(source.read_bytes()).hexdigest(),
                originalIDsMatched=len(original), historicalOpenIDsMatched=len(prior),
                currentSignoffSource='https://github.com/solviq87-cpu/v6-stock-system/issues/168')
if __name__=='__main__':
    print(json.dumps(verify(*sys.argv[1:]), indent=2))
