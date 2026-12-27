"""Reconcile the three already specified securities. Never substitute another winner or fill a halt."""
from panel import *
import subprocess
def load(path,filename):
    raw=Path(path)
    d=meta(raw,filename)
    b=(raw/filename).read_bytes()
    assert d['sha256']==H(b)
    return d,b
def run(local,raw,out):
    codes=('002771','603324','603030')
    articles=[]
    publications=[(c,'first'+c,'2026-11-19',['11月17日','11月18日','股票交易异常波动']) for c in codes]
    publications.extend((c,'wave'+c,'2026-11-21',['11月19日','11月20日','股票交易异常波动']) for c in codes[:2])
    publications.extend([('603030','pause','2026-12-01',['12月1日','开市起停牌']),
                         ('603030','resume','2026-12-04',['12月4日','开市起复牌'])])
    for c,n,t,checks in publications:
        md,index=load(raw,'archive'+c+'.html')
        html,body=load(raw,n+'.html')
        pdf,doc=load(raw,n+'.pdf')
        assert html['url'].startswith('https://money.finance.sina.com.cn/corp/view/vCB_AllBulletinDetail.php?stockid='+c+'&id=')
        assert html['url'].split('.cn')[-1] in index.decode('gb18030')
        page=body.decode('gb18030')
        assert '公告日期:'+t in page and pdf['url'].split('://')[1] in page
        text=subprocess.check_output(['pdftotext','-layout',str(Path(raw)/(n+'.pdf')),'-'])
        binding=re.sub(r'\s','',text.decode())
        assert c in binding and all(x in binding for x in checks),n
        edition=re.search('公告编号[：:]([0-9-]+)',binding)
        articles.append(dict(symbol=c,day=t,edition=edition.group(1) if edition else None,receipt=pdf['knownAt'],file=n+'.pdf',
            checks=checks,textSha256=H(text),pdfSha256=pdf['sha256'],url=pdf['url']))
    paired,payload=load(raw,'core-independent.json')
    independent={row['code'][3:]:{x[0]:x for x in row['hq']} for row in json.loads(payload.decode('gb18030')) if row['status']==0}
    reports=json.loads((Path(out)/'history.json').read_text())
    days=sorted({x['交易日期'] for f in Path(local).glob('quotes2026-*.csv') if f.stem[-10:]>='2026-11-16'
                 for x in read(local,f.stem) if x['交易日期']>='2026-11-16'})
    assert len(days)==30
    observations=defaultdict(dict)
    by_symbol={}
    volumes=[]
    venue={x['交易日期']:x for f in Path(local).glob('quotes2026-*.csv') if f.stem[-10:]>='2026-11-16'
        for x in read(local,f.stem) if x['证券代码']=='002771'}
    for report in reports['rows']:
        c=report['symbol']
        b=(Path(local)/('frozen-'+c+'.json')).read_bytes()
        assert H(b)==report['hash']
        data=json.loads(b)
        assert data['priceBasis']=='unadjusted' and data['stock']['symbol']==c
        bars={r['date']:r for r in data['stock']['bars']}
        assert len(bars)==len(data['stock']['bars'])
        expected=set(days)-({'2026-12-01','2026-12-02','2026-12-03'} if c=='603030' else set())
        assert set(independent[c])==expected=={d for d in bars if d>=days[0]}
        strikes=[]
        for t in sorted(expected):
            r=bars[t];line=independent[c][t]
            for ix,field in [(1,'open'),(2,'close'),(5,'low'),(6,'high')]:
                assert number(line[ix])==D(str(r[field]))
                if c=='002771':
                    assert number(venue[t][{1:'开盘',2:'今收',5:'最低',6:'最高'}[ix]])==number(line[ix])
            diff=r['volume']-100*int(line[7])
            if diff:volumes.append(dict(code=c,day=t,tencentMinusSohuShares=diff))
            z=number(line[2])
            prior=z-number(line[3])
            assert prior>0
            ret=(z/prior-1)*100
            if t!='2026-11-16':
                assert prior==D(str(bars[max(d for d in bars if d<t)]['close'])),(c,t)
            observations[t][c]=ret
            if '2026-11-17'<=t<='2026-11-20':
                strikes.append(dict(day=t,up=z==band(prior,1000),down=z==band(prior,-1000),dailyReturnPct=round6(ret)))
        assert len(strikes)==4 and all(x['up'] for x in strikes[:3])
        assert strikes[-1]['up']==(c!='603030') and strikes[-1]['down']==(c=='603030')
        by_symbol[c]=dict(sessions=len(expected),matchingOhlc=len(expected),nov17Through20=strikes)
    data=[]
    for t in days:
        pair=observations[t]
        average=sum(pair.values())/len(codes) if len(pair)==len(codes) else None
        data.append(dict(day=t,period='preceding' if t<'2026-11-20' else 'original' if t<='2026-12-07' else 'extension',
            **{c:round6(pair.get(c)) for c in codes},completeMeanPct=round6(average)))
    original=[x for x in data if x['period']=='original']
    assert len(original)==12
    assert sum(x['completeMeanPct'] is not None for x in original)==9
    anchor=next(r['day'] for r in original if r['completeMeanPct'] is not None and r['completeMeanPct']<0)
    assert anchor=='2026-12-04'
    summary=dict(codes=codes,observedAsOf='2026-12-26',fixed='2026-11-20 through 2026-12-07',
       extendedThrough='2026-12-25',source='Two vendor displays. Common upstream not excluded. SZSE third check only 002771.',
       earlierBasis='All three named issuers disclosed abnormal trading on 11/19 for 11/17–18. All closed at the upper limit on 11/17–19.',
       proofBoundary='Retrospective ladder proxy. Not the original strategy classification or evidence that FAYO had these observations then.',
       prices=by_symbol,sessionsOriginal=12,securitiesOriginal=36,matchedOHLCOriginal=33,announcedSuspensionsOriginal=3,
       matchedOHLCTotal=sum(x['sessions'] for x in by_symbol.values()),volumeDifferences=volumes,
       zeroThreshold='Equal-weight daily unadjusted returns only when all three observed. Preserve prior 0% threshold. No interpolation.',
       firstNegative=anchor,announcements=articles,secondReadAt=paired['knownAt'],secondSourceHash=paired['sha256'],
       priceVersion=H(payload+json.dumps(reports,sort_keys=True).encode()))
    write_csv(out,'recovery.csv',data)
    write_json(out,'recovery.json',summary)
    print(summary['matchedOHLCTotal'],summary['firstNegative'],len(volumes),len(articles))
if __name__=='__main__':run(*sys.argv[1:])
