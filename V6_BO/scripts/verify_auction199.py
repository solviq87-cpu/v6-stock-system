"""FN017 REVIEW08. Read the retained minute buckets on the original review route."""
import json,sys,time,hashlib
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    data=(Path(sys.argv[2])/'auction_log.json').read_bytes()
    rows=json.loads(data)
    chosen=[r for r in rows if r['ticks']]+[next(r for r in rows if not r['ticks'])]
    assert len(rows)==len(set(r['code'] for r in rows))==43 and len(chosen)==11
    files=[root/'auction_log.json',root/'durable/auction_log.json']
    for p in files:p.parent.mkdir(exist_ok=True);p.write_bytes(data)
    events=root/'wash-events'
    events.write_text('')
    roles={}
    for page,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/opportunities/auction')
        page.get_by_role('button',name='查看竞价复盘',exact=True).click()
        counts={}
        for row in chosen:
            code=row['code']
            page.get_by_role('button',name='读取最近竞价流水',exact=True).click()
            expect(page.locator('[data-auction-log]')).to_have_count(43)
            with page.expect_response(lambda r:'/api/auction-review?' in r.url) as resp:
                page.get_by_role('button',name='复盘 '+code,exact=True).click()
            review=resp.value.json()
            assert review['signal']==row and review['outcome']['pending']
            assert review['reviewScope']==('opening' if row['auctionSignalEvidence']['phase']==3 else 'indicative')
            expect(page.get_by_text('次日待生成',exact=True)).to_be_visible()
            panel=page.locator('[data-auction-minutes]')
            expect(panel).to_be_visible()
            assert all(t in panel.inner_text() for t in row['why']+row['risk'])
            if row['ticks']:
                bars=row['ticks']['bars']
                assert review['minuteArchive']==dict(status='archived',minutes=bars,preClose=row['ticks']['preClose'],gaps=0)
                expect(panel.locator('svg circle')).to_have_count(len(bars))
                panel.locator('summary').click()
                values=panel.locator('tbody tr').evaluate_all('a=>a.map(x=>Array.from(x.cells,c=>c.textContent))')
                assert [(t,float(p),float(h),float(l)) for t,p,h,l in values]==[(b['t'],b['price'],b['high'],b['low']) for b in bars]
                counts[code]=len(values)
            else:
                assert '未留存该股竞价分时' in panel.inner_text() and not panel.locator('svg').count()
                counts[code]=0
            page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
        assert all(p.read_bytes()==data for p in files)
        roles[role]=dict(width=page.viewport_size['width'],unchanged=True,counts=counts,pending=True,at=int(time.time()*1000))
    assert not events.read_text()
    return dict(archiveHash=hashlib.sha256(data).hexdigest(),rows=chosen,roles=roles,total=len(rows),finalOutcomeVerified=False)
if __name__=='__main__':main(verify)
