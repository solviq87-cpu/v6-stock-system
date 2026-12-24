"""RT004 FN016. Reopen an actual mirrored auction archive in a fresh local instance."""
import json,sys,time,hashlib
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    data=Path(sys.argv[2]).read_bytes()
    rows=json.loads(data)
    assert len(rows)==25 and len(set(r['code'] for r in rows))==25
    by_code={r['code']:r for r in rows}
    assert {r['date'] for r in rows}=={'20261221'}
    sample=next(r for r in rows if r['auctionSignalEvidence']['phase']==3)
    url=base+'/api/auction-review?code='+sample['code']+'&date=2026-12-21'
    files=[root/'auction_log.json',root/'durable/auction_log.json']
    for p in files:p.parent.mkdir(exist_ok=True);p.write_bytes(data)
    events=root/'wash-events'
    events.write_text('')
    anon=browser.new_context()
    assert anon.request.get(url,headers=origin).json()['locked']
    anon.close()
    roles={}
    for page,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        auth=dict(origin,Authorization='Bearer '+token)
        read=lambda:page.request.get(url,headers=auth)
        assert page.request.post(url,headers=auth,data={}).status==405
        assert not page.request.get(url+'&code='+sample['code'],headers=auth).json()['ok']
        files[0].write_text('{')
        assert read().json()['archiveCoverage']=='partial'
        files[1].write_text('{')
        failure=read().json()
        assert not failure['ok'] and 'signal' not in failure
        for p in files:p.write_bytes(data)
        recovered=read()
        assert 'no-store' in recovered.headers['cache-control'] and recovered.json()['signal']==sample
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/opportunities/auction')
        page.get_by_role('button',name='查看竞价复盘',exact=True).click()
        with page.expect_response(lambda r:'/api/auction-log?' in r.url) as resp:
            page.get_by_role('button',name='读取最近竞价流水',exact=True).click()
        result=resp.value.json()
        assert result['count']==len(rows)==len(result['items']) and result['conflictCount']==result['unavailableArchives']==0
        expect(page.locator('[data-auction-log]')).to_have_count(len(rows))
        expect(page.get_by_text('撮合前指示价 7 条',exact=False).first).to_be_visible()
        expect(page.get_by_text('共 18 条留档',exact=False).first).to_be_visible()
        for item in result['items']:
            code=item['code']
            raw=by_code[code]
            assert all(item[k]==v for k,v in raw.items()) and item['outcome']['pending']
            phase=raw['auctionSignalEvidence']['phase']
            assert item['reviewScope']==('opening' if phase==3 else 'indicative')
            line=page.locator('[data-auction-log="'+code+'"]').inner_text()
            assert raw['name'] in line and ('撮合后开盘观察' if phase==3 else '撮合前指示价') in line
        page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
        with page.expect_response(lambda r:'/api/auction-review?' in r.url) as resp:
            page.get_by_role('button',name='复盘 '+sample['code'],exact=True).click()
        review=resp.value.json()
        assert review['signal']==sample and review['reviewScope']=='opening' and review['sigDay'] is None and review['outcome']['pending']
        expect(page.get_by_text('次日待生成',exact=True)).to_be_visible()
        expect(page.get_by_text('撮合后开盘观察 · '+sample['code'],exact=False).first).to_be_visible()
        page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
        assert all(p.read_bytes()==data for p in files)
        roles[role]=dict(width=page.viewport_size['width'],methodDenied=405,duplicateDenied=True,partial=True,corruptRejected=True,
            restored=True,unchanged=True,total=result['count'],opening=18,indicative=7,selected=sample['code'],pending=True,at=int(time.time()*1000))
    assert 'push' not in events.read_text()
    return dict(archiveHash=hashlib.sha256(data).hexdigest(),rows=rows,anonymousLocked=True,roles=roles,finalOutcomeVerified=False)
if __name__=='__main__':main(verify)
