"""POOL22/RT095. Verify private pool access and missing archives on the original closed-session pages."""
import json,runpy
from pathlib import Path
from verify_brief58 import main,local_pair,expect
prepare=runpy.run_path(str(Path(__file__).with_name('verify-breadth-archive.py')))['prepare']

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/shortline'
    s=editor.request.get(base+'/api/state',headers=headers).json()
    assert s['closeSession']['archiveOnlyRead'] and s['localCloseBreadth']['observed']>0
    checks=[]
    for role,auth in [('anonymous',origin),('view',dict(origin,Authorization='Bearer '+visitor))]:
        for suffix in ['', '?archiveOnly=1','?scope=close']:
            r=viewer.request.get(url+suffix,headers=auth)
            d=r.json()
            print(role,suffix,r.status,list(d),flush=True)
            assert d.get('locked') and not {'items','candidates','screening','evidence','snapshotDay'}.intersection(d)
            checks.append(dict(role=role,query=suffix,locked=True,fields=sorted(d)))
    pages=[]
    for p,role,key,path in [(editor,'edit',token,'/'),(viewer,'view',visitor,'/m')]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+path,wait_until='domcontentloaded')
        p.locator('[data-go=opp]:visible').first.click(timeout=12000)
        tab=p.locator('#poolTabs [data-pool="21"]')
        calls=[]
        p.on('request',lambda r:calls.append(r.method) if any(r.url.startswith(base+'/api/'+name) for name in ('shortline','preseal','wash-trend')) else None)
        tab.tap() if role=='view' else tab.click()
        panel=p.locator('#poolList')
        if role=='view':
            expect(panel).to_contain_text('编辑')
            for i in (19,20,21):
                p.locator(f'#poolTabs [data-pool="{i}"]').tap()
                expect(p.locator('#poolStamp')).to_have_text('仅编辑可见')
            assert not calls
        else:
            expect(p.locator('#poolSrc')).to_contain_text("opportunities('shortline')")
            expect(p.locator('#poolStamp')).to_have_text('未判定')
            assert '零命中' not in panel.inner_text()
        print(role,calls,panel.inner_text()[:100],flush=True)
        pages.append(dict(role=role,path=path,calls=calls,text=panel.inner_text()[:160]))
    assert not events.read_text()
    return dict(day=s['localCloseBreadth']['day'],observed=s['localCloseBreadth']['observed'],
                checks=checks,pages=pages,notifications=0,positiveCandidatesVerified=False)
if __name__=='__main__':
    main(verify,prepare)
