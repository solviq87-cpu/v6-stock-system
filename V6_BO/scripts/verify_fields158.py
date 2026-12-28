"""MD27 field lookup and focused real receipt. Preserve GET/POST separation."""
import csv,json
from pathlib import Path
from verify_pages85 import prepare,wait_for_scan,main,local_pair,expect


def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    state=wait_for_scan(page,base,token)
    scope=Path(__file__).resolve().parents[2]/'docs/validation/fayo-168-20261217/items.csv'
    expected={r[0]:r[3] for r in csv.reader(scope.open(encoding='utf-8-sig')) if r[0].startswith('FD')}
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/settings/diagnostics',wait_until='domcontentloaded')
    page.get_by_text('指标依赖与异常影响',exact=True).click()
    rows=page.evaluate("async()=> (await import('/nova/field-dependencies.mjs')).fieldDependencies()")
    assert len(rows)==len(expected)==268
    assert {r['id']:r['impact']+' '+r['interface']+' '+r['field'] for r in rows}==expected
    assert all(r['meaning'] and r['calc'] and r['timing'] for r in rows)
    search=page.get_by_label('查找指标依赖')
    read=page.get_by_role('button',name='核对所选字段',exact=True)
    box=search.locator('..')
    code=page.get_by_label('核验证券代码')
    code.fill('600519')
    search.fill('FD268')
    expect(read).to_be_disabled()
    search.fill('C03')
    expect(page.get_by_label('字段契约').locator('option')).to_have_count(100)
    search.fill('FD043')
    expect(box).to_contain_text('5 日均线')
    expect(box).to_contain_text('收盘均线')
    with page.expect_response(lambda r:'/api/analyze?' in r.url and '600519' in r.url,timeout=20000) as pending:
        read.click()
    body=pending.value.json()
    expect(box).to_contain_text('C06 · 已读取',timeout=20000)
    receipt=box.locator('[aria-live=polite]').inner_text()
    assert ' · 字段符合' in receipt,receipt
    bars=json.loads((root/'.kline_cache/600519.json').read_text())['rows'][-5:]
    assert bars[-1]['date']==state['closeScan']['day']
    assert abs(sum(x['close'] for x in bars)/5-body['ma']['ma5'])<.0051
    code.fill('000001')
    expect(box).not_to_contain_text('C06 · 已读取')
    page.set_viewport_size({'width':390,'height':900})
    search.fill('FD132')
    expect(box).to_contain_text('C01、C02、C17、C38')
    read.click()
    expect(box).to_contain_text('C38 · 已读取',timeout=20000)
    box.get_by_text('数据范围与排除原因',exact=True).click()
    second=box.locator('[aria-live=polite]').inner_text()
    assert second.count(' · 字段符合')==4 and second.count('closeTrendBoards(rejected)')==1,second
    assert not events.read_text()
    return dict(fields=len(rows),cards=len({k for r in rows for k in r['cards']}),routes=len({r['route'] for r in rows}),
        assignments={m:sum(len(r['cards']) for r in rows if r['method']==m) for m in ('GET','POST')},
        poolFields=100,writeDisabled=True,cleared=True,receipts=[receipt,second],closes=[r['close'] for r in bars],
        ma5=body['ma']['ma5'],notifications=0)


if __name__=='__main__':
    main(verify,prepare)
