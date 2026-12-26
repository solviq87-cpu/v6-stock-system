"""Retrospective SZSE venue reconciliation. No dated trading decisions or inferred live clocks."""
from exchange import *
import csv, math, statistics
from collections import Counter, defaultdict

def read(folder,name):
    with open(Path(folder)/(name+'.csv'),encoding='utf8',newline='') as f:
        yield from csv.DictReader(f)
def meta(raw,name):
    return json.loads((Path(raw)/(name+'.meta')).read_text())
def write_json(folder,name,obj):
    (Path(folder)/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
def write_csv(folder,name,entries):
    entries=list(entries)
    assert entries
    with open(Path(folder)/name,'w',newline='',encoding='utf8') as f:
        w=csv.DictWriter(f,list(entries[0]),lineterminator='\n')
        w.writeheader()
        w.writerows(entries)
def a(code):
    return bool(re.fullmatch(r'(00[0-3]|30[012])\d{3}',code))
def st(name):
    return bool(re.match(r'^(?:S)?\*?ST',name,re.I))
def halt_events(local):
    whole=defaultdict(list)
    within=[]
    for fn in ['haltprior','haltrange']:
        for r in read(local,fn):
            c=r['证券代码']
            if not a(c):continue
            if not r['停牌期限']:
                within.append(dict(symbol=c,halt=r['停牌时间'],resume=r['复牌时间'],
                                  reason=r['停牌原因'],origin=f"{fn}.xlsx#{r['line']}"))
                continue
            for field,state in [('停牌时间',1),('复牌时间',0)]:
                v=r[field]
                if v:
                    assert v.endswith(' 开市')
                    whole[c].append((v[:10],state,f"{fn}.xlsx#{r['line']}",r['停牌原因']))
    for c in whole:whole[c].sort()
    return whole,within

def iter_days(local,series='quotes',daykey='证券代码',origins=False):
    previous=''
    for p in sorted(Path(local).glob(series+'2026-*.csv')):
        d=defaultdict(dict)
        for r in read(local,p.stem):
            t,c=r['交易日期'],r[daykey]
            assert p.stem[-20:-10]<=t<=p.stem[-10:] and c not in d[t],(t,c)
            d[t][c]=r
        for t,x in sorted(d.items()):
            assert t>previous
            previous=t
            if origins:yield t,x,p.stem+'.xlsx'
            else:yield t,x

def prices(r):
    return tuple(number(r[k]) for k in ('前收','开盘','最高','最低','今收','涨跌幅（%）','成交量(万股)','成交金额(万元)'))
def rate_bp(c,t,name):
    if c.startswith('30') and t>='2020-08-24':return 2000
    return 500 if st(name) and t<'2026-07-06' else 1000
def band(p,bp):
    cents=int(p*100)
    assert p>0 and p*100==cents
    return D((cents*(10000+bp)+5000)//10000)/100
def round6(x):
    return round(float(x),6) if x is not None else None

def build(local,raw,out):
    now={r['A股代码']:r for r in read(local,'szroster')}
    exited={r['证券代码']:r for r in read(local,'delisted') if a(r['证券代码'])}
    assert not set(now)&set(exited)
    master={c:[x['A股上市日期'],None,'szroster.xlsx#'+x['line']] for c,x in now.items()}
    master.update({c:[x['上市日期'],x['终止上市日期'],'delisted.xlsx#'+x['line']] for c,x in exited.items()})
    whole,within=halt_events(local)
    starts={}
    for f in ['changePrior','changeS']:
        for x in read(local,f):
            if a(x['证券代码']):
                k=x['变更日期'],x['证券代码'],x['变更前简称'],x['变更后简称']
                assert k not in starts
                starts[k]=f+'.xlsx#'+x['line']
    days=[]
    coverage=[]
    last={}
    names=[]
    halts=defaultdict(dict)
    listings={}
    ends=[]
    sector_carry=[]
    movements=[]
    event_symbols={'002689','000610','000656','002717','301639'}
    checks=[]
    observed_issues=[]
    with open(Path(local)/'panel.ndjson','w',encoding='utf8') as jf:
        for t,book,source in iter_days(local,origins=True):
            day=Counter()
            days.append(t)
            cur={c:r for c,r in book.items() if a(c)}
            expected={c for c,(start,end,origin) in master.items() if start<=t and (not end or t<end)}
            assert expected==set(cur),(t,expected-set(cur),set(cur)-expected)
            if last:
                for c in sorted(set(last)-set(cur)):
                    start,end,origin=master[c]
                    assert end==t
                    ends.append(dict(symbol=c,lastDate=days[-2],delistedOn=end,origin=origin))
            symbols=[]
            adjusted=[]
            for c,r in sorted(cur.items()):
                p,o,h,l,z,pct,q,v=prices(r)
                assert p>0 and h>=max(o,z)>=min(o,z)>=l>0
                assert q>=0 and v>=0 and bool(q)==bool(v)
                assert abs(100*(z-p)/p-pct)<=D('.00501')
                start,end,origin=master[c]
                name=r['证券简称']
                is_st=st(name)
                entries=[x for x in whole[c] if x[0]<=t]
                halted=bool(entries and entries[-1][1])
                assert halted==(q==0),(c,t,entries[-1:])
                if halted:
                    assert p==o==h==l==z
                    k=(c,entries[-1][0])
                    if not halts[k]:
                        nxt=next((x for x in whole[c] if x[0]>t and x[1]==0),None)
                        halts[k]=dict(symbol=c,halt=entries[-1][0],resume=nxt[0] if nxt else '',
                            delist=end or '',firstInWindow=t,lastInWindow=t,days=0,haltOrigin=entries[-1][2],
                            resumeOrigin=nxt[2] if nxt else '',reason=entries[-1][3])
                    halts[k]['lastInWindow']=t
                    halts[k]['days']+=1
                if c in last:
                    if last[c]['证券简称']!=name:
                        k=(t,c,last[c]['证券简称'],name)
                        names.append(dict(day=t,symbol=c,previous=k[2],current=k[3],stChanged=st(k[2])!=is_st,origin=starts.pop(k)))
                    if number(last[c]['今收'])!=p:
                        adjusted.append(c)
                elif start==t:
                    listings[c]=dict(symbol=c,listedOn=t,origin=origin)
                elif last:raise ValueError((t,c,'newly present without listing'))
                if end is not None:day['laterDelisted']+=1
                day['main' if c.startswith('00') else 'chinext']+=1
                day['st']+=is_st
                day['noTrade']+=halted
                day['listedToday']+=start==t
                day['delistingPeriod']+='退' in name
                if not halted:
                    day['up' if z>p else 'down' if z<p else 'flat']+=1
                    if re.match(r'^[NC]',name) or '退' in name:
                        day['skipLimit']+=1
                    else:
                        b=rate_bp(c,t,name)
                        u,d=band(p,b),band(p,-b)
                        if h>u or l<d:
                            observed_issues.append(dict(t=t,c=c,name=name,origin=source+'#'+r['line']))
                        else:
                            day['limitUpClose']+=z==u
                            day['limitDownClose']+=z==d
                            day['openedUpper']+=o==u
                            day['onePriceUpper']+=l==u
                            day['onePriceLower']+=h==d
                            day['touchedUpper']+=h==u
                if c in event_symbols and ('2026-12-21'<=t or c=='002717' and t>='2026-12-10'):
                    movements.append(dict(day=t,symbol=c,name=name,suspended=halted,prior=str(p),open=str(o),
                        close=str(z),pct=str(pct),origin=source+'#'+r['line']))
                symbols.append([c,name,start,end,halted,is_st])
            assert len(cur)==day['up']+day['down']+day['flat']+day['noTrade']
            day['adjacentReferenceChanges']=len(adjusted)
            day['preferred']=sum(c.startswith('140') for c in book)
            day['b']=sum(c.startswith(('200','201')) for c in book)
            assert len(cur)+day['preferred']+day['b']==len(book)
            checksum=H(('\n'.join(sorted(cur))+'\n').encode())
            keys='main chinext b preferred listedToday laterDelisted noTrade st delistingPeriod up down flat skipLimit touchedUpper limitUpClose limitDownClose openedUpper onePriceUpper onePriceLower adjacentReferenceChanges'.split()
            row=dict(day=t,rawRows=len(book),a=len(cur),**{k:day[k] for k in keys},source=source,codeSha256=checksum)
            coverage.append(row)
            last=cur
            jf.write(json.dumps(dict(day=t,source=source,knownAt=meta(raw,source)['knownAt'],observations=symbols),ensure_ascii=False)+'\n')
    # Dates come from the historical venue reports. Check non-session gaps independently.
    start=dt.date.fromisoformat('2026-08-24')
    end=dt.date.fromisoformat('2026-12-25')
    holidays={'2026-09-25',*{f'2026-10-0{i}' for i in range(1,8)}}
    assert days==[d.isoformat() for d in (start+dt.timedelta(days=i) for i in range((end-start).days+1)) if d.weekday()<5 and d.isoformat() not in holidays]
    unexplained=[(k,v) for k,v in starts.items() if k[0]!=days[0]]
    assert not unexplained,unexplained
    intraday=[x for x in within if days[0]<=x['halt'][:10]<=days[-1]]
    assert all(x['halt'][:10] in days and x['halt']<x['resume'] for x in intraday)
    for x in intraday:
        assert x['halt'][:10]==x['resume'][:10]
        x['seconds']=int((dt.datetime.fromisoformat(x['resume'])-dt.datetime.fromisoformat(x['halt'])).total_seconds())
    def sums(items):
        return dict(first=items[0]['day'],last=items[-1]['day'],sessions=len(items),
            **{k:sum(x[k] for x in items) for k,v in items[0].items() if isinstance(v,int)})
    summary=dict(venue='SZSE',mode='retrospective only',firstKnown='Every weekly file was received after its covered sessions',
        asOfChecks='Use panel.cjs for original knownAt guard. No person, order, real-time signal or forward result.',
        denominator='Daily stock report IDs checked against listing through day before delisting. Quote activity is independent of eligibility.',
        total=sums(coverage),last64=sums(coverage[-64:]),last60=sums(coverage[-60:]),new=list(listings.values()),
        exits=ends,missing=0,extra=0,duplicate=0,invalidOHLC=0,unexpectedZeroRows=0,
        firstDayNameChangesOutsideComparisons=len(starts),matchedNameChanges=len(names),
        stChanges=sum(r['stChanged'] for r in names),haltEpisodes=len(halts),symbolsWithHalt=len({k[0] for k in halts}),
        interruptWithinSession=intraday,
        flags='ST derived only from dated abbreviation. Skip N, C and 退 for limit counts. No order queue estimates.',
        issueRows=observed_issues,referenceChanges='Previous session close differs from exchange reference. Not proof of a distribution.')
    write_json(out,'panel.json',summary)
    write_csv(out,'daily.csv',coverage)
    write_csv(out,'halts.csv',[v for k,v in sorted(halts.items())])
    write_csv(out,'renames.csv',names)
    write_csv(out,'notice-movements.csv',movements)
    print(summary['total'],len(halts),len(names),observed_issues[:3])
if __name__=='__main__':build(*sys.argv[1:])
