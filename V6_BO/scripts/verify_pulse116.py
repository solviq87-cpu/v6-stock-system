"""C02: same historical index and original close sample on home and review."""
import json
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(edit,base,token)['closeScan']
    rows=[]
    errors=[]
    for p,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        with p.expect_response(base+'/api/state') as first:p.goto(base+('/' if role=='edit' else '/m'))
        state=first.value.json()
        assert state['closeScan']['snapshotId']==scan['snapshotId']
        facts=p.locator('[data-close-facts]:visible')
        facts.locator('summary').click(timeout=13000)
        detail=facts.locator('[data-review-snapshot]')
        expect(detail).to_have_attribute('data-review-snapshot',scan['snapshotId'])
        sample=p.locator('#donutLegend' if role=='edit' else '#sentCounts')
        print(role,sample.inner_text(),detail.inner_text()[:104],flush=True)
        for field in ['adv','dec','flat']:
            count=str(scan['market'][field])
            assert count in sample.inner_text().replace(',','') and count in detail.inner_text()
        for value in ['未判定 5','5577/5582','3619.74','3616.04','13,559.86','16:15:00','腾讯收盘行情','新浪名册']:
            expect(detail).to_contain_text(value)
        rows.append(dict(role=role,width=p.viewport_size['width'],scope=detail.inner_text(),breadth=sample.inner_text()))
    assert rows[0]['scope']==rows[1]['scope'] and not errors and not events.read_text(),errors
    return dict(snapshot=scan['snapshotId'],rows=rows,notifications=0)

if __name__=='__main__':main(verify,prepare)
