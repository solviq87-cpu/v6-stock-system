"""ACT02/04/07: actual archived close batch with both display clocks replaying preopen."""
import json,subprocess
from verify_flow55 import MATCHES,is_close_response,checked_receipt
from pathlib import Path
from unittest.mock import patch
from verify_pages85 import main,prepare,local_pair,wait_for_scan,expect

start_at='2026-12-22T09:05:00+08:00'

def replay(launch):
    def start(*args,**kwargs):
        spawn=subprocess.Popen
        def hook(cmd,*a,**kw):
            if cmd==['node','server.js']:
                root=Path(kw['cwd'])
                assert root==args[0] and kw['env']['V6_ISOLATED_BOOT_SMOKE']=='1'
                (root/'preopen.cjs').write_text("""
const Original=Date,offset=Original.now()-Original.parse('%s');
global.Date=class extends Original{
  constructor(...args){super(...(args.length?args:[Original.now()-offset]))}
  static now(){return Original.now()-offset}
};
"""%start_at)
                cmd=['node','--require','./preopen.cjs','server.js']
            return spawn(cmd,*a,**kw)
        with patch.object(subprocess,'Popen',hook):
            return prepare(launch)(*args,**kwargs)
    return start

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    print(meta['snapshotId'],flush=True)
    views=[]
    events=root/'wash-events'
    events.write_text('')
    for p,url,role,key in [(editor,'/','edit',token),(viewer,'/m','view',visitor)]:
        p.set_default_timeout(12000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        p.clock.install(time='2026-12-22T09:06:00+08:00')
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        p.goto(base+url,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话')
        def click(node):
            node.tap() if role=='view' else node.click()
        click(p.locator('[data-go=opp]:visible').first)
        with p.expect_response(lambda r:is_close_response(r,MATCHES,meta['day'])) as response:
            click(p.locator('#poolTabs [data-pool="10"]'))
        matches=checked_receipt(response.value,meta)['items']
        panel=p.locator('#poolClose')
        rows=panel.locator('[data-close-code]')
        expect(rows).to_have_count(meta['counts']['matched'],timeout=25000)
        row=panel.locator('[data-close-code="600797"]')
        code=row.get_attribute('data-close-code')
        initial=rows.evaluate_all('rs=>rs.map(r=>r.dataset.closeCode)')
        assert initial==[x['code'] for x in matches] and len(initial)==len(set(initial))
        condition='2'
        filtered=[x['code'] for x in matches if any(str(h['id'])==condition for h in x['hit'])]
        assert 0<len(filtered)<len(initial) and code in filtered
        panel.locator('select').first.select_option(condition)
        button=row.get_by_role('button',name='查看个股',include_hidden=True)
        summary=row.locator('summary').first
        expect(button).not_to_be_visible()
        collapsed=row.bounding_box()['height']
        click(summary)
        expect(button).to_be_visible()
        expect(row).to_contain_text(condition+' 命中')
        expanded=row.bounding_box()['height']
        assert expanded>collapsed
        click(summary)
        expect(button).not_to_be_visible()
        click(summary)
        expect(button).to_be_visible()
        button.evaluate("b=>b.scrollIntoView({block:'center',behavior:'instant'})")
        def state():
            return panel.evaluate("""p=>({filter:p.querySelector('select').value,
                visible:[...p.querySelectorAll('[data-close-code]:not([hidden])')].map(r=>r.dataset.closeCode),
                expanded:[...p.querySelectorAll('[data-close-code][open]')].map(r=>r.dataset.closeCode),
                tab:document.querySelector('#poolTabs .active').dataset.pool,scroll:scrollY})""")
        p.wait_for_timeout(450)
        before=state()
        assert before['visible']==filtered and before['filter']==condition
        assert before['expanded']==[code] and before['scroll']>0
        click(button)
        stock=p.locator('#view-stock')
        expect(stock).to_be_visible()
        expect(p.locator('#stockCode')).to_have_text(code)
        expect(p.locator('#stockMeta')).to_contain_text(meta['snapshotId'])
        def restored():
            expect(panel).to_be_visible()
            p.wait_for_timeout(500)
            expect(button).to_be_visible()
            after=state()
            assert after==before,(before,after)
            return after
        p.go_back()
        back=restored()
        p.go_forward()
        expect(stock).to_be_visible()
        expect(p.locator('#stockCode')).to_have_text(code)
        expect(p.locator('#stockMeta')).to_contain_text(meta['snapshotId'])
        click(p.locator('#stockBack'))
        returned=restored()
        # A new list cancels the selection: forward must not revive it.
        click(p.locator('#poolTabs [data-pool="0"]'))
        expect(p.locator('#poolTabs .active')).to_have_attribute('data-pool','0')
        p.go_forward()
        expect(stock).not_to_be_visible()
        expect(p.locator('#view-opp')).to_be_visible()
        views.append(dict(switchedPoolRejected=True,width=p.viewport_size['width'],role=role,entry=url,code=code,
                          beforeCount=len(initial),afterCount=len(filtered),collapsedHeight=collapsed,expandedHeight=expanded,
                          contentVisible=True,collapseHidesContent=True,saved=before,back=back,forward=code,returned=returned))
        p.close()
    assert not events.read_text()
    return dict(views=views,day=meta['day'],snapshot=meta['snapshotId'],displayReplay=start_at,browserReplay='2026-12-22T09:06:00+08:00',pushCalls=0,physicalDevice=False)

if __name__=='__main__':main(verify,replay)
