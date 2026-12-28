"""C29 / EV03. Verify all catalog criteria from persisted close evidence on both layouts."""
from collections import Counter
import json,operator
from verify_pages85 import prepare,wait_for_scan,local_pair,main,expect

compare=dict(gt=operator.gt,gte=operator.ge,lt=operator.lt,lte=operator.le,
             eq=lambda x,y:type(x)==type(y) and x==y,between=lambda x,y:y[0]<=x<=y[1])

def independent(data,code,scan):
    result=data['result']
    assert data['closeSnapshotId']==scan['snapshotId'] and result['evidence']['code']==code
    assert result['retrospective'] and not any(result[k] for k in ('canTrain','canTrade','canNotify'))
    defs={s['id']:s for s in data['catalog']['strategies']}
    rows={}
    for e in result['evaluations']:
        s=defs.pop(e['id'])
        assert (e['name'],e['version'])==(s['name'],s['version'])
        checks=[]
        evidence=[]
        for c,r in zip(e['checks'],s['rules'],strict=True):
            assert (c['field'],c['unit'],c['threshold'],c['op'])==(r['field'],r['unit'],r['value'],r['op'])
            if c['missing']:
                assert c['value'] is None
                passed=None
            else:
                ev=c['evidence']
                assert ev['code']==code and ev['observedAt']<=ev['availableAt']<=ev['recordedAt']<=result['asOf']
                passed=compare[r['op']](c['value'],r['value'])
            assert passed is c['pass']
            checks.append(passed)
            evidence.append(dict(field=r['field'],unit=r['unit'],op=r['op'],threshold=r['value'],
                                 value=c['value'],missing=c['missing'],proof=c['evidence'] if passed is not None else None))
        status='disabled' if not s.get('enabled',True) or e['weight']==0 else 'insufficient_data' if None in checks else 'research_candidate' if all(checks) else 'not_matched'
        assert e['status']==status
        rows[e['id']]=dict(name=e['name'],version=e['version'],status=status,checks=checks,evidence=evidence)
    assert not defs and len(rows)==36
    return rows

def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(edit,base,token)['closeScan']
    result=[]
    errors=[]
    endpoint=base+'/api/research/strategy36'
    expect.set_options(timeout=12000)
    for p,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        calls=[]
        p.on('request',lambda r:calls.append(r.method) if r.url.startswith(endpoint) else None)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        for width,uri in [(1440,'/'),(390,'/m')]:
            p.set_viewport_size(dict(width=width,height=920))
            p.goto(base+uri)
            if width==390:p.locator('#bottomMore').click()
            target=p.locator(('#sideDrawer' if width==390 else '.desk-groups')+' [data-anchor=card-C29]').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
            target.click(timeout=7000)
            load=p.locator('[data-card-load=C29]')
            box=p.locator('#cardData-C29')
            print(role,width,flush=True)
            if role=='view':
                load.click()
                expect(box).to_contain_text('仅编辑身份可读')
                assert not calls
                result.append(dict(role=role,width=width,requests=0))
                continue
            code='002077' if width==1440 else scan['turnoverChecks'][0]['code']
            field=p.locator('#ruleSymbol')
            field.fill(code,timeout=4000)
            with p.expect_response(lambda r:r.url.startswith(endpoint+'?')) as got:load.click()
            data=got.value.json()
            rows=independent(data,code,scan)
            expect(box).to_contain_text('正式选股')
            entries=box.locator('details[data-rule]')
            expect(entries).to_have_count(36)
            for index,row in enumerate(rows.values()):
                item=entries.nth(index)
                item.locator('summary').click()
                expect(item.locator('p')).to_be_visible()
                assert row['name'] in item.inner_text() and '失效条件' in item.inner_text()
            result.append(dict(role=role,width=width,code=code,quote=data['result']['quoteRecordId'],rules=rows,statements=data['result'].get('statementEvidence',{}),
                               counts=Counter(x['status'] for x in rows.values())))
            held=[]
            p.route(endpoint+'?*',lambda r:held.append(r),times=1)
            with p.expect_request(endpoint+'?*'):load.click()
            field.fill('600519')
            held[0].continue_()
            expect(load).to_be_enabled()
            expect(box).to_be_empty()
            assert calls==['GET']*len(calls)
    assert not errors and not events.read_text(),errors
    return dict(snapshot=scan['snapshotId'],rows=result,staleCleared=True,notifications=0)

if __name__=='__main__':main(verify,prepare)
