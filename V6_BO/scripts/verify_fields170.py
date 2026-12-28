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
    box=search.locator('..')
    read=box.get_by_role('button',name='核对所选字段',exact=True)
    page.get_by_label('核验证券代码').fill('600519')
    results=[]
    for width in (1440,390):
        page.set_viewport_size({'width':width,'height':900})
        search.fill('')
        failures=box.evaluate("""(box,rows)=>{
          const select=box.querySelector('select'),read=[...box.querySelectorAll('button')].find(b=>b.textContent==='核对所选字段');
          return rows.filter(row=>{
           select.value=row.id;select.dispatchEvent(new Event('change'));
           const text=box.textContent;
           return select.value!==row.id || read.disabled!==(row.method!=='GET') ||
             ![row.interface,row.field,row.meaning,row.calc,row.impact,row.timing,...row.deps.slice(1),...row.affected].every(x=>text.includes(x));
          }).map(row=>row.id);
        }""",rows)
        assert not failures,failures
        search.fill('FD105')
        expect(box).to_contain_text('直接受影响字段')
        box.locator('button').filter(has_text='FD104').click()
        expect(search).to_have_value('FD104')
        expect(box).to_contain_text('市值/总资金')
        box.locator('button').filter(has_text='FD105').click()
        expect(search).to_have_value('FD105')
        search.fill('FD143')
        box.locator('button').filter(has_text='FD145').click()
        expect(box).to_contain_text('rzBalance+rqBalance')
        search.fill('FD132')
        if width==390:
            page.route('**/api/state*',lambda r:r.abort(),times=1)
            read.click()
            expect(read).to_be_enabled(timeout=20000)
            failed=box.locator('[aria-live=polite]').inner_text()
            assert failed and '字段符合' not in failed,failed
        read.click()
        expect(box).to_contain_text('C38 · 已读取',timeout=30000)
        receipt=box.locator('[aria-live=polite]').inner_text()
        assert receipt.count(' · 字段符合')==4,receipt
        search.fill('FD268')
        expect(read).to_be_disabled()
        expect(box).not_to_contain_text('C38 · 已读取')
        results.append(dict(width=width,checked=len(rows),receipt=receipt))
    assert not events.read_text()
    return dict(day=state['closeScan']['day'],views=results,interrupted=failed,notifications=0,
        paths=len({r['route'] for r in rows}),cards=len({c for r in rows for c in r['cards']}),
        references={r['id']:r['checks'] for r in rows if r['checks']},
        assignments={m:sum(len(r['cards']) for r in rows if r['method']==m) for m in ('GET','POST')})

if __name__=='__main__':
    main(verify,prepare)
