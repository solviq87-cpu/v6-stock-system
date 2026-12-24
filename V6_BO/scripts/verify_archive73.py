"""Exercise actual busy admission, retry and frozen review selection for SYS36."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import shutil
import subprocess
import sys
from unittest.mock import patch
from urllib.request import Request, urlopen

from playwright.sync_api import expect
from verify_brief58 import main, local_pair


def prepare(launch):
    def start(directory, *args, **kwargs):
        spawn = subprocess.Popen

        def trace(*a, **kw):
            assert kw['env']['V6_ISOLATED_BOOT_SMOKE'] == '1' and kw['cwd'] == directory
            for symbol in ('600519','002077'):
                shutil.copytree(Path(sys.argv[2])/symbol,directory/'observations'/symbol)
            source = directory / 'src/server/research-workspace-job.js'
            code = source.read_text()
            hook = "if(reply.code!=='WORKSPACE_BUSY')break;"
            assert code.count(hook) == 1
            source.write_text(code.replace(hook, """
             if(payload.action==='view')require('node:fs').appendFileSync('attempts',
               JSON.stringify([payload.now,payload.query,reply.code||reply.ok])+'\\n');
             """+hook))
            return spawn(*a, **kw)
        with patch.object(subprocess, 'Popen', trace):
            return launch(directory, *args, **kwargs)
    return start


def verify(browser, base, password, root):
    editor, viewer, token, visitor, origin, headers = local_pair(browser, base, password)
    url = base+'/api/research/workspace'
    events=root/'wash-events'
    events.write_text('')
    runs={}
    for symbol in ('600519','002077'):
        saved=editor.request.post(url,headers=headers,data=dict(action='review',symbol=symbol,
            provider='tencent',requestId='read_archive_'+symbol)).json()
        assert saved.get('ok'),saved.get('error')
        runs[symbol]=saved['runId']

    def read(query):
        with urlopen(Request(url+query,headers=headers),timeout=20) as response:
            assert 'no-store' in response.headers['cache-control']
            return json.load(response)['result']

    with ThreadPoolExecutor(max_workers=3) as pool:
        first,second,page=list(pool.map(read,['?view=archive&symbol='+symbol for symbol in runs]+['?limit=2']))
    receipts=[json.loads(s) for s in (root/'attempts').read_text().splitlines()]
    busy=[r for r in receipts if r[2]=='WORKSPACE_BUSY']
    assert busy and all(any(t[:2]==r[:2] and t[2] is True for t in receipts) for r in busy),receipts
    assert [first['runId'],second['runId']]==list(runs.values())
    assert [r['id'] for r in page['runs']['rows']]==list(runs.values())[::-1]
    editor.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    editor.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    editor.goto(base+'/nova/index.html#/lab/records',wait_until='domcontentloaded')
    choices=editor.locator('.fy-main .fy-record-choice')
    expect(choices).to_have_count(2,timeout=20000)
    samples=[]
    for choice,receipt in [(choices.last,first),(choices.first,second)]:
        with editor.expect_response(lambda r:r.url.startswith(url+'?') and receipt['runId'] in r.url) as selected:
            choice.click()
        run=selected.value.json()['result']['selectedRun']
        expect(choice).to_have_attribute('aria-pressed','true')
        assert run['id']==runs[run['symbol']]==receipt['runId']
        assert run['priceBasis']=='unadjusted' and run['tradeDate']==receipt['tradeDate']
        assert run['bars'][-1]['date']==run['tradeDate'] and len(run['bars'])==120
        samples.append(dict(symbol=run['symbol'],day=run['tradeDate'],runId=run['id'],bars=len(run['bars']),
            observation=run['observationHash'],lastClose=run['bars'][-1]['close']))
    assert not events.read_text()
    return dict(scope='archived Tencent unadjusted, no live quotes',attempts=receipts,samples=samples,pushCalls=0)


if __name__=='__main__':
    main(verify,prepare)
