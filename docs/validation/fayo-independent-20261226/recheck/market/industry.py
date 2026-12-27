"""Aggregate turnover shares and next-session persistence, never net inflow or trade results."""
from style import *
import itertools

def check(local,raw,out,repo):
    index=get_books(local,raw)['399106']
    old=roster(Path(repo)/'docs/validation/fayo-data-capability-20261211/real-intake-20261212/sources/szse-xlsx.raw.gz')
    totals={}
    rank=[]
    details=[]
    prev={}
    files=sorted(Path(local).glob('industry2026-*.csv'))
    assert len(files)==10
    perday={t:x for t,x in iter_days(local) if t>='2026-12-14'}
    assert len(perday)==10
    reference={}
    gap=[]
    for p in files:
        t=p.stem[8:]
        parts=list(read(local,p.stem))
        total=parts.pop()
        assert len(parts)==19 and total['行业名称']=='总计'
        for field in ('股票数(只)','上市公司家数(家)','成交金额(元)','成交量','总股本','流通股本','总市值','流通市值'):
            err=sum(number(x[field]) for x in parts)-number(total[field])
            if err:gap.append(dict(day=t,field=field,sumOfSectorsMinusTotal=int(err)))
            if field in ('成交金额(元)','总市值','流通市值'):assert abs(err)<=len(parts)*D('.5')
            else:assert err==0
        assert len([c for c in perday[t] if not c.startswith('140')])==number(total['股票数(只)'])
        totals[t]=dict(issues=int(number(total['股票数(只)'])),amountCny=int(number(total['成交金额(元)'])))
        data={}
        for i,x in enumerate(parts):
            tag=chr(65+i)
            if not reference.get(tag):reference[tag]=x['行业名称']
            assert reference[tag]==x['行业名称']
            if t=='2026-12-25':
                group=[r for r in index.values() if r['行业'][0]==tag]
                assert len(group)==number(x['股票数(只)'])
                for key in ('总股本','流通股本'):
                    assert sum(number(r[key]) for r in group)==number(x[key])
            cohort=[c for c in perday[t] if c in old and old[c]['所属行业'][0]==tag]
            covered=[c for c in cohort if number(perday[t][c]['成交量(万股)'])>0]
            value=number(x['成交金额(元)'])
            share=value*100/number(total['成交金额(元)'])
            change=None if not prev else share-prev[tag]['share']
            marked=med([number(perday[t][c]['涨跌幅（%）']) for c in covered])
            data[tag]=dict(day=t,key=tag,industry=reference[tag],issues=int(number(x['股票数(只)'])),
                           share=share,shareDeltaPp=change,priorVersionA=len(cohort),priorActiveA=len(covered),
                           medianActiveAPct=marked,reportLine=x['line'])
        if prev:
            ordered=sorted(data,key=lambda key:(-data[key]['shareDeltaPp'],key))
            rank.append([t,ordered,data])
        prev=data
        for k,item in data.items():
            details.append({k2:round6(v) if isinstance(v,D) else v for k2,v in item.items()})
    exposure=[]
    for j,(day,order,data) in enumerate(rank):
        leader=order[0]
        n=rank[j+1] if j+1<len(rank) else None
        exposure.append(dict(day=day,code=leader,industry=reference[leader],top3='|'.join(order[:3]),
            gainPp=round6(data[leader]['shareDeltaPp']),sameLeaderFollowing=(n[1][0]==leader) if n else None,
            nextRank=n[1].index(leader)+1 if n else None,nextDeltaPp=round6(n[2][leader]['shareDeltaPp']) if n else None,
            retainedTop3Next=len(set(order[:3])&set(n[1][:3])) if n else None))
    periods=[(k,len(list(it))) for k,it in itertools.groupby(x['code'] for x in exposure)]
    stats=dict(venue='SZSE A+B shares for turnover. Prior-version A-share breadth listed separately.',
        dayTotals=totals,sectorSumsWithRounding=gap,industryCount=len(reference),snapshotConstituentCheck='2026-12-25 only, 2942 issues, 19 sectors, totals and float shares',
        rotation=dict(rule='Rank daily percentage-point gain in sector share of venue traded amount. One-session hold to evaluate persistence.',
            comparisons=len(rank),nextObservations=len(rank)-1,leaderChanges=sum(x['sameLeaderFollowing'] is False for x in exposure),
            leaderRuns=periods,maxLeaderRun=max(v for k,v in periods),
            priorLeaderFell=sum(x['nextDeltaPp'] is not None and x['nextDeltaPp']<0 for x in exposure),
            priorLeaderMedianNextRank=med([x['nextRank'] for x in exposure[:-1]]),
            top3Survivors=sum(x['retainedTop3Next'] for x in exposure[:-1]),top3Opportunities=(len(rank)-1)*3),
        cautions=['Traded amount includes buying and selling. Changes in share do not identify capital inflow, strategy performance or causal delays.',
          '19 aggregate sectors are not substitutes for the fixed nine November themes.',
          'Prior A-share descriptive median uses archived 12/12 classification intersected with the day roster. New 301639 is not rolled backward.',
          '12/23 manufacturing gained one issue. Preserve the denominator break.'])
    write_json(out,'industry.json',stats)
    write_csv(out,'industry.csv',details)
    write_csv(out,'rotation.csv',exposure)
    print(stats['rotation'])

