"""Read the supplied provider union on a cold, disposable copy of the actual server."""
import hashlib,json,shutil,sys,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from verify_restore61 import instance,local_pair

def exercise(browser,root,base,password,source):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    assert events.read_text() in ('push;push;','push;','')
    events.write_text('')
    rows=source['reviewPool']
    day=source['reviewMeta']['tradeDate']
    assert day=='2026-12-18' and len(rows)==len({r['code'] for r in rows})==57
    assert all(r['reasonDateStatus']=='matched' and r['reasonTradeDate']==day and r['reasonSource']=='cls' for r in rows)
    def tags(r):
        return set(r['sectorTags']+[r['sector']])-{''}
    result=dict(day=day,scope='retained-provider-union',wholeMarketCertified=False,live=False,roles={})
    for page,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        page.set_default_timeout(10000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.on('pageerror',lambda error:print(str(error)[:120],file=sys.stderr))
        page.goto(base+'/nova/index.html#/pulse/review-details',wait_until='domcontentloaded')
        pool=page.locator('[data-source-review]')
        expect(pool).to_have_count(1)
        pool.locator(':scope > summary').click()
        expect(pool.get_by_text('本次启动尚未重新核验',exact=False).first).to_be_visible()
        cards=pool.locator('section:has(.fy-stock-card)')
        def codes():
            return cards.locator('.fy-stock-card').evaluate_all('(nodes)=>nodes.map(n=>n.dataset.code)')
        seen=[]
        peers=0
        next_button=pool.get_by_role('button',name='下一页',exact=True)
        prev_button=pool.get_by_role('button',name='上一页',exact=True)
        expect(prev_button).to_be_disabled()
        for ix in range(3):
            expected=rows[ix*25:(ix+1)*25]
            expect(cards).to_have_count(len(expected))
            assert codes()==[r['code'] for r in expected]
            seen.extend(codes())
            read=cards.evaluate_all("""nodes=>nodes.map(n=>({
                level:n.querySelector('header p').textContent,body:n.innerText,
                cause:Array.from(n.querySelectorAll(':scope > p')).find(x=>x.textContent.startsWith('涨停原因：'))?.textContent,
                peers:Array.from(n.querySelectorAll(':scope > details:first-of-type button'),x=>x.textContent)
            }))""")
            for r,got in zip(expected,read,strict=True):
                level={1:'首板',2:'二板',3:'3连板'}[r['limitUpCount']]
                assert got['level'].startswith(level)
                assert got['cause']=='涨停原因：'+r['reason'].strip()
                for needle in ('保留旧来源证据','原因来源本次未确认','原因来源 财联社'):
                    assert needle in got['body'],(needle[:40],got['body'][:450])
                related={q['code'] for q in rows if q['code']!=r['code'] and tags(q)&tags(r)}
                assert len(related)==len(got['peers']) and all(any(c in text for text in got['peers']) for c in related),(r['code'],len(related),len(got['peers']),got['peers'][:2],got['body'][-165:])
                peers+=len(related)
            if ix<2:next_button.click()
        expect(next_button).to_be_disabled()
        prev_button.click()
        assert codes()==seen[25:50]
        st=pool.get_by_label('筛选复盘 ST 范围')
        for value,flag in [('st',True),('non-st',False)]:
            st.select_option(value)
            assert codes()==[r['code'] for r in rows if r['isST'] is flag][:25]
        st.select_option('all')
        sector=pool.get_by_label('筛选复盘板块')
        tag=max(set().union(*map(tags,rows)),key=lambda t:(sum(t in tags(r) for r in rows),t))
        sector.select_option(tag)
        selected=[r['code'] for r in rows if tag in tags(r)]
        assert codes()==selected[:25]
        sector.select_option('')
        search=pool.get_by_label('搜索每日复盘')
        search.fill(rows[-1]['code'])
        assert codes()==[rows[-1]['code']]
        search.fill('ABSENT_RECORD_CHECK')
        expect(cards).to_have_count(0)
        search.fill('')
        assert codes()==seen[:25]
        result['roles'][role]=dict(stockCount=len(seen),orderedSHA256=hashlib.sha256(','.join(seen).encode()).hexdigest(),
            peers=peers,pages=[25,25,7],reasons=57,st=sum(r['isST'] for r in rows),sector=tag,matches=len(selected),
            viewport=page.viewport_size,held=True,searchReset=True)
    assert not events.read_text()
    return result

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp)/'app'
    root.mkdir()
    archive=Path(sys.argv[1])
    archive=Path(shutil.copyfile(archive,root/'ztPool_snapshot.json'))
    with instance(root) as (base,password):
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
        result=exercise(browser,root,base,password,json.loads(archive.read_text()))
        result['sha256']=hashlib.sha256(archive.read_bytes()).hexdigest()
        print(json.dumps(result,ensure_ascii=False,indent=2))
        browser.close()
