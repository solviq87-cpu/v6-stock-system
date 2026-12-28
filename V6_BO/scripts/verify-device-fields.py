"""C15 FD080–084. Compare the frozen authorized device table to its own HTTP response.
Discard all identifiers, names, network addresses and credentials after the comparison.
"""
from datetime import datetime, timezone, timedelta
from math import ceil
from urllib.parse import urlsplit
import json
from playwright.sync_api import expect
from verify_brief58 import local_pair,main

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    path='/api/lock/devices'
    events=root/'wash-events'
    events.write_text('')
    for auth in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        denied=viewer.request.get(base+path,headers=auth).json()
        assert not any(k in denied for k in ('items','groups','viewIdleHours'))
    results=[]
    mobile=browser.new_page(service_workers='block',viewport={'width':390,'height':900},has_touch=True,is_mobile=True)
    for page in (editor,mobile):
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        with page.expect_response(lambda r:urlsplit(r.url).path==path and r.request.method=='GET') as response:
            page.goto(base+'/nova/index.html#/settings/devices',wait_until='domcontentloaded')
        r=response.value
        assert r.ok and 'no-store' in r.headers.get('cache-control','')
        data=r.json()
        assert data['ok'] is True and len(data['items'])==2
        items=data['items']
        assert {d['role'] for d in items}=={'edit','view'}
        assert len({d['id'] for d in items})==2
        limit=data['viewIdleHours']
        assert limit==24
        table=page.locator('table.fy-table').filter(has_text='设备标识')
        expect(table).to_be_visible()
        expect(page.get_by_text('只读空闲期限',exact=True)).to_be_visible()
        expect(page.get_by_text(f'{limit} 小时',exact=True)).to_be_visible()
        rows=table.locator('tbody tr')
        expect(rows).to_have_count(len(items))
        checks=[]
        for i,d in enumerate(items):
            cells=rows.nth(i).locator('td')
            assert d['ts']<=data['idleAsOf'] and len(d['id']) in (8,16)
            dt=datetime.fromtimestamp(d['ts']/1000,timezone(timedelta(hours=8)))
            time_label=f'{dt.year}/{dt.month}/{dt.day} {dt:%H:%M:%S}'
            left=None
            if d['role']=='view':
                left=max(0,ceil(limit-(data['idleAsOf']-d['ts'])/3600000))
                assert d['idleLeftHours']==left and left>0
            expected={1:d['id'],2:'编辑' if left is None else '只读',3:time_label,
                      5:'不适用' if left is None else f'约 {left} 小时',6:'已授权'}
            for n,label in expected.items():
                cell=cells.nth(n)
                cell.scroll_into_view_if_needed()
                expect(cell).to_be_in_viewport()
                assert cell.inner_text().strip()==label, (i,n)
            checks.append(dict(role=d['role'],idLength=len(d['id']),ts=d['ts'],displayTime=time_label,
                               idleLeftHours=left,matchedColumns=sorted(expected)))
        results.append(dict(width=page.viewport_size['width'],idleAsOf=data['idleAsOf'],viewIdleHours=limit,rows=checks))
    # Isolated failure injection only. Never mutate the authority or recast
    # simulated zero hours as an observed expiry.
    cases=[]
    for case in ('missing','invalid','expiry','no-limit'):
        def alter(route):
            response=route.fetch()
            body=response.json()
            target=next(x for x in body['items'] if x['role']=='view')
            if case=='missing':
                target['at']=target.pop('ts')
                for k in ('id','role','idleLeftHours'):
                    target.pop(k)
            elif case=='invalid':
                target['ts']=body['idleAsOf']+1000
                target['id']=next(x['id'] for x in body['items'] if x['role']=='edit')
                target['idleLeftHours']=0
            elif case=='expiry':
                target['ts']=body['idleAsOf']-body['viewIdleHours']*3600000
                target['idleLeftHours']=0
            else:
                body.pop('viewIdleHours')
            body['items']=[target]+[x for x in body['items'] if x is not target]
            route.fulfill(response=response,json=body)
        pattern='**/api/lock/devices*'
        editor.route(pattern,alter)
        editor.reload(wait_until='domcontentloaded')
        row=editor.locator('table.fy-table').filter(has_text='设备标识').locator('tbody tr').first
        expect(row.locator('td').nth(6)).to_have_text('待核对')
        expect(row.locator('td').nth(5)).to_have_text('0 小时 · 已到期，撤权待核' if case=='expiry' else '待核对')
        if case in ('missing','invalid'):
            expect(row.locator('td').nth(3)).to_have_text('时间未知')
            expect(row.locator('td').nth(1)).to_have_text('标识待核对')
            expect(row.get_by_role('button',name='撤销')).to_have_count(0)
        if case=='missing':
            expect(row.locator('td').nth(2)).to_have_text('待核对')
        if case=='no-limit':
            expect(editor.get_by_text('24 小时',exact=True)).to_have_count(0)
        editor.unroute(pattern,alter)
        cases.append(case)
    assert not events.read_text()
    return dict(route=path,entry='/nova/index.html#/settings/devices',anonymousDenied=True,viewerDenied=True,
                views=results,isolatedResponseCases=cases,observedExpiry=False,pushCalls=0,physicalDevice=False,isolatedAccounts=True)

if __name__=='__main__':
    main(verify)
