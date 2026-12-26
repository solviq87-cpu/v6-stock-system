"""Compare both native diagnostic views with the same authenticated response."""
import hashlib,json,shutil,sys
from datetime import datetime,timezone
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    archive=root/'external_data.json'
    url=base+'/api/diag'
    sample=None
    if len(sys.argv)>2:
        raw=Path(sys.argv[2]).read_bytes()
        f=json.loads(raw)['items']['financials']
        assert f['source']=='eastmoney' and f['coverage']=='provider-limited-latest-report-page'
        assert len({x['code'] for x in f['top']})==f['total']==5
        assert all(x['reportdate']==f['reportSeason'] and x['receivedAt']==f['receivedAt'] for x in f['top'])
        sample=dict(archiveSHA256=hashlib.sha256(raw).hexdigest(),symbols=[x['code'] for x in f['top']],
                    receivedAt=f['receivedAt'],season=f['reportSeason'],updated=f['updated'],total=f['total'])
    rows=[]
    errors=[]
    for p,role,key in [(edit,'edit',token),(view,'view',visitor)]:
        if sample:archive.write_bytes(raw)
        else:archive.unlink(missing_ok=True)
        calls=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('request',lambda r:calls.append(r.method) if r.url==url else None)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        def compare(response,phase):
            d=response.json()
            assert d['ts']==datetime.fromtimestamp(d['at']/1000,timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
            assert d['notificationArchive']['receiverDeliveryCertified'] is False
            assert d['dayGuard']['dropped']==0 and len(d['backoff']['marketRequests'])==4
            assert d['ok'] is (phase!='source-error')
            if phase=='initial':assert d['financial'] is None
            elif sample:
                assert d['financial']==dict(source=f['source'],season=f['reportSeason'],updated=f['updated'],
                                            receivedAt=f['receivedAt'],total=f['total'],stale=False)
                assert f['receivedAt']<=d['at']
            else:assert d['financial']=={'error':'financial-source-unavailable'}
            fields={k:d[k] for k in ['ok','at','ts','backoff','dayGuard','financial']}
            fields['notificationArchive.receiverDeliveryCertified']=False
            for card in ('C01','C12'):
                if card=='C01':p.locator('#refreshCapsule').click()
                elif phase!='source-error':
                    if role=='view':
                        p.locator('#bottomMore').click()
                        p.locator('#sideDrawer .dgroup-head').filter(has_text='检测中心').first.click()
                    p.locator('#deskDash button[data-go=detect]' if role=='edit' else '#sideDrawer .dgroup.open button[data-go=detect]').first.click()
                box=p.locator('[data-diag-card="'+card+'"]')
                expect(box).to_be_visible(timeout=15000)
                if not box.evaluate('el=>el.open'):box.locator(':scope > summary').click()
                for k,v in fields.items():
                    row=box.locator('[data-diag-field="'+k+'"]')
                    if k=='financial' and sample:
                        expect(row.locator('summary')).to_contain_text(f"报告期 {f['reportSeason']} · 更新 {f['updated']} · 仅披露页样本 5 家")
                    if isinstance(v,dict):row.locator('summary').click()
                    val=row.locator('[data-diag-value]')
                    expect(val).to_be_visible()
                    text=val.inner_text()
                    if isinstance(v,dict):
                        assert json.loads(text)==v
                        row.locator('summary').click()
                    else:assert text==('未提供' if v is None else str(v).lower() if isinstance(v,bool) else str(v)),(k,text)
                assert box.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
                if card=='C01':p.locator('#drawerClose').click()
            assert calls==['GET'],calls
            rows.append(dict(role=role,width=p.viewport_size['width'],cards=['C01','C12'],phase=phase,
                             fields=fields,reads=len(calls),sha256=hashlib.sha256(response.body()).hexdigest()))
        with p.expect_response(url) as resp:p.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        compare(resp.value,'financial' if sample else 'initial')
        if sample:continue
        run=p.locator('#runAllDetect')
        p.route(url,lambda route:route.abort('connectionreset'),times=1)
        run.click()
        expect(run).to_be_enabled(timeout=20000)
        expect(p.locator('[data-diag-field]')).to_have_count(0)
        expect(p.locator('#detectList')).to_contain_text('快照读取失败')
        shutil.copyfile(Path(__file__).resolve().parents[1]/'external_data.json',archive)
        calls.clear()
        with p.expect_response(url) as resp:run.click()
        expect(run).to_be_enabled(timeout=20000)
        compare(resp.value,'source-error')
    assert not errors and not events.read_text(),errors
    if sample:return dict(rows=rows,sample=sample,physicalDevice=False,notifications=0)
    return dict(rows=rows,clearedOnDisconnect=True,physicalDevice=False,notifications=0)
if __name__=='__main__':main(verify)
