"""MD21/24. Recompute both denominators from the five original sessions."""
from decimal import Decimal
import hashlib,json,os
from pathlib import Path
from urllib.parse import urlsplit



def check_values(q,v,prior,minutes,screen,live):
    # Compare original shares and percent points, not rounded screen values.
    D=lambda x:Decimal(str(x))
    if len(prior)!=5 or len({r['date'] for r in prior})!=5:return
    if (any(r['date']>=q['tradeDate'] or not isinstance(r['volumeShares'],int) or r['volumeShares']<=0 or
            r.get('turnover') is None or r['turnover']<0 for r in prior) or
            v['historyThrough']!=prior[-1]['date'] or v['quoteAt']!=q['quoteAt'] or v['unit']!='shares'):return
    mean=sum(D(r['volumeShares']) for r in prior)/5
    turnover=sum(D(r['turnover']) for r in prior)/5
    if not turnover or not minutes:return
    ratio=D(q['volumeShares'])*240/mean/D(minutes)
    multiple=D(q['turnover'])/turnover
    field='liveVolumeRatio' if live else 'dayVolumeMultiple'
    for name,value,unit in [('avgVolume5',mean,' 股'),('avgTurnover5',turnover,'%'),
                            (field,ratio,' 倍'),('turnoverMultiple',multiple,' 倍'),
                            ('tradingMinutes',D(minutes),' 分钟')]:
        if v.get(name) is None or abs(D(v[name])-value)>D('.000000501') or str(v[name])+unit not in screen:return
    if ('成交量 '+str(q['volumeShares'])+' 股' not in screen or '换手率 '+str(q['turnover'])+'%' not in screen or
            ('盘中量比 ' if live else '盘后复算量比 ')+str(v[field])+' 倍' not in screen or
            '换手率倍数 '+str(v['turnoverMultiple'])+' 倍' not in screen):return
    return dict(code=q['code'],quoteAt=q['quoteAt'],historyAt=v['historyReceivedAt'],screen=screen,
                baseline=[{k:r[k] for k in ('date','volumeShares','turnover')} for r in prior])


def verify(browser,base,password,root):
    from verify_pages85 import local_pair,wait_for_scan,expect
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    events=root/'wash-events'
    events.write_text('')
    folder=Path(os.environ['FAYO_DATA_ROOT'])
    raw=(folder/'fayo-history'/(meta['day']+'.json')).read_bytes()
    quotes={q['code']:q for q in json.loads(raw)['snapshot']['stocks']}
    views=[]
    for width,entry,role,key in [(1440,'/','edit',token),(390,'/m','view',visitor)]:
        touch=width==390
        p=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=touch,is_mobile=touch)
        p.set_default_timeout(12000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        p.goto(base+entry,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话')
        def click(node):
            node.tap() if touch else node.click()
        click(p.locator('#searchBtn'))
        cases=[]
        for code in ['600276','600410','600797']:
            p.locator('#searchInput').fill(code)
            with p.expect_response(lambda r:urlsplit(r.url).path=='/api/analyze') as a,p.expect_response(lambda r:urlsplit(r.url).path=='/api/kline') as k:
                click(p.locator('#searchResults [data-stock]').filter(has_text=code).first)
            chart=k.value.json()
            data=a.value.json()
            q=data['currentQuote']
            assert data['closeSnapshotId']==chart['closeSnapshotId']==meta['snapshotId']
            assert chart['code']==q['code']==code
            assert quotes[code]['volumeUnit']=='lots' and quotes[code]['volume']*100==q['volumeShares']
            assert q['turnover']==quotes[code]['turnover'] and q['volumeStats']['liveVolumeRatio'] is None
            review=q['closeReview']
            v=review['volumeStats']
            assert v['historyReceivedAt']==chart['dataQuality']['receivedAt']>q['quoteAt']
            assert v['liveVolumeRatio'] is None and review['retrospective'] and not review['canTrade']
            source=(folder/'ths-close'/(code+'.json')).read_bytes()
            archive=json.loads(source)
            prior=[dict(date=r['date'],volumeShares=r['reportedVolumeShares'],turnover=r['turnover'])
                   for r in archive.get('history',archive)['rows'] if r['date']<meta['day']][-5:]
            expect(p.locator('#stockCode')).to_have_text(code)
            expect(p.locator('#stockVolume')).to_be_visible()
            text=p.locator('#stockVolume').inner_text()
            check=check_values(q,v,prior,240,text,False)
            assert check,text
            if 'head' in archive:
                wire=archive['head']['raw']
                shares=int(Decimal(json.loads(wire[wire.index('(')+1:wire.rindex(')')])['items']['13']))
            else:shares=archive['rows'][-1]['reportedVolumeShares']
            assert shares==chart['rows'][-1]['volumeShares']
            click(p.locator('#kline [data-candle]').last.locator('rect').first)
            expect(p.locator('#chartReadout')).to_contain_text('成交量 '+str(shares)+' 股')
            cases.append(dict(check,dailyShares=shares,sourceHash=hashlib.sha256(source).hexdigest()))
            print(width,code,text,shares,flush=True)
        views.append(dict(width=width,entry=entry,role=role,cases=cases))
        p.close()
    assert 'push' not in events.read_text()
    return dict(inputHash=hashlib.sha256(raw).hexdigest(),day=meta['day'],snapshot=meta['snapshotId'],views=views,live=False)


if __name__=='__main__':
    from verify_pages85 import main,prepare
    main(verify,prepare)
