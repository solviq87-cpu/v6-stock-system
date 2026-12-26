"""Actual closing-limit cohort and one-price rows. No order, fill or scanner hit is invented."""
from panel import *
def build(local,raw):
    cohorts=[]
    for day,file in [('2024-10-08','old241008'),('2026-12-25','quotes2026-12-212026-12-25'),('2025-04-07','old250407')]:
        known=int(dt.datetime.fromisoformat(meta(raw,file+'.xlsx')['knownAt']).timestamp()*1000)
        items=[]
        for r in read(local,file):
            c,n=r['证券代码'],r['证券简称']
            if r['交易日期']!=day or not a(c) or re.match('^[NC]',n) or '退' in n:continue
            p,o,h,l,z,pct,q,v=prices(r)
            if not q or not p:continue
            b=rate_bp(c,day,n)
            up,down=band(p,b),band(p,-b)
            if z not in (up,down) or z==down and day!='2025-04-07' or z==up and day=='2025-04-07':continue
            items.append(dict(code=c,name=n,price=float(z),open=float(o),low=float(l),high=float(h),volume=int(q*10000),
                         limitUp=float(up),limitDown=float(down),onePrice=o==l==h==z,line=int(r['line'])))
        cohorts.append(dict(date=day,file=file+'.xlsx',receivedAt=known,items=items))
    (Path(local)/'one-prices.json').write_text(json.dumps(cohorts,ensure_ascii=False))
if __name__=='__main__':build(*sys.argv[1:])
