"""Observe authenticated Phoenix catalog, never click a mutation or accept missing data."""
import hashlib
import os
import time
from urllib.parse import urlsplit

from playwright.sync_api import expect, TimeoutError as BrowserTimeout


def audit(page, base, click, role, *, extra_reads=(), inspect=None):
    paths=[]
    def received(response):
        url=urlsplit(response.url)
        if response.url.startswith(base+'/api/'):
            paths.append((response.request.method,url.path,response.status))
    page.on('response',received)
    mobile=page.viewport_size['width']==390
    nav=page.locator('#sideDrawer' if mobile else '.desk-side')
    page.emulate_media(reduced_motion='reduce')
    def directory():
        if mobile:click(page.locator('#bottomMore'))
        group=nav.locator('.dgroup:has([data-go=more])')
        if 'open' not in group.get_attribute('class').split():
            click(group.locator('.dgroup-head'))
        button=group.locator('[data-go=more]')
        button.scroll_into_view_if_needed()
        click(button)
        expect(page.locator('#cardIndex')).to_be_visible()
    directory()
    ids=page.locator('#cardIndex [data-catalog]').evaluate_all('els=>els.map(e=>e.dataset.catalog)')
    assert sorted(ids)==[f'C{i:02}' for i in range(1,41)]
    if os.getenv('FAYO_PHOENIX_ONLY'):
        ids=[i for i in ids if i in os.environ['FAYO_PHOENIX_ONLY'].split(',')]
        assert ids
    cards={}
    for i,cid in enumerate(ids):
        if i:directory()
        button=page.locator('[data-catalog='+cid+']')
        target=button.get_attribute('data-go')
        anchor=button.get_attribute('data-anchor')
        start=len(paths)
        button.scroll_into_view_if_needed()
        click(button)
        view=page.locator('#view-'+target)
        item=cards[cid]=dict(target=target,anchor=anchor)
        if cid=="C01":
            expect(page.locator("#refreshDrawer")).to_be_visible()
            drawer=page.locator("#refreshDrawer")
            expect(drawer).to_contain_text("全市场")
            item["deadlineDisplayed"]="回调计划" in drawer.inner_text()
            item["receiptMissing"]="下一次时点未判定" in drawer.inner_text()
            item["state"]="drawer-visible"
            click(page.locator("#drawerClose"))
            continue

        try:
            view.wait_for(state='visible',timeout=1800)
        except BrowserTimeout:
            item['state']='not-visible'
            continue
        item['state']='view-only'
        if anchor and page.locator('#'+anchor).is_visible():
            item['state']='anchor-visible'
        read=view.locator('[data-card-load='+cid+']:visible').first
        if (cid in extra_reads or cid in {'C17','C20','C21','C23','C24','C26','C33','C37','C38','C40'}) and read.is_visible() and read.is_enabled():
            before=time.monotonic()
            click(read)
            box=page.locator('#cardData-'+cid)
            try:
                page.wait_for_function("""id=>{
                  let box=document.getElementById('cardData-'+id),stamp=document.getElementById('stamp-'+id);
                  return box?.innerText.trim()&&!/正在读取|待读取/.test(stamp?.innerText||'');
                }""",arg=cid,timeout=32000)
                if box.is_visible():
                    item['elapsedMs']=round((time.monotonic()-before)*1000)
                    text=box.inner_text()
                    item['status']=page.locator('#stamp-'+cid).inner_text()[:64] if page.locator('#stamp-'+cid).count() else None
                    item.update(state='readout',digest=hashlib.sha256(text.encode()).hexdigest(),length=len(text))
                    if inspect is not None:
                        inspect(cid, box, text, item)
                    if cid=='C38' and role=='view':
                        assert '涨幅异动明细仅编辑身份可见' in text
                        assert not any(path=='/api/abnormal-move' for _,path,_ in paths[start:])
                        expect(page.locator('#identityName')).to_contain_text('只读身份')
                        item['viewerStillActive']=True
                    if cid=='C23' and box.locator('#learnDailyDate').is_visible():
                        picker=box.locator('#learnDailyDate')
                        day=picker.locator('option').last.get_attribute('value')
                        initial=box.locator('[data-learning-history]+dd').inner_text()
                        calls=[]
                        def track(req):
                            if '/api/' in req.url:calls.append(urlsplit(req.url).path)
                        page.on('request',track)
                        picker.select_option(day)
                        expect(box.locator('[data-learning-history]')).to_contain_text(day)
                        picker.select_option('')
                        expect(box.locator('[data-learning-history]+dd')).to_have_text(initial)
                        page.remove_listener('request',track)
                        assert not any(path.startswith(('/api/learn','/api/decision-center/')) for path in calls)
                        item['localDateRoundTrip']=day
                    print(cid,item['state'],len(text),flush=True)
            except BrowserTimeout:
                item['state']='read-timeout'

        item['httpDuringView']=sorted(set(paths[start:]))
    page.remove_listener('response',received)
    return cards
