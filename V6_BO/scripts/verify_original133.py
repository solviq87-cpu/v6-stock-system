"""SYS07. Read the stock revision selected by a real saved research decision."""
import hashlib,json,os,shutil
from pathlib import Path
from urllib.parse import urlencode
from playwright.sync_api import expect
from verify_brief58 import local_pair,main

def verify(browser,base,password,root):
    original=Path(os.environ['FAYO_DATA_ROOT'])/'ob36/observations'
    symbol='600519'
    folder=root/'observations'
    shutil.copytree(original,folder,dirs_exist_ok=True)
    path,=(folder/symbol).glob('*/*.json')
    entry=json.loads(path.read_bytes())
    digest=hashlib.sha256(path.read_bytes()).hexdigest()
    p,v,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    workspace=base+'/api/research/workspace'
    record=p.request.post(workspace,headers=headers,data=dict(action='review',provider='tencent',symbol=symbol,requestId='original_review_133')).json()
    assert record['ok'],record.get('error')
    url=base+'/api/research/stock-observations'
    args=dict(symbol=symbol,provider='tencent',view='bars',asOf=entry['recordedAt'],observationHash=entry['observationHash'])
    def read(values,auth=headers):
        return p.request.get(url+'?'+urlencode(values),headers=auth).json()
    assert read(args,dict(origin,Authorization='Bearer '+visitor))['locked']
    for bad in [dict(asOf=entry['recordedAt']-1),dict(observationHash='a'*64),dict(view='full'),dict(asOf='1.1')]:
        denied=read({**args,**bad})
        assert not denied.get('ok') and not denied.get('result'),bad
    first=read(args)['result']
    assert first['stock']==entry['stock']
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(15000)
    p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    p.goto(base+'/nova/index.html#/lab/records',wait_until='domcontentloaded')
    screen=p.locator('[data-research-workspace=records]')
    screen.get_by_label('股票',exact=True).fill(symbol)
    refs=screen.locator('details').filter(has=p.get_by_role('button',name='核对原版日线',include_hidden=True)).last
    expect(refs).to_be_visible(timeout=20000)
    # Extend history after the decision, without rewriting any source or clock.
    capture=p.request.post(base+'/api/research/observe-stock',headers=headers,
        data=dict(symbol=symbol,provider='tencent',historyDays=250,includeContext=False),timeout=60000).json()
    added=capture.get('result',{})
    print(added.get('status'),added.get('observation',{}).get('revision'),flush=True)
    assert added['status']=='captured' and added['observation']['revision']==2
    now=read(dict(symbol=symbol,provider='tencent',view='bars'))['result']
    current=now['observation']
    assert current['revision']==2 and current['observationHash']==added['observation']['observationHash']
    assert len(now['stock']['bars'])==250 and now['stock']['bars'][-120:]==first['stock']['bars']
    assert now['stock']['bars'][0]['knownAt']==current['observedAt']
    assert read({**args,'asOf':current['recordedAt']})['result']['stock']==first['stock']
    assert read({**args,'asOf':current['recordedAt']-1,'observationHash':current['observationHash']})['ok'] is False
    refs.locator('summary').first.click()
    with p.expect_response(lambda r:r.url.startswith(url+'?')) as response:
        refs.get_by_role('button',name='核对原版日线').click()
    payload=response.value.json()['result']
    assert payload['stock']==first['stock'] and payload['observation']==first['observation']
    print(payload['asOf'],payload['observation'],flush=True)
    expect(refs).to_contain_text('120 根未复权日线')
    expect(refs).to_contain_text('1516.44')
    expect(refs).to_contain_text(entry['observationHash'])
    assert not errors and not events.read_text() and hashlib.sha256(path.read_bytes()).hexdigest()==digest,errors
    return dict(runId=record['runId'],symbol=symbol,observation=payload['observation'],cutoff=payload['asOf'],
        archiveSha256=digest,unchanged=True,viewerDenied=True,rejected=5,latest=current,
        latestBars=len(now['stock']['bars']),firstAdded=now['stock']['bars'][0],sameOriginalBars=120,bars=len(first['stock']['bars']),
        last=first['stock']['bars'][-1],pushCalls=0)
if __name__=='__main__':
    main(verify)
