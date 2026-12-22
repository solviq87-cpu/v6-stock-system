"""SYS13. Break a single retained history in a disposable copy; use the unchanged server and both menus."""
from pathlib import Path
import os,shutil,time,hashlib,json
from verify_pages85 import main,prepare,local_pair,expect,wait_for_scan
from verify_flow55 import SCORES,is_close_response,checked_receipt

def setup(launch):
    original=prepare(launch)
    def start(root,*args,**kwargs):
        dirs=os.environ['V6_CLOSE_HISTORY_DIR'].split(os.pathsep)
        copy=root/'isolated-histories'
        shutil.copytree(dirs[-1],copy,symlinks=True)
        assert not any(f.is_symlink() for f in copy.rglob('*'))
        os.environ['V6_CLOSE_HISTORY_DIR']=os.pathsep.join(dirs[:-1]+[str(copy)])
        try:return original(root,*args,**kwargs)
        finally:os.environ['V6_CLOSE_HISTORY_DIR']=os.pathsep.join(dirs)
    return start

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    current=wait_for_scan(editor,base,token)['closeScan']
    day=current['day']
    code='603728'
    path=root/'isolated-histories'/(code+'.json')
    raw=path.read_bytes()
    sha=hashlib.sha256(raw).hexdigest()
    assert json.loads(raw)['code']==code and current['counts']['invalidHistory']==0
    for page,role,key in ((editor,'edit',token),(viewer,'view',visitor)):
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
    stages=[]
    def state(expected):
        deadline=time.monotonic()+40
        while time.monotonic()<deadline:
            scan=editor.request.get(base+'/api/state',headers=headers).json().get('closeScan')
            if scan and scan['counts']['evaluated']==expected:return scan
            time.sleep(.3)
        raise AssertionError('Changed history not reflected in scan')
    original=None
    for step in ('original','truncated','restored'):
        if step=='truncated':path.write_bytes(raw[:100])
        if step=='restored':path.write_bytes(raw)
        meta=state(current['counts']['evaluated']-int(step=='truncated'))
        counts=meta['counts']
        print(step,meta['snapshotId'],counts,flush=True)
        assert counts['missingHistory']==current['counts']['missingHistory']
        assert counts['invalidHistory']==int(step=='truncated')
        screens=[]
        for page,role,route,key in ((editor,'edit','/',token),(viewer,'view','/m',visitor)):
            auth=dict(origin,Authorization='Bearer '+key)
            page.goto(base+route,wait_until='domcontentloaded')
            if role=='view':
                page.locator('#bottomMore').tap()
                target=page.locator('#sideDrawer [data-anchor=card-C20]').first
                group=target.locator('xpath=../..')
                if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.tap()
                target.tap()
            else:page.locator('#deskDash button[data-anchor=card-C20]').first.click()
            with page.expect_response(lambda r:is_close_response(r,SCORES,day),timeout=20000) as fresh:
                page.locator('[data-card-load=C20]').click()
            data=checked_receipt(fresh.value,meta)
            panel=page.locator('[data-close-scan="scores"]:visible').first
            expect(panel).to_contain_text(meta['snapshotId'])
            expect(panel).to_contain_text(f"日线通过 {counts['evaluated']} · 缺失 {counts['missingHistory']} · 不符 {counts['invalidHistory']}")
            rows={r['code']:[r['score'],r['quoteRecordId'],[h['id'] for h in r['hit']]] for r in data['items']}
            shown=panel.locator('[data-close-code]').evaluate_all('els=>els.map(el=>el.dataset.closeCode)')
            assert list(rows)==shown and (code in rows)==(step!='truncated')
            if original is None:original=rows
            assert all(rows[k]==v for k,v in original.items() if k!=code)
            stale=None
            if step=='truncated':
                cursor=stages[0]['cursor']
                response=page.request.get(base+SCORES+'?scope=close&day='+day+'&cursor='+cursor,headers=auth)
                assert response.json()['ok'] is False and 'items' not in response.json()
                stale=response.status
            else:assert rows==original and meta['snapshotId']==current['snapshotId']
            page.goto(base+route,wait_until='domcontentloaded')
            if role=='view':
                page.locator('#bottomMore').click()
                group=page.locator('#sideDrawer .dgroup-head').filter(has_text='检测中心').first
                if group.get_attribute('aria-expanded')!='true':group.click()
            page.locator('#deskDash button[data-go=detect]' if role=='edit' else '#sideDrawer .dgroup.open button[data-go=detect]').first.click()
            run=page.locator('#runAllDetect')
            expect(run).to_be_enabled(timeout=22000)
            with page.expect_response(base+'/api/diag') as check:run.click()
            cov=check.value.json()['closeCoverage']
            assert cov['snapshotId']==meta['snapshotId'] and cov['scan']['knownAt']==meta['knownAt']
            assert all(cov['scan'][k]==v for k,v in counts.items() if k in cov['scan'])
            note=f"实评 {counts['evaluated']} · 日线缺失 {counts['missingHistory']} · 不符隔离 {counts['invalidHistory']} · 评分 {counts['scored']} · 已知命中 {counts['matched']} · 批次 {meta['snapshotId']}"
            expect(page.locator('#detectList')).to_contain_text(note,timeout=22000)
            if step=='truncated':
                panel=page.locator('#detectList')
                page.route(base+'/api/diag',lambda r:r.abort('connectionreset'),times=1)
                panel.locator('[data-detect]').first.click()
                expect(panel).to_contain_text('快照读取失败',timeout=18000)
                expect(panel).not_to_contain_text(meta['snapshotId'])
                with page.expect_response(base+'/api/diag') as retry:
                    panel.locator('[data-detect]').first.click()
                assert retry.value.json()['closeCoverage']==cov
                expect(panel).to_contain_text(note,timeout=22000)
            screens.append(dict(diagnostic=note,transportRecovered=step=='truncated',role=role,width=page.viewport_size['width'],rowCount=len(shown),visible=code in shown,
                unaffected=len(original)-1,rejectedCursor=stale,hash=hashlib.sha256(json.dumps(rows).encode()).hexdigest()))
        stages.append(dict(step=step,snapshot=meta['snapshotId'],counts=counts,screens=screens,cursor=data['nextCursor']))
    assert path.read_bytes()==raw and not events.read_text()
    return dict(day=day,code=code,sha256=sha,stages=stages,notifications=0,physicalDevice=False,live=False)
if __name__=='__main__':main(verify,setup)
