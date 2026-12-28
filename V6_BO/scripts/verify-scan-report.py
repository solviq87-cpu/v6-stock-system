"""Recompute REPORT05 counts directly from original on-disk quotes, including missing stocks."""
import csv,hashlib,json,os,sys
from pathlib import Path
from datetime import datetime
from scan_receipt import check_version

root=Path(os.environ['FAYO_DATA_ROOT'])
docs=Path(__file__).resolve().parents[2]/'docs/validation'
report=Path(sys.argv[1])
with report.open(encoding='utf-8-sig') as stream:
    rows=list(csv.DictReader(stream))
assert len(rows)==4 and len({r['名册摘要'] for r in rows})==1
results=[]
for row,run in zip(rows,[115,115,120,120]):
    trace=(root/f'intraday{run}.json').read_bytes()
    archived=json.loads((docs/row['证据原件']).read_bytes())
    assert hashlib.sha256(trace).hexdigest()==archived['rawTraceSHA256']
    original=json.loads(trace)
    sample,=[a for a in original['observations'] if a.get('snapshotVersion')==row['消费与落盘版本']]
    raw=root/f"opening{run}-{sample['stockSnapshotAt']}.json"
    version,quotes=check_version(root,raw,sample,original)
    assert version in archived['versions'] and version['sha256']==row['原始快照摘要']
    assert row['名册摘要']==sample['rosterSha256'] and int(row['原名册'])==5582
    end=round(datetime.fromisoformat(row['发布（北京）']).timestamp()*1000)
    start=round(datetime.fromisoformat(row['开始（北京）']).timestamp()*1000)
    assert start==sample['startedAt'] and end==sample['publishedAt'] and end-start==int(row['耗时毫秒'])
    ages=[end-q['quoteAt'] for q in quotes]
    fresh=sum(x<=15000 for x in ages)
    early=sum(q['receivedAt']-q['quoteAt']>15000 for q in quotes)
    eligible=sum(x<=600000 for x in ages)
    assert [int(row[k]) for k in ('收到','缺失','10分钟有效','10分钟过期','10分钟未核','发布时15秒内（诊断）',
            '收到已超15秒','收到后至发布超15秒','缺涨速','异动初筛输入齐全')]==[
            len(quotes),5582-len(quotes),eligible,len(quotes)-eligible,5582-len(quotes),fresh,
            early,len(quotes)-fresh-early,len(quotes),0]
    assert row['10分钟有效占名册']==f'{eligible/5582:.2%}' and row['全策略完成覆盖']=='未核实'
    assert row['备用净救回（10分钟）']==('未派发，未知' if sample.get('primarySkipped') else str(eligible))
    results.append(dict(version=sample['snapshotVersion'],eligible=eligible,within15=fresh,receivedLate=early,
                        expiredWaiting=len(quotes)-fresh-early,missing=5582-len(quotes)))
with Path(sys.argv[2]).open('x') as stream:
    json.dump(dict(reportSHA256=hashlib.sha256(report.read_bytes()).hexdigest(),rows=results,
                   fullStrategyVerified=False),stream,indent=2)
    stream.write('\n')
