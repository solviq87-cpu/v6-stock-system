"""C11 isolated replay. Local fixtures only, never open an outbound channel."""
import json
import time
from urllib.parse import urlsplit
from verify_brief58 import main, local_pair, expect


def prepare(launch):
    def seed(root, *args, **options):
        assert options.get('measure_wash') and not (root/'pushlog.json').exists()
        now = int(time.time()*1000)
        rows = [dict(ts=now-i*1000, title='隔离记录'+str(i), status='静默拦截',
                     channel='飞书·私密') for i in range(112)]
        rows[1].update(status='⚠️ 送达结果未知(私密)')
        rows[2].update(status='success')
        rows[-1].update(status='✅ 网关已受理(私密)', detail='accepted')
        ref = dict(deliveryId='a'*64, alertId='b'*64, observationId='c'*64, accountEpoch='d'*64,
                   code='600418', kind='entry', quoteAt=now-120000)
        rows[3]['extra'] = dict(planNotice=ref, signalRefs=[dict(
            code=ref['code'], type='plan-entry', ts=ref['quoteAt'], signalId=ref['alertId'])])
        (root/'pushlog.json').write_text(json.dumps(rows))
        return launch(root, *args, **options)
    return seed


def verify(browser, base, password, root):
    edit, view, key, visitor, origin, headers = local_pair(browser, base, password)
    events = root/'wash-events'
    events.write_text('')
    # The disposable installation has no channels. Exercise denials only,
    # never permit any external transport even if a fixture regresses.
    endpoint = base+'/api/test-push'
    configured = edit.request.get(base+'/api/settings/feishu',headers=headers).json()
    assert configured['ok'] and not configured['private']['configured']
    def history():
        return edit.request.get(base+'/api/push-log?n=200',headers=headers).json()['log']
    before = history()
    outbound = edit.request.get(base+'/api/push-log?n=200&only=sent', headers=headers).json()['log']
    assert len(outbound)==2 and {r['deliveryStatus'] for r in outbound}=={'unconfirmed','gateway-accepted'}
    matrix = {}
    for name,auth,body in [('anonymous',origin,{}),('viewer',dict(origin,Authorization='Bearer '+visitor),{}),
                           ('expired',dict(origin,Authorization='Bearer isolated-expired'),{}),
                           ('declined',headers,dict(confirm=False)),('override',headers,dict(channel='public')),
                           ('unconfigured',headers,dict(confirm=True))]:
        response = edit.request.post(endpoint,headers=auth,data=body)
        result = response.json()
        assert not result.get('ok') and not result.get('mask') and not result.get('gatewayStatus'), name
        if name in ('declined','override'):
            assert result.get('code')=='INVALID_PROBE'
        elif name=='unconfigured':
            assert '尚未配置' in result.get('error','')
        else:
            assert response.status in (401,403) or result.get('locked') or result.get('readOnly')
        matrix[name]=dict(http=response.status,denied=True)
    assert history()==before
    result = []
    for role, token, width in [('view',visitor,390),('edit',key,390),('edit',key,1440)]:
        page = browser.new_page(service_workers='block', viewport={'width':width,'height':950},
                                has_touch=width==390)
        calls, errors, blocked = [], [], []
        def route(r):
            link = r.request.url
            if not link.startswith(base+'/') or r.request.method != 'GET':
                blocked.append(urlsplit(link).path)
                return r.abort()
            if link.startswith(base+'/api/push-log'):
                calls.append(urlsplit(link).query)
            r.continue_()
        page.route('**/*', route)
        page.on('pageerror',lambda exc:errors.append(str(exc)))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+('/m' if width==390 else '/'), wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('编辑身份' if role=='edit' else '只读身份', timeout=30000)
        page.locator('#deskDash button[data-go=push]').first.evaluate('e=>e.click()')
        table = page.locator('#logRows')
        expect(table).to_be_visible()
        if role=='view':
            expect(table).to_contain_text('需要编辑身份')
            assert not calls
        else:
            expect(table).to_contain_text('隔离记录111')
            expect(table.locator('tr').filter(has_text='隔离记录111')).to_contain_text('服务商已接收 · 设备未确认')
            expect(table.locator('tr').filter(has_text='隔离记录2').first).to_contain_text('投递状态未知')
            button = table.locator('[data-plan-receipt]')
            expect(button).to_have_count(1)
            with page.expect_response(lambda r:'?planNotice=' in r.url) as response:
                button.click()
            detail = response.value.json()
            assert detail.get('result',{}).get('original') is None
            expect(page.locator('#modalBody')).not_to_contain_text('原触发价')
            if page.locator('#modalBack.open').count():
                page.locator('#modalOk').click()
            with page.expect_response(lambda r:'&only=accepted' in r.url) as response:
                page.locator('#logTabs [data-f=ok]').click()
            assert len(response.value.json()['log'])==1
            expect(table.locator('tr')).to_have_count(1)
            expect(table).to_contain_text('隔离记录111')
            assert calls==['n=200','planNotice='+'a'*64,'n=200&only=accepted'],calls
        assert not errors and not blocked,(errors,blocked)
        result.append(dict(width=width,role=role,privateReads=len(calls),writes=len(blocked),errors=len(errors)))
        page.close()
    assert not events.read_text()
    return dict(scope='isolated push-log fixtures on real HTTP and browser, no channel configured',
                rows=result, denialMatrix=matrix, historyUnchanged=True, originalReceiptVerified=False, pushCalls=0, syntheticRows=112)


if __name__=='__main__':
    main(verify,prepare)
