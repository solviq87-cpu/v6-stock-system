"""SYS36. Contend original homepage workers without substituting any reply."""
import json
import subprocess
from unittest.mock import patch
from playwright.sync_api import expect
from verify_brief58 import main, local_pair


def prepare(launch):
    def start(directory, *args, **kwargs):
        spawn = subprocess.Popen

        def delay(*a, **kw):
            assert kw['env']['V6_ISOLATED_BOOT_SMOKE'] == '1' and kw['cwd'] == directory
            source = directory / 'src/server/research-workspace-job.js'
            code = source.read_text()
            hook = 'const p=workerData,parent=observation.take(p);'
            assert code.count(hook) == 1
            source.write_text(code.replace(hook, hook + """
            if(['home-account-read','evolution'].includes(p.action)){
              const fs=require('node:fs');
              fs.appendFileSync('admissions',p.action+'\\n');
              const start=performance.now();
              while(fs.existsSync('hold-home')&&performance.now()-start<12000)
                Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,25);
            }
            """))
            return spawn(*a, **kw)
        with patch.object(subprocess, 'Popen', delay):
            return launch(directory, *args, **kwargs)
    return start


def verify(browser, base, password, root):
    editor, viewer, token, visitor, origin, headers = local_pair(browser, base, password)
    account = base + '/api/decision-center/account-summary'
    research = base + '/api/research/evolution'
    events = root / 'wash-events'
    events.write_text('')
    records = []
    for width in (1366, 390):
        page = browser.new_page(service_workers='block', viewport=dict(width=width,height=900),
                                is_mobile=width==390,has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        hold = root / 'hold-home'
        admitted = root / 'admissions'
        admitted.write_text('')
        hold.touch()
        requests = []
        page.on('response',lambda r:requests.append(r) if r.url in (account,research) else None)
        section = page.locator('.fy-brief-accounts')
        priorities = page.locator('.fy-evolution-priorities')
        try:
            page.goto(base+'/nova/index.html#/pulse/overview',wait_until='domcontentloaded')
            expect(section).to_contain_text('确认成交档案读取超时',timeout=15000)
            expect(priorities).to_contain_text('研究档案读取超时',timeout=8000)
            expect(section).not_to_contain_text('0 个持仓期')
            expect(section).to_contain_text('现存 0 条')
            assert len(requests)==2
            held = admitted.read_text().splitlines()
            assert len(held)==1, held
            by_url = {r.url:r for r in requests}
            summary = by_url[account].json()['summary']
            assert summary['positions']['state']=='unavailable' and summary['archiveIssue']=='WORKSPACE_HOME_TIMEOUT'
            assert by_url[research].status==503 and by_url[research].json()['code']=='WORKSPACE_HOME_TIMEOUT'
            timings = [round(r.request.timing['responseEnd']) for r in requests]
            print(width,held,timings,flush=True)
            assert all(3900<=t<5000 for t in timings),timings
        finally:
            hold.unlink()
        with page.expect_response(account) as response:
            section.get_by_role('button',name='重新读取账户摘要').click()
        assert response.value.json()['summary']['positions']['state']=='empty'
        expect(section).to_contain_text('0 个持仓期')
        with page.expect_response(research) as response:
            priorities.get_by_role('button',name='重新读取优先信息').click()
        order=response.value.json()['result']['workflow']['preferences']['value']['homepagePriority']
        expect(priorities.locator('[data-priority]')).to_have_count(len(order))
        assert order and priorities.locator('[data-priority]').evaluate_all('(a)=>a.map(x=>x.dataset.priority)')==order
        assert admitted.read_text().splitlines()==held+['home-account-read','evolution']
        assert len(requests)==4
        records.append(dict(width=width,firstWorker=held[0],responseMs=timings,expiredWorkerSkipped=True,
                            positions=['unavailable','empty'],recoveredOrder=order,requests=len(requests)))
        page.close()
    assert not events.read_text()
    return dict(scope='clean local installation, delayed archive worker, original HTTP results',
                widths=records,pushCalls=0)


if __name__=='__main__':
    main(verify,prepare)
