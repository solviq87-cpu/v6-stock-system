"""Read-only Issue 168 checkpoint. Never infer signature from WB coverage or evidence counts."""
import csv
import json
from collections import Counter
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
D = ROOT / 'docs/validation'
DELTA = {'C16', 'RT013', 'RT015', 'REPORT12'}


def unique(items, expected):
    rows = {row['id']: row for row in items}
    if len(items) != expected or len(rows) != expected:
        raise ValueError('duplicate or missing IDs')
    return rows


def read(name):
    return json.loads((D / ('fayo-' + name + '.json')).read_text(encoding='utf8'))


def snapshot(issue):
    if (issue['html_url'] != 'https://github.com/solviq87-cpu/v6-stock-system/issues/168'
            or issue['updated_at'] != '2026-12-25T23:24:51Z'
            or '正式签收 953/1229，剩余 276 项' not in issue['body']):
        raise ValueError('Reconcile the authoritative issue revision before exporting')
    approved = dict(re.findall(r'^- (C16|RT013|RT015|REPORT12)　(.+)$', issue['body'], re.M))
    tasks = unique(read('1149-development')['tasks'], 1229)
    signed = {k for k,v in tasks.items() if v['signed'] is True}
    wb = unique(read('wb129-signoff-evidence-index-20261226')['items'], 953)
    gaps = unique(read('wb129-remaining-106-corrected-20261226')['items'], 106)
    lines = (D/'fayo-wb129-technical-174-batch-submission-20261226.md').read_text().splitlines()
    reviews = unique([dict(id=m[1],line=i+1,detail=lines[i+1].strip(),source=lines[i+2].strip())
                      for i,line in enumerate(lines) if (m:=re.match(r'^\d{3}\. \*\*([^*]+)\*\*',line))],174)
    if (set(approved)!=DELTA or len(signed)!=949 or set(wb)!=signed|DELTA
            or reviews.keys() & wb.keys()!=DELTA or set(wb)|set(reviews)|set(gaps)!=set(tasks)):
        raise ValueError('Signed scope, disjointness or coverage changed')
    with (D/'fayo-168-20261217/items.csv').open(encoding='utf-8-sig') as f:
        original=unique([dict(id=r['编号'],name=r['独立验收对象']) for r in csv.DictReader(f)],1229)
    for k in tasks:
        if k in wb:
            status='正式签收'
            basis=approved.get(k,tasks[k]['basis'])
            ref='Issue #168 / '+k
        elif k in reviews:
            status='待技术裁定'
            r=reviews[k]
            basis=r['detail']
            ref=f"fayo-wb129-technical-174-batch-submission-20261226.md#L{r['line']} "+r['source']
        else:
            g=gaps[k]
            status=g['section']
            basis=g['actualGap']+' ｜ '+g['liftMethod']
            ref='fayo-wb129-remaining-106-corrected-20261226.json / '+k+' '+str(g['evidencePaths'])
        yield [k,original[k]['name'],status,basis,ref]


if __name__=='__main__':
    rows=list(snapshot(json.loads(Path(sys.argv[1]).read_text())))
    counts=Counter(r[2] for r in rows)
    if counts!={'正式签收':953,'待技术裁定':170,'C剩余23':23,'D依赖条件33':33,'盘中待验8':8,'外部阻断42':42}:
        raise ValueError(counts)
    with Path(sys.argv[2]).open('x',encoding='utf-8-sig',newline='') as out:
        writer=csv.writer(out)
        writer.writerow(['原编号','原验收对象','状态','已签边界 / 待核依据 / 遗留及解除条件','追溯'])
        writer.writerows(rows)
    print(counts)
