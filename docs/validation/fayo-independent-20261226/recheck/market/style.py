"""Venue returns and contemporaneous membership. Never back-cast the final snapshot."""
from panel import *
from decimal import ROUND_HALF_UP

pairs=[('399330','399010'),('399346','399348'),('399602','399604'),('399628','399629')]
controls=['399106','399001','399006']
style_ids=controls+[x for pair in pairs for x in pair]
member_ids=['399001','399106','399330','399010','399346','399348']
def med(x):return statistics.median(x) if x else None
def exact(value,precision='.01'):return value.quantize(D(precision),rounding=ROUND_HALF_UP)
def aggregate(series):
    vals=list(series)
    if not vals:return None
    return dict(n=len(vals),positive=sum(x>0 for x in vals),negative=sum(x<0 for x in vals),
                median=round6(med(vals)),mean=round6(sum(vals)/len(vals)))
def caps(o,b):
    return number(o['今收'])*number(b['总股本'])/100000000

def get_books(local,raw):
    components={}
    day='2026-12-25'
    for symbol in member_ids:
        file=('component' if symbol=='399330' else 'index'+symbol)+'.json'
        tag=meta(raw,file)
        b=(Path(raw)/file).read_bytes()
        assert H(b)==tag['sha256']
        doc=json.loads(b)[0]['metadata']
        assert doc['subname'].startswith(symbol+' ') and doc['subname'].endswith(' '+day)
        book={x['证券代码']:x for x in read(local,'index'+symbol)}
        assert len(book)==doc['recordcount']
        for r in book.values():
            assert r['计算标志'] in ('0','1') and number(r['总股本'])>=number(r['流通股本'])>0
        components[symbol]=book
    return components

def analyze(local,raw,out):
    styles={}
    issues=[]
    prev={}
    information={}
    records=[]
    close_table={}
    indice_names={}
    for t,series,name in iter_days(local,'indices','指数代码',True):
        row={'day':t,'source':name}
        for c in style_ids:
            r=series[c]
            p,o,h,l,z,ret=map(number,[r[k] for k in '前收 开盘 最高 最低 今收 涨跌幅（%）'.split()])
            assert min(p,o,l,z)>0
            if h<max(o,z) or min(o,z)<l:
                issues.append(dict(day=t,code=c,open=str(o),high=str(h),low=str(l),close=str(z),line=r['line']))
            assert max(z-h,l-z,h*-1+o,l-o)<=D('.01')
            half=D('.005')
            if abs((z-p)/p*100-ret)>half:
                issues.append(dict(day=t,code=c,reportedPct=str(ret),fromDisplayedLevelsPct=round6((z-p)/p*100),line=r['line']))
            assert ((z-half)/(p+half)-1)*100-half<=ret<=((z+half)/(p-half)-1)*100+half
            if c in prev:assert p==prev[c]
            prev[c]=z
            row[c]=ret
            indice_names[c]=r['指数简称']
            if c not in close_table:close_table[c]=[p]
            close_table[c].append(z)
        for a1,a2 in pairs:row[a1+'-'+a2]=row[a1]-row[a2]
        records.append(row)
    assert len(records)==84
    write_csv(out,'style-daily.csv',records)
    for c in style_ids:
        bars=close_table[c]
        information[c]=dict(name=indice_names[c],start=float(bars[0]),end=float(bars[-1]),
                            wholePct=round6((bars[-1]/bars[0]-1)*100),
                            last60Pct=round6((bars[-1]/bars[-61]-1)*100),
                            lastDayPct=float(records[-1][c]))
    for left,right in pairs:
        key=left+'-'+right
        def compare(rows):
            vals=[r[key] for r in rows]
            return dict(**aggregate(vals),minDay=rows[vals.index(min(vals))]['day'],minSpreadPp=float(min(vals)),
                maxDay=rows[vals.index(max(vals))]['day'],maxSpreadPp=float(max(vals)),
                atLeast1pp=sum(abs(v)>=1 for v in vals),oppositeDirection=sum(r[left]*r[right]<0 for r in rows))
        styles[key]={'all':compare(records),'last60':compare(records[-60:]),'lastDayPp':float(records[-1][key]),
                     'wholeReturnDifferencePp':round(information[left]['wholePct']-information[right]['wholePct'],6)}
    components=get_books(local,raw)
    sample={r['证券代码']:r for r in read(local,'quotes2026-12-212026-12-25') if r['交易日期']=='2026-12-25'}
    case=components['399106']
    roster={x['A股代码']:x for x in read(local,'szroster')}
    assert set(roster)=={x for x in case if a(x)}
    for c,member in roster.items():
        assert member['A股简称']==sample[c]['证券简称']==case[c]['证券简称']
        assert member['A股总股本']==case[c]['总股本'] and member['A股流通股本']==case[c]['流通股本']
        assert case[c]['行业'][0]==member['所属行业'][0]
    member_stats={}
    def cohort(symbol,subgroup):
        included=[]
        nontraded=[]
        for c in sorted(subgroup):
            if not a(c) or components[symbol][c]['计算标志']!='1':continue
            if number(sample[c]['成交量(万股)'])>0:included.append(c)
            else:nontraded.append(c)
        return dict(size=len(subgroup),nontradedA=nontraded,
            aActiveReturnPct=aggregate(number(sample[c]['涨跌幅（%）']) for c in included),
            medianActiveACapYiCny=round6(med([caps(sample[c],case[c]) for c in included])))
    for symbol,entries in components.items():
        for c,x in entries.items():
            for col in ('总股本','流通股本','行业','证券简称'):assert x[col]==case[c][col]
        member_stats[symbol]=dict(**cohort(symbol,set(entries)),countB=sum(not a(c) for c in entries),
            flagZero=[c for c,x in entries.items() if x['计算标志']=='0'],
            memberSetSha=H(('\n'.join(sorted(entries))+'\n').encode()))
    for left,right in pairs[:2]:
        s,t=set(components[left]),set(components[right])
        styles[left+'-'+right]['membersDec25']={'shared':len(s&t),'leftOnly':cohort(left,s-t),'rightOnly':cohort(right,t-s)}
    result=dict(displayedPrecisionExceptions=issues,dates=[records[0]['day'],records[-1]['day']],sessions=len(records),series=information,
        spreads=styles,memberSnapshot='2026-12-25 only, obtained 2026-12-26',members=member_stats,
        checkedAgainstRoster=len(roster),shareFieldsMatched=2*len(roster),
        caveats=['Use reported percentage changes for spreads, first previous close to last close for cumulative returns.',
          '399330 vs 399010 uses the published SZ100 and SZ700 series as relative size proxies. No back-cast weights.',
          'A-share market value = same-day A shares outstanding x A close. Does not include other share classes or change selection rules.',
          'Growth and value cohorts overlap. Equal-weight active A-share comparisons are descriptive only.',
          'Flag zero counts in volume/amount, not level. No licensing, live permission, strategy efficacy or causal interpretation inferred.'])
    write_json(out,'styles.json',result)
    print({k:(v['all']['oppositeDirection'],v['wholeReturnDifferencePp'],v['lastDayPp']) for k,v in styles.items()})
if __name__=='__main__':analyze(*sys.argv[1:])
