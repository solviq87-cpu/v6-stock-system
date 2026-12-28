"""MD03/04: observe one normal reference-index read through the original C12 panel."""
import json
from playwright.sync_api import expect
from verify_brief58 import local_pair, main


def verify(browser, base, password, root):
    editor, viewer, token, visitor, origin, headers = local_pair(browser, base, password)
    events = root / 'wash-events'
    events.write_text('')
    result = editor.request.get(base+'/api/reference-indexes',headers=headers,timeout=25000).json()
    assert result['source']=='tencent-qt'
    print(result.get('ok'),result.get('failureKind'),list(result['items']),flush=True)
    report = dict(index=result,live=False,widths=[])
    for width in (1440,390):
        page = browser.new_page(service_workers='block',viewport=dict(width=width,height=940),
                                is_mobile=width==390,has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        with page.expect_response(base+'/api/diag') as response:
            page.goto(base+'/nova/index.html#/settings/diagnostics',wait_until='domcontentloaded')
        data=response.value.json()
        rows=data['backoff']['marketRequests']
        assert {s['provider'] for s in rows}=={'tencent','eastmoney','sina','ths'}
        provider=next(s for s in rows if s['provider']=='tencent')
        m=provider['measurement']
        r,w=m['recent'],m['starts']
        print(width,w,r,flush=True)
        assert m['businessSuccessObserved'] is False
        assert w['complete'] and w['count']>=1 and 0<w['durationMs']<=60000
        assert r['transferSamples']==r['count']>=1 and 0<=r['transferP95Ms']<=r['transportP95Ms']
        assert sum(t['attempts'] for t in m['transports'].values())>=w['count']
        assert sum(t['completedTasks'] for t in m['transports'].values())==r['completed']
        assert r['completionPct']==int(10000*r['completed']/r['count']+.5)/100
        panel=page.locator('[data-transport-source=tencent]')
        panel.locator('summary').first.click()
        expect(panel).to_be_visible()
        checked={}
        for label,val,unit in [('近期发起观察时长',w['durationMs'],' 毫秒'),('窗口内实际发起',w['count'],' 次'),
                               ('近期完成任务',r['completed'],''),('连续传输任务失败',r['consecutiveFailures'],''),
                               ('传输任务完成率',r['completionPct'],'%'),('提交至发起 P95',r['queueP95Ms'],' 毫秒'),
                               ('发起至传输回调 P95',r['transferP95Ms'],' 毫秒'),('发起至结束 P95',r['transportP95Ms'],' 毫秒')]:
            field=panel.get_by_text(label,exact=True).locator('..').locator('strong')
            expect(field).to_be_visible()
            checked[label]=field.inner_text()
            assert checked[label].replace(',','')==str(val)+unit,checked
        report['widths'].append(dict(width=width,checked=checked,at=data['at'],measurement=m))
        page.close()
    assert not events.read_text()
    return report


if __name__=='__main__':
    main(verify)
