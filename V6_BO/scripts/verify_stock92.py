"""UI05. Independent daily bar and canvas check from market overview through real navigation."""
import json,datetime,os
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_pages85 import prepare,wait_for_scan

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(editor,base,token)['closeScan']
    day,snapshot=scan['day'],scan['snapshotId']
    results=[]
    expect.set_options(timeout=22000)
    for page,role,key,index in [(viewer,'view',visitor,0),(editor,'edit',token,1)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        page.add_init_script("""const rect=CanvasRenderingContext2D.prototype.strokeRect;
          CanvasRenderingContext2D.prototype.strokeRect=function(...args){
            if(this.canvas.id==='chart')window.drawn=(window.drawn||0)+1;
            return rect.apply(this,args);
          }""")
        reads=[]
        page.on('request',lambda r:reads.append(r.url.split('?')[0].split('/')[-1]) if any(r.url.startswith(base+'/api/'+k+'?') for k in ('kline','analyze')) else None)
        page.goto(base+'/nova/index.html#/pulse/market-overview',wait_until='domcontentloaded')
        page.locator('[data-close-market-batch="'+snapshot+'"]').get_by_role('link',name='查看同批扫描回执').click()
        with page.expect_response(lambda r:'/api/v6/matches?' in r.url and 'scope=close' in r.url) as batch:
            page.get_by_role('button',name='查看本批六条件与命中').click()
        pool=batch.value.json()
        assert pool['snapshotId']==snapshot
        row=pool['items'][index]
        code=row['code']
        host=page.locator('[data-close-scan=matches] [data-close-code="'+code+'"]')
        host.locator('summary').click()
        with page.expect_response(lambda r:'/api/analyze?' in r.url and snapshot in r.url) as a,page.expect_response(lambda r:'/api/kline?' in r.url and snapshot in r.url) as k:
            host.get_by_role('button',name='查看个股').click()
        chart,detail=k.value.json(),a.value.json()
        assert chart['code']==detail['code']==code and chart['closeSnapshotId']==detail['closeSnapshotId']==snapshot
        print(code,chart.get('currentQuote',{}).get('quoteRecordId'),detail['currentQuote']['quoteRecordId'],flush=True)
        assert chart['currentQuote']['quoteRecordId']==row['quoteRecordId']==detail['currentQuote']['quoteRecordId']
        dates=[datetime.date.fromisoformat(r['date']) for r in chart['rows']]
        assert dates==sorted(set(dates)) and str(dates[-1])==day and row['price']==chart['rows'][-1]['close']
        raw=next(Path(d)/f'{code}.json' for d in os.environ['V6_CLOSE_HISTORY_DIR'].split(':') if (Path(d)/f'{code}.json').exists())
        source=json.loads(raw.read_text())
        rawrows=source['rows'][-len(dates):]
        assert all(r[f]==orig[f] for r,orig in zip(chart['rows'],rawrows,strict=True) for f in ['date','open','high','low','close'])
        expect(page.locator('#metaStock')).to_contain_text('个股 '+code)
        expect(page.locator('#metaKline')).to_contain_text('周期=day')
        reads.clear()
        groups=dict(day=dates,week={d.isocalendar()[:2] for d in dates},month={(d.year,d.month) for d in dates},year={d.year for d in dates})
        counts={}
        for period in ['week','month','year','day']:
            page.evaluate('window.drawn=0')
            page.locator('#selPeriod').select_option(period)
            expect(page.locator('#metaKline')).to_contain_text('周期='+period)
            expect(page.locator('#metaKline')).to_contain_text('聚合 '+str(len(groups[period]))+' 根')
            counts[period]=page.evaluate('window.drawn')
            assert counts[period]==len(groups[period]),counts
        assert not reads,reads
        page.locator('#btnScanBack').click()
        expect(host.get_by_role('button',name='查看个股')).to_be_visible()
        results.append(dict(role=role,width=page.viewport_size['width'],code=code,price=row['price'],source=source['src'],
            quoteRecordId=row['quoteRecordId'],candles=counts,rawOHLC=True,repeatReads=0,returned=True))
        print(results[-1],flush=True)
    assert not events.read_text()
    return dict(day=day,snapshot=snapshot,rows=results,pushCalls=0,historicalOnly=True)
if __name__=='__main__':
    main(verify,prepare)
