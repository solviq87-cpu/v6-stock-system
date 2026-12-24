"""C11/SYS24. Isolated regression only. No real gateway or device receipt."""
import json
import time
from verify_brief58 import main, local_pair, expect


def prepare(launch):
    def seed(root, *args, **options):
        assert options.get('measure_wash') and not (root/'pushlog.json').exists()
        now = int(time.time()*1000)
        rows = [dict(ts=now-i, title=f'隔离超时{i}', status='⚠️ 送达结果未知') for i in range(205)]
        rows[0].update(status='✅ 网关已受理', detail='accepted', error='timeout')
        rows[1].update(status='❌ 发送失败', title='明确失败记录')
        rows[2].update(status='gateway-rejected', title='拒绝记录')
        rows.append(dict(ts=now-206, title='较早受理记录', status='✅ 网关已受理', detail='accepted'))
        (root/'pushlog.json').write_text(json.dumps(rows))
        return launch(root, *args, **options)
    return seed


def verify(browser, base, password, root):
    editor, touch, key, visitor, origin, headers = local_pair(browser, base, password)
    events = root/'wash-events'
    events.write_text('')
    endpoint = base+'/api/push-log?n=200&only='
    def read(scope, auth=headers):
        return editor.request.get(endpoint+scope,headers=auth).json()
    for auth in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        assert 'log' not in read('accepted',auth)
    assert editor.request.get(endpoint+'accepted&only=sent',headers=headers).status==400
    outbound = read('sent')
    assert outbound['shown']==200 and all(r['deliveryStatus']=='unconfirmed' for r in outbound['log'])
    accepted = read('accepted')
    row, = accepted['log']
    assert row['title']=='较早受理记录' and row['gatewayAccepted'] and row['receiverConfirmed'] is False
    assert accepted['sentToday']==outbound['sentToday'] and accepted['count']==outbound['count']
    views = []
    for p,path in [(editor,'/'),(touch,'/m')]:
        blocked = []
        def guard(route):
            if route.request.method=='GET' and route.request.url.startswith(base+'/'):
                return route.continue_()
            blocked.append(route.request.method)
            route.abort()
        p.route('**/*',guard)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+")")
        p.goto(base+path,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('编辑身份',timeout=30000)
        p.locator('#deskDash button[data-go=push]').first.evaluate('e=>e.click()')
        table = p.locator('#logRows')
        expect(table).to_be_visible()
        expect(table).not_to_contain_text('较早受理记录')
        for title,label in [('隔离超时0','投递状态未知'),('明确失败记录','发送失败记录'),('拒绝记录','本次未发送')]:
            expect(table.locator('tr').filter(has_text=title)).to_contain_text(label)
        with p.expect_response(endpoint+'accepted') as response:
            p.locator('#logTabs [data-f=ok]').click()
        assert response.value.json()['log']==accepted['log']
        expect(table.locator('tr')).to_have_count(1)
        expect(table).to_contain_text('较早受理记录')
        expect(table).to_contain_text('服务商已接收 · 设备未确认')
        assert not blocked
        views.append(dict(entry=path,width=p.viewport_size['width'],accepted=1,deviceConfirmed=False,writes=0))
    assert not events.read_text() and read('sent')['log']==outbound['log']
    return dict(scope='synthetic window, isolated HTTP, no actual gateway or device',views=views,
                outboundShown=200,acceptedShown=1,conflict='unknown',viewerDenied=True,pushCalls=0)


if __name__=='__main__':
    main(verify,prepare)
