"""Restore an authentic earlier HTTP receipt for closed-session UI and permission checks only."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile
from playwright.sync_api import expect, sync_playwright
from verify_external50 import ROOT, TRANSPORT, LOCK, server, request


def verify(root,browser):
    for name in ('public','src','config','scripts','strategies','server'):
        shutil.copytree(ROOT/name,root/name)
    for path in (*ROOT.glob('*.js'),ROOT/'package.json'):
        shutil.copyfile(path,root/path.name)
    (root/'fixture.cjs').write_text(TRANSPORT)
    source=ROOT.parent/'docs/validation/fayo-1149-short189.json'
    sample=json.loads(source.read_bytes())['rows'][0]
    original=sample['data']
    file=root/'data/closing-card-snapshots.json'
    file.parent.mkdir(exist_ok=True)
    # Rebuild the isolated historical input at original browser receipt time.
    # The application and the verification browser run on their unmodified clocks.
    subprocess.run(['node','-e',"""
const {data,at}=require(process.argv[1]).rows[0];
const archive=require('./src/core/closing-card-snapshot').createClosingCardSnapshot({file:process.argv[2],clock:()=>at});
const day=data.snapshotDay;
if(!archive.remember('shortline:all',data,{session:{trading:true,day},sourceDay:day}))throw Error('receipt rejected');
archive.flush(true);
""",str(source),str(file)],cwd=root,check=True)
    initial=file.read_bytes()
    setup,password=secrets.token_hex(18),secrets.token_hex(18)
    report=dict(source=source.name,sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
                historicalReconstruction=True,liveAcceptance=False,screens=[])
    with server(root,setup) as port:
        def post(name,body,token=None):
            return request(port,LOCK+name,'POST',body,token)[1]
        assert post('setup',dict(role='edit',password=password,setupToken=setup))['ok']
        def login(name):
            return post('unlock',dict(role='edit',password=password,fp=secrets.token_hex(12),name=name))['deviceToken']
        owner=login('control')
        base='http://127.0.0.1:'+str(port)
        endpoint='/api/shortline?board=all&max=50'
        for width in (1440,390):
            key=login('observer')
            def check(token):
                status,value,h=request(port,endpoint,token=token)
                assert 'no-store' in h['Cache-Control']
                assert status==200 and value.get('snapshotRetained') and value.get('marketFrozen'),list(value)
                assert value['snapshotCapturedAt']==sample['at'] and value['canTrade'] is value['canNotify'] is False
                assert all(value[k]==v for k,v in original.items())
                return value
            prior=check(key)
            getstate=request(port,"/api/state",token=key)[1]
            assert request(port,endpoint,'POST',{},key)[0]==405
            page=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),is_mobile=width==390,has_touch=width==390)
            page.set_default_timeout(10000)
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            errors=[]
            page.on("pageerror",lambda e: errors.append(type(e).__name__))
            page.goto(base+LOCK+'status')
            def enter(token):
                page.evaluate("key=>{localStorage.setItem('qd_device',key);localStorage.setItem('qd_role','edit')}",token)
                page.goto(base+"/nova/index.html#/opportunities/shortline",wait_until="domcontentloaded")
                return feedback()
            def feedback():
                panel=page.locator('[data-shortline-batch]')
                expect(panel).to_be_visible()
                text=panel.inner_text()
                assert all(x in text for x in ['历史短线反馈 · 2026-12-21','原始生成 2026/12/21 10:28:49',
                    '收盘冻结','已保留快照','16.00%','修复期','入选数量待核验',original['timing']['note'],
                    *original['evidence']['continued']])
                assert '0只命中' not in text and '可做' not in text
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                return text
            assert getstate['closeSession']['cards']['shortline']==prior
            assert prior['freezeUnavailable'] is False
            text=enter(key)
            devices=request(port,LOCK+'devices',token=owner)[1]['items']
            target,=[d['id'] for d in devices if 'observer' in d['name']]
            assert post('revoke',dict(id=target),owner)['revoked']==1
            denied=request(port,endpoint,token=key)[1]
            assert denied.get('locked') and not {'cycle','candidates','evidence','generatedAt'}.intersection(denied)
            page.reload(wait_until='domcontentloaded')
            expect(page.locator('input[name=password]')).to_be_visible()
            assert not page.locator('[data-shortline-batch]').count()
            page.locator('input[name=password]').fill(password)
            with page.expect_response(lambda r:r.url==base+LOCK+'unlock') as received:
                page.get_by_role('button',name='进入绯曜',exact=True).click()
            fresh=received.value.json()['deviceToken']
            assert check(fresh)==prior and feedback()==text and not errors
            report['screens'].append(dict(width=width,deniedAfterRevoke=True,cleared=True,
                recovered=True,text=text,readOnly=True,methodRejected=405))
            report['fields']={k:prior[k] for k in ('generatedAt','timing','cycle','marketFrozen',
                'freezeUnavailable','snapshotRetained','snapshotDay','strongPositiveRate')}
            page.close()
    assert file.read_bytes()==initial and not (root/'fixture-inbox').exists()
    file.rename(root/'archived-for-missing-case.json')
    with server(root,setup) as port:
        base='http://127.0.0.1:'+str(port)
        data=request(port,endpoint,token=owner)[1]
        assert data['snapshotDay'] is None and data['freezeUnavailable'] and data['marketFrozen'] and not data['snapshotRetained']
        page=browser.new_page(service_workers='block')
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(owner)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/opportunities/shortline',wait_until='domcontentloaded')
        expect(page.locator('[data-shortline-archive]')).to_contain_text('未保留短线快照，入选数量待核验')
        assert page.locator('[data-shortline-batch]').count()==0
        report.update(missingShown=True,unchanged=True,checkedAt=datetime.now(timezone.utc).isoformat())
        page.close()
    return report


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        result=verify(Path(folder),browser)
        browser.close()
    with open(sys.argv[1],'x') as out:
        json.dump(result,out,indent=2,ensure_ascii=False)
        out.write('\n')
