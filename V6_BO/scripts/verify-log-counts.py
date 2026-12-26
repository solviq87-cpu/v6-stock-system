"""C11 read-only, using events created by local device pairing without channels."""
import hashlib,json
from datetime import datetime,timedelta,timezone
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    # Wait for the 15 s startup log compaction before creating duplicate pairing rows.
    import time
    time.sleep(16)
    edit,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    setup=events.read_text().count('push;')
    events.write_text('')
    endpoint=base+'/api/push-log'
    def read():
        reply=edit.request.get(endpoint+'?n=200',headers=headers)
        assert 'no-store' in reply.headers['cache-control']
        return reply.json()
    data=read()
    rows=data['log']
    assert rows and len(rows)==data['count']==data['shown'] and data['sentToday']==0
    for auth in (origin,dict(origin,Authorization='Bearer '+visitor)):
        denial=edit.request.get(endpoint,headers=auth).json()
        assert not denial.get('ok') and not set(denial).intersection(['count','shown','log','sentToday'])
    assert edit.request.get(endpoint+'?n=1&n=2',headers=headers).status==400
    assert edit.request.post(endpoint,headers=headers,data={}).status==405
    assert read()['log']==rows
    views=[]
    for role,width,key in [('view',390,visitor),('edit',390,token),('edit',1440,token)]:
        p=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=width==390)
        calls=[]
        def guard(route):
            req=route.request
            if req.method!='GET' or not req.url.startswith(base+'/'):
                return route.abort()
            if req.url.startswith(endpoint):
                calls.append(req.url.split('?')[0])
            return route.continue_()
        p.route('**/*',guard)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('编辑身份' if role=='edit' else '只读身份',timeout=30000)
        p.locator('#deskDash button[data-go=push]').first.evaluate('e=>e.click()')
        table=p.locator('#logRows')
        summary=p.locator('#logReadCounts')
        expect(summary).to_be_visible()
        if role=='view':
            expect(table).to_contain_text('需要编辑身份')
            expect(summary).to_have_text('流水计数未核实')
            assert not calls
            p.close()
            continue
        def compare():
            expect(table.locator('tr')).to_have_count(len(rows))
            for i,r in enumerate(rows):
                row=table.locator('tr').nth(i)
                expect(row).to_contain_text(r['title'])
                at=datetime.fromtimestamp(r['ts']/1000,timezone(timedelta(hours=8)))
                expect(row.locator('td').first).to_have_text(at.strftime('%Y-%m-%d %H:%M:%S 北京时间'))
            expect(summary).to_contain_text(f"流水总数 {len(rows)} · 本次读取 {len(rows)} · 今日外发 0")
        compare()
        sent=p.locator('#logTabs [data-f="ok"]')
        only=endpoint+'?n=200&only=accepted'
        def omit(route):
            reply=route.fetch()
            partial=reply.json()
            del partial[field]
            route.fulfill(response=reply,json=partial)
        rejected=[]
        for field in ['count','shown','sentToday','log']:
            p.route(only,omit,times=1)
            with p.expect_response(only) as bad:
                sent.click()
            assert field not in bad.value.json()
            expect(table).to_contain_text('计数无法核验')
            expect(summary).to_have_text('流水计数未核实')
            rejected.append(field)
        with p.expect_response(only) as recovered:
            sent.click()
        result=recovered.value.json()
        assert result['shown']==0 and result['count']==len(rows) and result['sentToday']==0 and result['log']==[]
        expect(summary).to_contain_text(f"流水总数 {len(rows)} · 本次读取 0 · 今日外发 0")
        empty=summary.inner_text()
        p.locator('#logTabs [data-f="all"]').click()
        compare()
        views.append(dict(width=width,all=summary.inner_text(),filtered=empty,omissionsRejected=rejected,beijingTimesMatched=len(rows),titlesMatched=len(rows)))
        p.close()
    final=read()['log']
    assert rows==final, (len(rows), len(final), [r.get('deliveryStatus') for r in final if r not in rows])
    assert not events.read_text(), events.read_text()
    return dict(scope='isolated pairing, no channels, no external delivery',setupCalls=setup,readCallsToPush=0,
                count=len(rows),rowsDigest=hashlib.sha256(json.dumps(rows,sort_keys=True).encode()).hexdigest(),
                anonymousDenied=True,viewerDenied=True,duplicate=400,post=405,unchangedAfterRecovery=True,views=views,physicalDevice=False)

if __name__=='__main__':
    main(verify)
