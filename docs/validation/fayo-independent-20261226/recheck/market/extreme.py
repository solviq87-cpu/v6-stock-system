"""Extreme sessions. Daily highs, opens and closes are distinct observations."""
from panel import *

def main(local,raw,out):
    # Only genuine consecutive sessions listed below enter the following-session comparisons.
    next_day={'2015-07-08':'2015-07-09','2015-07-09':'2015-07-10','2015-07-10':'2015-07-13',
        '2015-09-16':'2015-09-17','2024-09-27':'2024-09-30','2024-09-30':'2024-10-08',
        '2024-10-08':'2024-10-09','2024-10-09':'2024-10-10','2025-04-03':'2025-04-07','2025-04-07':'2025-04-08'}
    status=defaultdict(list)
    for f in ['halt2013','halt2014','halt2015early','halt2015','halt2015late','prior2024','halt2024','halt2025']:
        for entry in read(local,f):
            if entry['停牌期限'] not in ('停牌','取消停牌','1天','特停','今起复牌'):continue
            for field,flag in [('停牌时间',1),('复牌时间',0)]:
                date=entry[field]
                if date:status[entry['证券代码']].append((date[:10],flag,date.endswith(' 开市')))
    days={}
    files={}
    for p in sorted(Path(local).glob('old*.csv')):
        d={}
        for r in read(local,p.stem):
            t,c=r['交易日期'],r['证券代码']
            assert 'old'+t[2:].replace('-','')==p.stem
            if not a(c):continue
            assert c not in d
            d[c]=r
        days[t]=d
        files[t]=p.stem+'.xlsx'
    checks=[]
    examples=[]
    summaries=[]
    following=[]
    for t,book in days.items():
        extra=Counter()
        accum=defaultdict(list)
        sample_made=set()
        for c,x in sorted(book.items()):
            p,o,h,l,z,ret,q,v=prices(x)
            name=x['证券简称']
            if not q:
                extra['zeroVolume']+=1
                candidates=sorted(entry for entry in status[c] if (entry[0][:4]==t[:4] or t.startswith('2015') and entry[0][:4] in ('2013','2014')) and (entry[0]<t or entry[0]==t and entry[2]))
                if candidates and candidates[-1][1]:extra['zeroWithHaltMemo']+=1
                else:
                    future=sorted(q for q in status[c] if q[0][:4]==t[:4] and q[0]>t)
                    if future and not future[0][1]:extra['zeroLaterResumeOnly']+=1
                    else:extra['zeroNoMatchedStart']+=1
                continue
            if not p or re.match('^[NC]',name) or '退' in name:
                extra['otherExcluded']+=1
                continue
            bp=rate_bp(c,t,name)
            upper,lower=band(p,bp),band(p,-bp)
            assert upper>=h>=max(z,o)>=min(z,o)>=l>=lower>0
            extra['eligibleForComparison']+=1
            extra['turnoverCny']+=int(v*10000)
            extra['advancers' if z>p else 'decliners' if z<p else 'flat']+=1
            extra['limitUp']+=z==upper
            extra['limitDown']+=z==lower
            extra['highEqualsUpper']+=h==upper
            extra['openEqualsUpper']+=o==upper
            extra['openEqualsLower']+=o==lower
            extra['allDayUpper']+=l==upper
            extra['allDayLower']+=h==lower
            extra['openedUpperButLaterBelow']+=o==upper and l<upper
            extra['openedUpperClosedBelow']+=o==upper and z<upper
            extra['openedUpperClosedUpper']+=o==upper and z==upper
            checks.append([t,c,x['line'],st(name),float(p),float(o),float(upper),float(lower),
                         z==upper,z==lower,float(z),int(q*10000)])
            cohorts={'openedUpper':o==upper,'onePriceUpper':l==upper,'closedUpper':z==upper,
                'closedLower':z==lower,'allDayLower':h==lower,'openedUpperClosedBelow':o==upper and z<upper}
            for tag,active in cohorts.items():
                if not active:continue
                if tag not in sample_made:
                    examples.append(dict(date=t,symbol=c,group=tag,ref=str(p),open=str(o),low=str(l),high=str(h),
                        close=str(z),upper=str(upper),lower=str(lower),file=files[t],line=x['line']))
                    sample_made.add(tag)
                if t not in next_day:continue
                nextrow=days[next_day[t]].get(c)
                n=prices(nextrow) if nextrow else None
                if not n or not n[6] or n[0]!=z:accum[tag].append(None)
                else:accum[tag].append((100*(n[1]/z-1),100*(n[4]/z-1)))
        keys='zeroVolume zeroWithHaltMemo zeroLaterResumeOnly zeroNoMatchedStart otherExcluded eligibleForComparison turnoverCny advancers decliners flat highEqualsUpper openEqualsUpper limitUp allDayUpper openedUpperButLaterBelow openedUpperClosedBelow openedUpperClosedUpper openEqualsLower limitDown allDayLower'.split()
        assert extra['eligibleForComparison']+extra['zeroVolume']+extra['otherExcluded']==len(book)
        assert extra['openEqualsUpper']==extra['allDayUpper']+extra['openedUpperButLaterBelow']
        summaries.append(dict(day=t,a=len(book),**{key:extra[key] for key in keys},origin=files[t],receivedAt=meta(raw,files[t])['knownAt']))
        for tag,pairs in sorted(accum.items()):
            valid=[r for r in pairs if r is not None]
            following.append(dict(day=t,group=tag,following=next_day[t],eventRows=len(pairs),
                activeWithSameReference=len(valid),excluded=len(pairs)-len(valid),
                medianNextOpenVsClosePct=round6(statistics.median(x[0] for x in valid)) if valid else None,
                medianNextCloseVsClosePct=round6(statistics.median(x[1] for x in valid)) if valid else None,
                openedLower=sum(x[0]<0 for x in valid),closedLower=sum(x[1]<0 for x in valid)))
    # Keep order-free market inputs private, separate from issuer reports and the summary.
    (Path(local)/'extreme-input.json').write_text(json.dumps(dict(days=summaries,checks=checks)))
    write_csv(out,'extremes.csv',summaries)
    write_csv(out,'extreme-next.csv',following)
    write_csv(out,'extreme-examples.csv',examples)
    print([(x['day'],x['zeroVolume']-x['zeroWithHaltMemo']) for x in summaries])
if __name__=='__main__':main(*sys.argv[1:])
