"""The quote and 20-day historical amount are observed. Scenario budgets are arithmetic controls."""
from panel import *
def build(local,raw):
    codes=['002101','000001','002193','002645','002212']
    hist=list(iter_days(local,origins=True))[-21:]
    known=max(meta(raw,p)['knownAt'] for t,b,p in hist)
    rows=[]
    for c in codes:
        bars=[b[c] for t,b,p in hist]
        assert len(bars)==21 and all(number(r['成交量(万股)'])>0 for r in bars)
        avg=sum(number(r['成交金额(万元)'])*10000 for r in bars[:-1])/20
        r=bars[-1]
        p,o,h,l,z,ret,q,v=prices(r)
        t=r['交易日期']
        assert t=='2026-12-25'
        b=rate_bp(c,t,r['证券简称'])
        up,down=band(p,b),band(p,-b)
        received=int(dt.datetime.fromisoformat(known).timestamp()*1000)
        rows.append(dict(sampleId='desk-replay-'+c,code=c,tradeDate=t,atLimitUp=z==up,hit=True,
           source='szse-daily-operator-review',firstKnownAt=received,decisionAt=received,
           price=float(z),limitUp=float(up),limitDown=float(down),volume=int(q*10000),
           plannedAmount=float(z*100),avgDailyAmount=float(avg)))
    (Path(local)/'edge-input.json').write_text(json.dumps(dict(first=hist[0][0],last=hist[-2][0],rows=rows)))
if __name__=='__main__':build(*sys.argv[1:])
