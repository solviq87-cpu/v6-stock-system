from decimal import Decimal as D
from pathlib import Path
import gzip,hashlib,json,sys
data=Path(sys.argv[1]).read_bytes()
rows=json.loads(data)['data']['sz000008']['day']
source=next(i for i in json.loads(gzip.decompress(Path(sys.argv[2]).read_bytes())) if i['meta']['symbol']=='000008')
assert hashlib.sha256(source['raw'].encode()).hexdigest()==source['meta']['rawHash']
sina={b['day']:b for b in json.loads(source['raw'])['result']['data']}
assert len(rows)==len({r[0] for r in rows})==120
out=[]
for day,o,c,h,l,vol,*rest in rows:
 b=sina[day]
 assert [D(n) for n in (o,c,h,l)]==[D(b[k]) for k in ('open','close','high','low')]
 v=D(vol)*100
 assert v==int(v)
 v=int(v);w=int(b['volume']);delta=abs(v-w)
 if delta:out.append(dict(day=day,tencent=v,sina=w,delta=delta,within=delta<=300 and delta*100<=min(v,w)))
d=json.loads(Path(__file__).with_name('dual.json').read_bytes())
assert all(r['cross']['differences']['volume']==[x['day'] for x in out] for r in d['views'])
print(json.dumps(dict(symbol='000008',source='https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sz000008%2Cday%2C%2C%2C120%2C',sha256=hashlib.sha256(data).hexdigest(),sina=source['meta'],separateResponse=True,first=rows[0][0],last=rows[-1][0],equalOHLC=len(rows),equalShares=len(rows)-len(out),outside=sum(not x['within'] for x in out),maxDelta=max(x['delta'] for x in out),differences=out),ensure_ascii=False,indent=1))
