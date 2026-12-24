"""RT079 / FN097. Real unadjusted archives, isolated offline ledger only."""
from copy import deepcopy
import json,sys,subprocess,hashlib
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_strategy_scope import INPUT,ROOT

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    history=json.loads(subprocess.check_output(['node','-e',INPUT,str(Path(sys.argv[2]).resolve())],cwd=ROOT))['history']
    prior=deepcopy(history)
    for stock in prior['stocks']:
        stock['bars'].pop()
    prior['rosterCalendar'].pop()
    prior['asOf']=prior['rosterCalendar'][-1]
    url=base+'/api/research/paper-account'
    query=url+'?accountId=research'
    target=root/'data/paper-accounts/research.json'
    backup=target.with_name('research.json.bak')
    write=dict(accountId='research',action='append',history=history)
    def auth(p):
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        p.on('dialog',lambda d:d.accept())
        p.set_default_timeout(12000)
        return p.locator('.fy-signal-research-bench').filter(has=p.get_by_role('heading',name='研究模拟账本',exact=True))
    bench=auth(page)
    page.goto(base+'/nova/muse-live.html',wait_until='domcontentloaded')
    expect(page.locator('#pillRole')).to_contain_text('身份：编辑',timeout=25000)
    page.locator('#inCardId').fill('C22')
    page.locator('#btnCard').click()
    page.locator('#outCard a[data-original-card=C22]').click()
    expect(bench).to_contain_text('模拟账本尚无记录',timeout=18000)
    assert not target.exists()
    receipts=[]
    def append(p,b,h,changed):
        p.get_by_label('导入历史研究数据',exact=True).set_input_files(dict(name='history.json',mimeType='application/json',buffer=json.dumps({'history':h}).encode()))
        expect(b).not_to_contain_text('现金账已对平')
        with p.expect_response(url) as response:
            button=b.get_by_role('button',name='追加历史至模拟账本')
            if p==page:button.click()
            else:button.tap()
        ack=response.value.json()
        assert ack.get('updated') is changed,ack.get('error')
        expect(b).to_contain_text('已追加并回读核对' if changed else '未重复记账')
        expect(b).to_contain_text('策略未判定')
        expect(b).to_contain_text('现金账已对平')
        expect(b).to_contain_text('历史覆盖待核实')
        disk=json.loads(target.read_bytes())
        assert disk['history']==h and disk['report']==ack['report']
        for key in ('revision','reportHash','historyHash'):
            assert ack['account'][key]==disk[key]
        receipts.append({k:ack['account'][k] for k in ('revision','lastDate','historyHash','reportHash')}|dict(updated=changed))
        return ack
    append(page,bench,prior,True)
    first=target.read_bytes()
    ack=append(page,bench,history,True)
    final=target.read_bytes()
    assert backup.read_bytes()==first
    blocked=[]
    for auth_headers in (origin,dict(origin,Authorization='Bearer '+visitor)):
        for res in (viewer.request.get(query,headers=auth_headers),viewer.request.post(url,data=write,headers=auth_headers)):
            result=res.json()
            assert result['locked'] and 'account' not in result and 'report' not in result
            blocked.append(res.status)
    wrong=deepcopy(history)
    wrong['stocks'][0]['bars'][0]['close']+=.01
    denies={}
    for key,addr,method,payload,status in [
        ('method',url,'PUT',write,405),('duplicateId',query+'&accountId=x','GET',None,400),
        ('crossId',url+'?accountId=x','POST',write,400),('config',url,'POST',dict(write,config=[]),400),
        ('past',url,'POST',dict(write,history=wrong),400),
        ('adjusted',url,'POST',dict(write,history=dict(history,priceBasis='qfq')),400)]:
        res=page.request.fetch(addr,headers=headers,method=method,data=payload)
        assert res.status==status and res.json()['ok'] is False,(key,res.status)
        denies[key]=res.status
    assert final==target.read_bytes() and first==backup.read_bytes()
    target.unlink()
    for res in (page.request.get(query,headers=headers),page.request.post(url,headers=headers,data=write)):
        assert res.status==409 and not res.json().get('empty')
    assert not target.exists() and backup.read_bytes()==first
    target.write_bytes(b'{')
    assert not page.request.get(query,headers=headers).json()['ok']
    assert not page.request.post(url,headers=headers,data=write).json()['ok']
    assert target.read_bytes()==b'{' and backup.read_bytes()==first
    target.write_bytes(final)
    mobile=browser.new_page(service_workers='block',viewport={'width':390,'height':912},has_touch=True,is_mobile=True)
    panel=auth(mobile)
    mobile.goto(base+'/m',wait_until='domcontentloaded')
    mobile.locator('#bottomMore').tap()
    link=mobile.locator('#sideDrawer [data-anchor=card-C22]').first
    group=link.locator('xpath=../..')
    if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.tap()
    link.tap()
    mobile.locator('a[href$="focus=paper"]').tap()
    expect(panel).to_contain_text('已恢复历史账本',timeout=15000)
    expect(panel).to_contain_text(ack['account']['historyHash'])
    again=append(mobile,panel,history,False)
    assert again['account']==ack['account'] and final==target.read_bytes() and first==backup.read_bytes()
    restored=page.request.post(url,headers=headers,data=dict(accountId='research',action='read')).json()
    assert restored['account']==ack['account'] and restored['report']==ack['report']
    panel.get_by_label('研究账户ID').fill('unused')
    expect(panel).not_to_contain_text('现金账已对平')
    panel.get_by_role('button',name='恢复账本').tap()
    expect(panel).to_contain_text('模拟账本尚无记录')
    assert not target.with_name('unused.json').exists()
    report=ack['report']
    assert not events.read_text()
    return dict(provider=ack['provider'],priceBasis=ack['priceBasis'],widths=[1440,390],muse='C22',touch=True,
        stocks=[s['code'] for s in history['stocks']],bars=report['dataset']['barsPerStock'],
        coverage=report['dataset']['historicalCoverage'],windows=len(report['signals']),
        scanned=sum(s['inputQuality']['scannedStocks'] for s in report['signals']),orders=len(report['orders']),
        reconciliation=ack['reconciliation'],receipts=receipts,blocked=blocked,denies=denies,
        unchanged=True,missingPrimaryConflict=True,corruptionRejected=True,emptyWithoutWrite=True,
        storedSha256=hashlib.sha256(final).hexdigest(),notifications=0,verifiedLive=report['verifiedLive'])

if __name__=='__main__':
    main(verify)
