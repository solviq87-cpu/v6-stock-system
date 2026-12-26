"""Current identity and 80 actual daily bars. Do not use today's identity at an earlier cutoff."""
from panel import *
local,raw=sys.argv[1:3]
roster=next(r for r in read(local,'szroster') if r['A股代码']=='302132')
assert (roster['板块'],roster['A股简称'])==('创业板','中航成飞')
src=Path(raw)/'daily302132.json';info=meta(raw,src.name);b=src.read_bytes()
assert H(b)==info['sha256']
native=json.loads(b)['data']['sz302132']
assert native['qt']['sz302132'][1:3]==['中航成飞','302132']
market={d:(rows['302132'],f) for d,rows,f in iter_days(local,origins=True)}
diffs=[];refs={}
for d,o,z,h,l,v,*_ in native['day']:
 row,f=market[d]
 previous,open,high,low,close,ret,qty,amount=prices(row)
 assert tuple(map(D,(o,z,h,l)))==(open,close,high,low)
 refs[f]=meta(raw,f)['sha256']
 diffs.append(int(qty*10000-D(v)*100))
assert len(diffs)==80 and d=='2026-12-25'
r=meta(raw,'szroster.xlsx')
observations=dict(code='302132',name='中航成飞',issueDate=roster['A股上市日期'],segment=roster['板块'],rosterLine=roster['line'],
 rosterReceipt=r['knownAt'],rosterSha=r['sha256'],exchangeBooks=refs,
 tencentReceipt=info['knownAt'],tencentSha=info['sha256'],matchedOhlc=len(diffs),
 differingVolume=sum(x!=0 for x in diffs),minVolumeDifferenceShares=min(diffs),maxVolumeDifferenceShares=max(diffs),
 last=dict(day=d,stockLine=row['line'],close=float(close),pct=float(ret),timestampBasis='Daily date only',
  volumeShares=int(qty*10000),txVolumeTimes100=int(D(v)*100),exchangeAmount=int(amount*10000)))
(Path(local)/'board-input.json').write_text(json.dumps(observations,ensure_ascii=False))
