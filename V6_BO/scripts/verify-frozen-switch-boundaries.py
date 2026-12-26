"""Return original results after a newer search or navigation. Swap two real K-line responses."""
import json,re
from verify_pages85 import main,prepare,local_pair,wait_for_scan,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    results=[]
    for p,entry,role,key in [(editor,'/','edit',token),(viewer,'/m','view',visitor)]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        p.goto(base+entry,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话')
        def click(node):
            node.tap() if p.viewport_size['width']==390 else node.click()
        click(p.locator('#searchBtn'))
        box=p.locator('#searchInput')
        rows=p.locator('#searchResults [data-stock]')
        def delay(pattern,trigger):
            saved=[]
            def hold(r):
                res=r.fetch()
                assert res.ok
                saved.append((r,res))
            p.route(pattern,hold,times=1)
            trigger()
            for _ in range(120):
                if saved:return saved[0]
                p.wait_for_timeout(50)
            raise AssertionError('no original response')
        def release(pair):
            r,res=pair
            with p.expect_response(res.url):
                r.fulfill(response=res)
            p.wait_for_timeout(250)
        search=delay('**/api/search?*',lambda:box.fill('600276'))
        box.fill('600410')
        target=rows.filter(has_text='600410').first
        expect(target).to_be_visible()
        release(search)
        expect(rows.filter(has_text='600276')).to_have_count(0)
        analyzed=delay('**/api/analyze?*',lambda:click(target))
        assert analyzed[1].json()['code']=='600410'
        click(p.locator('#stockBack'))
        release(analyzed)
        expect(p.locator('#view-stock')).not_to_be_visible()
        click(p.locator('#searchBtn'))
        box.fill('600276')
        pat=re.compile(r'/api/kline\?')
        first=delay(pat,lambda:click(rows.filter(has_text='600276').first))
        assert first[1].json()['code']=='600276'
        release(first)
        expect(p.locator('#chartReadout')).to_contain_text('45.17')
        box.fill('600797')
        second=delay(pat,lambda:click(rows.filter(has_text='600797').first))
        assert second[1].json()['code']=='600797'
        second[0].fulfill(response=first[1])
        expect(p.locator('#chartReadout')).to_contain_text('K线返回股票与所选股票不一致')
        expect(p.locator('#kline [data-candle]')).to_have_count(0)
        click(p.locator('#kTabs [data-k=day]'))
        expect(p.locator('#chartReadout')).to_contain_text('收 9.45')
        results.append(dict(role=role,width=p.viewport_size['width'],lateSearchIgnored=True,
                            stayedAway=True,wrongChartRejected=True,retry='600797'))
        p.close()
    return dict(snapshot=meta['snapshotId'],results=results,scope='wrong reply delivered only for rejection')

if __name__=='__main__':main(verify,prepare)