def etf(local,raw,out):
    byday=defaultdict(dict)
    for x in read(local,'szETF'):
        d,c=x['日期'],x['基金代码']
        assert c not in byday[d]
        shares=number(x['基金规模(份)'])
        assert shares>0 and shares==int(shares)
        byday[d][c]=x
    quotes=defaultdict(dict)
    for x in read(local,'szfund_week'):
        d,c=x['交易日期'],x['证券代码']
        assert c not in quotes[d]
        quotes[d][c]=x
    focus={'159915','159919','159949','159995','159922'}
    receipt=max(meta(raw,k)['knownAt'] for k in ('szETF.xlsx','szfund_week.xlsx'))
    result=[]
    rows=[]
    previous={}
    for d,x in sorted(byday.items()):
        common=set(previous)&set(x)
        paired=set(x)&set(quotes[d])
        changes=[number(x[c]['基金规模(份)'])-number(previous[c]['基金规模(份)']) for c in common]
        result.append(dict(day=d,sizeRows=len(x),consecutive=len(changes),increase=sum(n>0 for n in changes),
                           decrease=sum(n<0 for n in changes),unchanged=sum(n==0 for n in changes),
                           quoteRequested=bool(quotes[d]),matched= len(paired) if quotes[d] else None))
        if quotes[d]:
            assert focus<=paired&common
            for c in sorted(focus):
                q=quotes[d][c]
                base=int(number(previous[c]['基金规模(份)']))
                size=int(number(x[c]['基金规模(份)']))
                diff=size-base
                amount=number(q['成交金额(万元)'])*10000
                volume=number(q['成交量（万份）'])*10000
                assert amount>0 and volume>0
                rows.append(dict(day=d,fund=c,priorUnits=base,currentUnits=size,changeUnits=diff,
                   relativeToPriorPct=round6(D(diff)*100/base),tradedUnitsFromRoundedTenThousands=int(volume),
                   turnoverCnyFromRoundedWan=int(amount),shareSizeLine=x[c]['line'],quoteLine=q['line']))
        previous=x
    info=dict(receivedNoEarlierThan=receipt,sizeRows=sum(map(len,byday.values())),quoteRowsAllFunds=sum(map(len,quotes.values())),
      fundQuotePairs=sum(x['matched'] or 0 for x in result),days=result,
      units={'szETF.xlsx':'fund units (份)','szfund_week.xlsx':'volume in 10,000 units. Amount in 10,000 CNY'},
      caveats=['Outstanding ETF units may change without reflecting executed stock-level flows.',
       'This is a historical day-level cross-check. No large-order amount, holder identity or 5-minute ratio is inferred.'])
    write_json(out,'etf.json',info)
    write_csv(out,'etf-focus.csv',rows)
    print(info['sizeRows'],info['fundQuotePairs'])
if __name__=='__main__':
    check(*sys.argv[1:])
    etf(*sys.argv[1:4])
