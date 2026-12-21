"""C15 approval field comparison. No credentials, request identifiers or device data in receipts."""
from datetime import datetime, timedelta, timezone
import json
import secrets
from urllib.parse import urlsplit

from playwright.sync_api import expect
from verify_brief58 import main


def verify(browser, base, password, root):
    editor = browser.new_page(service_workers='block', viewport={'width': 1440, 'height': 900})
    origin = {'Origin': base}
    path = '/api/lock/'

    def post(action, data, auth=origin):
        return editor.request.post(base+path+action, data=data, headers=auth).json()

    token = post('unlock', dict(role='edit', password=password, fp='pending_editor'))['token']
    headers = dict(origin, Authorization='Bearer '+token)
    secret = secrets.token_hex(24)
    assert post('setup', dict(role='view', password=secret, currentPassword=password), headers)['ok']
    applicants = [dict(role='view', name='隔离申请'+str(i), password=secret, fp=secrets.token_hex(16))
                  for i in range(2)]
    ids = [post('unlock', a)['req'] for a in applicants]
    assert len(set(ids)) == 2
    url = base+'/nova/index.html#/settings/devices'
    mobile = browser.new_page(service_workers='block', viewport={'width': 390, 'height': 900},
                              is_mobile=True, has_touch=True)
    pages = (editor, mobile)
    for page in pages:
        page.set_default_timeout(7000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(url, wait_until='domcontentloaded')

    def response(page, action):
        return page.expect_response(lambda r: urlsplit(r.url).path == path+action and r.request.method == 'POST')

    def button(node, label):
        return node.get_by_role('button', name=label, exact=True)

    views = []

    def read(page, count):
        with response(page, 'pending-list') as event:
            button(page, '读取访问申请').click()
        reply = event.value
        assert reply.ok and 'no-store' in reply.headers['cache-control']
        data = reply.json()
        assert data['ok'] and data['stats']['pending'] == len(data['list']) == count
        labels = dict(pending='待处理', allowed='已允许', denied='已拒绝', superseded='已替代')
        summary = ' · '.join(label+' '+str(data['stats'][k]) for k, label in labels.items())
        expect(page.get_by_text(summary, exact=True)).to_be_visible()
        assert not any(k in page.locator('body').inner_text() for k in ids)
        for row in data['list']:
            assert row['name'] == applicants[ids.index(row['req'])]['name']
            article = page.locator('article').filter(has_text=row['name'])
            dt = datetime.fromtimestamp(row['ts']/1000, timezone(timedelta(hours=8)))
            label = f'{dt.year}/{dt.month}/{dt.day} {dt:%H:%M:%S}'
            expect(article.get_by_text(row['name'], exact=True)).to_be_visible()
            expect(article.get_by_text(row['ip']+' · '+label, exact=True)).to_be_visible()
        if not count:
            expect(page.get_by_text('没有待处理的访问申请', exact=True)).to_be_visible()
        if data['recent']:
            rows = page.locator('table.fy-table').filter(has_text='处理时间').locator('tbody tr')
            expect(rows).to_have_count(len(data['recent']))
            for i, row in enumerate(data['recent']):
                cells = rows.nth(i).locator('td')
                for n, value in enumerate((row['name'], labels[row['state']], row['at'])):
                    cell = cells.nth(n)
                    cell.scroll_into_view_if_needed()
                    expect(cell).to_be_in_viewport()
                    expect(cell).to_have_text(value)
        views.append(dict(width=page.viewport_size['width'], pending=count, recent=len(data['recent']),
                          namesAndShanghaiTimesMatched=True, countsMatched=True, requestSecretsHidden=True))
        return data

    # Faults affect only the response seen by this browser. Never write a broken application.
    cases = []
    pattern = '**/api/lock/pending-list*'
    for case in ('req', 'name', 'ts', 'duplicate', 'pending', 'recent'):
        def alter(route):
            reply = route.fetch()
            data = reply.json()
            if case == 'pending':
                data['stats'].pop('pending')
            elif case == 'recent':
                data.pop('recent')
            elif case == 'duplicate':
                data['list'][1]['req'] = data['list'][0]['req']
            else:
                data['list'][0].pop(case)
            route.fulfill(response=reply, json=data)
        editor.route(pattern, alter)
        with response(editor, 'pending-list'):
            button(editor, '读取访问申请').click()
        expect(editor.get_by_text('申请统计与清单未能核对', exact=True)).to_be_visible()
        for choice in ('允许', '拒绝'):
            expect(button(editor, choice)).to_have_count(0)
        expect(editor.get_by_text('没有待处理的访问申请', exact=True)).to_have_count(0)
        editor.unroute(pattern, alter)
        cases.append(case)
    for field in ('name', 'state'):
        read(editor, 2)
        pattern = '**/api/lock/pending-approve*'
        def incomplete(route):
            ack = dict(ok=True, name=applicants[0]['name'], state='allowed')
            ack.pop(field)
            route.fulfill(json=ack)
        editor.route(pattern, incomplete)
        button(editor.locator('article').filter(has_text=applicants[0]['name']), '允许').click()
        button(editor.get_by_role('alertdialog'), '确认执行').click()
        expect(editor.get_by_text('审批结果与请求不符', exact=False).first).to_be_visible()
        editor.unroute(pattern, incomplete)
        cases.append('ack.'+field)

    decisions = []
    for i, page in enumerate(pages):
        data = read(page, 2-i)
        row = next(r for r in data['list'] if r['req'] == ids[i])
        article = page.locator('article').filter(has_text=row['name'])
        button(article, '允许' if not i else '拒绝').click()
        dialog = page.get_by_role('alertdialog')
        expect(dialog).to_contain_text(row['name'])
        if not i:
            assert post('unlock', applicants[i])['req'] == ids[i]
            with response(page, 'pending-approve') as stale:
                button(dialog, '确认执行').click()
            assert stale.value.json()['ok'] is False
            expect(page.get_by_text('申请已更新', exact=False).first).to_be_visible()
            row = next(r for r in read(page, 2)['list'] if r['req'] == ids[i])
            button(article, '允许').click()
        with response(page, 'pending-approve') as ack, response(page, 'pending-list') as after:
            button(dialog, '确认执行').click()
        sent = ack.value.request.post_data_json
        assert sent['req'] == ids[i] and sent['expectedTs'] == row['ts'] and sent['expectedName'] == row['name']
        assert sent['allow'] is (not i)
        result = ack.value.json()
        state = 'denied' if i else 'allowed'
        assert result['ok'] and result['state'] == state and result['name'] == row['name']
        reread = after.value.json()
        assert reread['stats']['pending'] == 1-i and all(r['req'] != ids[i] for r in reread['list'])
        assert any(r['state'] == state and r['name'] == row['name'] for r in reread['recent'])
        expect(page.get_by_text('已回读待处理列表', exact=False).first).to_be_visible()
        decisions.append(dict(width=page.viewport_size['width'], state=state, submittedRequestMatched=True,
                              receiptNameMatched=True, recentMatched=True, pendingAfter=1-i))
    for page in pages:
        assert len(read(page, 0)['recent']) == 2
    visitor = editor.request.get(base+path+'pending-status?req='+ids[0], headers=origin).json()['token']
    for auth in [origin, dict(origin, Authorization='Bearer '+visitor)]:
        denied = post('pending-list', {}, auth)
        assert not any(k in denied for k in ('list','stats','recent'))
    return dict(isolatedAccounts=True, physicalDevice=False, realNotifications=0,
                isolatedResponseCases=cases, staleApplicationRejected=True, anonymousAndViewerDenied=True, views=views, decisions=decisions)


if __name__ == '__main__':
    main(verify)
