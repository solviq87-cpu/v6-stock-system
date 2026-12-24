"""Restore original historical signals, inspect the product, then repeat seed on a disposable copy."""
import hashlib
import json
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from verify_restore61 import instance, local_pair, HERE


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def restore(source, work):
    files = ['stats.json','learn_history.json','learnall.json','ztpre.json','ztPool_snapshot.json']
    env={'PATH':os.environ['PATH'],'V6_BACKUP_PASSWORD':secrets.token_hex(32)}
    def cli(script,*args):
        return json.loads(subprocess.check_output(['node',HERE/(script+'.js'),*args],env=env))
    archive=work/'history.v6backup'
    target=work/'restored'
    cli('disaster-recovery','backup',work/'bundle',*[source/name for name in files])
    cli('secure-backup','encrypt',work/'bundle',archive)
    assert cli('secure-backup','verify',archive)['files']==len(files)
    cli('secure-backup','decrypt',archive,work/'checked')
    target.mkdir(mode=0o700)
    assert not list(target.iterdir())
    assert cli('disaster-recovery','restore',work/'checked',target,'--apply')['restored']
    hashes={name:digest(target/name) for name in files}
    assert hashes=={name:digest(source/name) for name in files}
    return target,hashes


def check(records,tx,ths):
    def bars(path):
        s=json.loads(path.read_text())
        assert s['code']=='002077' and s['adjust']=='qfq'
        return {r['date']:r for r in s['rows']}
    original,independent=bars(tx),bars(ths)
    unique={}
    for r in records:
        assert r['type']=='histzt' and r['hist'] and r['code']=='002077'
        date=r['date']
        resolved=r['resolved']
        target=resolved['date']
        assert r['nd']['integrity']['targetDate']==target
        for d in (date,target):
            for k in ('open','high','low','close'):
                assert original[d][k]==independent[d][k]
        assert original[date]['close']==r['price']
        assert round((original[target]['high']/r['price']-1)*100,2)==resolved['maxGain']==r['nd']['maxGain']
        assert round((original[target]['close']/r['price']-1)*100,2)==resolved['nextPct']==r['nd']['nextPct']
        item={k:v for k,v in r.items() if k!='ts'}
        assert unique.setdefault(date,item)==item
    return unique


def reproduce(items,tx):
    rows=json.loads(tx.read_text())['rows']
    dates=[r['date'] for r in rows]
    for decision in items:
        i=dates.index(decision['signalDate'])
        # Only the five archived main-board sessions of 002077, no general board rule.
        assert rows[i]['pct']>=9.9 and rows[i+1]['date']==decision['date']
        streak=1
        while rows[i-streak]['pct']>=9.9:
            streak+=1
        assert streak<=2
        ratio=5*rows[i]['volume']/sum(r['volume'] for r in rows[i-5:i])
        score=50+8*(streak-1)+(8 if ratio>2 else 4 if ratio>1.3 else 0)
        assert score==decision['prob']
        assert decision['hit']==(rows[i+1]['high']/rows[i]['close']>=1.03)
        decision.update(streak=streak,volumeRatio=round(ratio,6),reproducedScore=score)
    return items


def verify(base,password,browser,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    (root/'wash-events').write_text('')
    url=base+'/api/learn-status'
    page=browser.new_page(service_workers='block')
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    page.goto(base+'/nova/index.html#/lab/learning',wait_until='domcontentloaded')
    page.get_by_role('button',name='已有学习进度',exact=True).click()
    with page.expect_response(lambda r:r.url==url and r.request.method=='GET') as result:
        page.get_by_role('button',name='读取学习进度',exact=True).click()
    counts=result.value.json()['status']['counts']
    assert counts['total']==counts['backtest']==5 and counts['matured']==0,counts
    label=page.locator('.fy-signal-research-bench').get_by_text('总记录',exact=True)
    expect(label).to_be_visible()
    assert '5' in label.locator('..').inner_text()
    page.close()
    def seed():
        r=editor.request.post(url,headers=headers,data={'seed':True}).json()
        assert r['ok'] and r['status']['counts']['matured']==0
        return r['seeded']
    first=seed()
    assert 0<first['added']<600,first
    path=root/'stats.json'
    before=digest(path)
    second=seed()
    assert second['added']==0 and first['total']==second['total'] and digest(path)==before,second
    signals=json.loads(path.read_text())['signals']
    assert len(signals)==len({(s['code'],s['date'],s['type']) for s in signals})==second['total']
    return dict(page='lab/learning',counts=counts,initialSeed=first,repeated=second,unchanged=True)


def run(data,work):
    source=data/'integration'
    root,hashes=restore(source,work)
    tx=source/'.kline_cache/002077.json'
    ths=data/'ths1149/002077.json'
    records=json.loads((root/'stats.json').read_text())['signals']
    unique=check(records,tx,ths)
    assert len(records)==10 and len(unique)==5
    cache=root/'.kline_cache'
    cache.mkdir()
    shutil.copy(tx,cache)
    for f in sorted(ths.parent.glob('??????.json')):
        if f.name!=tx.name and len(json.loads(f.read_text())['rows'])>=60:
            shutil.copy(f,cache)
        if len(list(cache.iterdir()))>=50:break
    assert len(list(cache.iterdir()))==50
    with instance(root) as (base,password), sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        ui=verify(base,password,browser,root)
        browser.close()
    current=json.loads((root/'stats.json').read_text())['signals']
    assert check([r for r in current if r['code']=='002077'],tx,ths)==unique
    assert hashes=={name:digest(source/name) for name in hashes}
    return dict(emptyRestore=hashes,originalRows=len(records),code='002077',strategy='histzt',evidence={'tx':digest(tx),'ths':digest(ths)},
                decisions=reproduce([dict(signalDate=d,price=r['price'],prob=r['prob'],**r['resolved']) for d,r in unique.items()],tx),
                historyOnly=True,cacheFiles=50,notifications=0,**ui)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as temp:
        receipt=run(Path(sys.argv[1]),Path(temp))
        Path(sys.argv[2]).write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
