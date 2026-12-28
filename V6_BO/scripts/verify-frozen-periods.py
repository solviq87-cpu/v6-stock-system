"""Frozen chart controls on actual close receipts. Only the interrupted request is injected."""
import json,re
from verify_pages85 import main,local_pair,wait_for_scan,expect,chart_ticks,chart_preopen,chart_clock

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    results=[]
    for p,entry,role,key in [(editor,'/','edit',token),(viewer,'/m','view',visitor)]:
        if role=="view":p.set_viewport_size(dict(width=375,height=930))
        chart_clock(p)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        p.goto(base+entry,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话')
        def click(node):
            node.tap() if p.viewport_size['width']<500 else node.click()
        origin=p.locator('.view.active').get_attribute('id')
        click(p.locator('#searchBtn'))
        p.locator('#searchInput').fill('600276')
        pat=re.compile(r'/api/kline\?')
        read=p.locator('#chartReadout')
        bars=p.locator('#kline [data-candle]')
        tab=lambda mode:p.locator('#kTabs [data-k='+mode+']')
        with p.expect_response(pat) as resp:
            click(p.locator('#searchResults [data-stock]').filter(has_text='600276').first)
        d=resp.value.json()
        assert d['code']=='600276' and d['historicalOnly']
        expect(p.locator('#stockCode')).to_have_text('600276')
        expect(read).to_contain_text('收 45.17')
        target=p.locator('.view.active').get_attribute('id')
        assert target=='view-stock' and origin!=target
        dates=[r['date'] for r in d['rows']]
        assert dates==sorted(set(dates)) and dates[-1]==meta['day']
        assert all(r.get('code',d['code'])==d['code'] for r in d['rows'])
        click(bars.first)
        old=read.inner_text()
        assert '当根' in old
        p.route(pat,lambda r:r.abort(),times=1)
        click(tab('month'))
        expect(p.locator('#kMeta')).to_have_text('error · 未接通')
        expect(bars).to_have_count(0)
        assert '当根' not in read.inner_text() and '最新一根' not in read.inner_text()
        expect(tab('month')).to_be_visible()
        checks=[]
        for mode,label,n in [('month','月K',7),('year','年K',4),('day','日K',10)]:
            with p.expect_response(pat) as recovered:
                click(tab(mode))
            reply=recovered.value.json()
            assert reply['code']==d['code'] and reply['rows']==d['rows']
            expect(read).to_contain_text(label)
            expect(tab(mode)).to_have_class(re.compile('active'))
            groups={}
            for row in d['rows']:groups.setdefault(row['date'][:n],[]).append(row)
            expect(bars).to_have_count(min(60,len(groups)))
            if mode!='day':
                span=list(groups.values())[-1]
                coverage=f"样本 {span[0]['date']} 至 {span[-1]['date']}（{len(span)} 根日线）"
                expect(read).to_contain_text(coverage)
            if mode!='year':
                assert bars.count()>=2
                click(bars.first)
                expect(read).to_contain_text(list(groups)[-60:][0])
            click(bars.last)
            key=list(groups)[-1]
            rows=groups[key]
            text=read.inner_text()
            if mode!='day':assert coverage in text
            assert label in text and '前复权' in text and key in text,text
            for name,value in [('开',rows[0]['open']),('高',max(x['high'] for x in rows)),
                               ('低',min(x['low'] for x in rows)),('收',rows[-1]['close'])]:
                assert name+' '+format(value,'.2f') in text,text
            assert '成交量 '+str(sum(x['volumeShares'] for x in rows))+' 股' in text
            checks.append(dict(mode=mode,count=bars.count(),selected=text,ticks=chart_ticks(p)))
        click(p.locator('#stockBack'))
        expect(p.locator('.view.active')).to_have_id(origin)
        results.append(dict(role=role,width=p.viewport_size['width'],entry=entry,returned=origin,stack=[origin,target],retryCount=1,retryVisible=True,
                            symbol=d['code'],clearedOnFailure=True,retried=True,checks=checks))
        p.close()
    return dict(displayReplay="2026-12-22T09:05:00+08:00",browserReplay="2026-12-22T09:06:00+08:00",live=False,snapshot=meta['snapshotId'],day=meta['day'],results=results,physicalDevice=False)

if __name__=='__main__':main(verify,chart_preopen)
