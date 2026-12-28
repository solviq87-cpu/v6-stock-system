"""Compare TAP results and the exact failed assertions, without altering test outcomes."""
from collections import Counter
from pathlib import Path
import gzip, json, re, sys

def parse(name):
    p = Path(name)
    data = (gzip.open(p, 'rt') if p.suffix == '.gz' else p.open()).read()
    totals = {k:int(n) for k,n in re.findall(r'^# (tests|pass|fail|skipped|cancelled|todo) (\d+)$',data,re.M)}
    cases, errors = Counter(), []
    for m in re.finditer(r'^(not ok|ok) (\d+) - ([^\n]+)\n(.*?)(?=^  \.\.\.$)',data,re.S|re.M):
        status,n,title,detail = m.groups()
        # File-only Node tests can emit the file index in place of the test index.
        assert int(n)>0
        cases[title] += 1
        if status=='ok':
            continue
        row = dict(re.findall(r'^  (location|actual|expected|operator): (.+)$',detail,re.M))
        assert set(row)=={'location','actual','expected','operator'}, title
        row['location']='V6_BO/tests/'+row['location'].split('/V6_BO/tests/')[1].rstrip("'")
        errors.append(dict(title=title,**row))
    assert cases.total()==totals['tests']==totals['pass']+totals['fail']
    assert len(errors)==totals['fail']
    assert totals['cancelled']==totals['todo']==totals['skipped']==0
    return cases,errors,totals

a,original,base = parse(sys.argv[1])
b,after,patched = parse(sys.argv[2])
assert not (a-b), 'Missing original tests'
assert original==after, 'Failed assertions changed'
assert base['tests']==634 and (b-a).total()==77
print(json.dumps(dict(original=base,combined=patched,added=(b-a).total(),
                      allOriginalNamesRetained=True, sameFailedAssertions=original),
                 indent=2,ensure_ascii=False))
