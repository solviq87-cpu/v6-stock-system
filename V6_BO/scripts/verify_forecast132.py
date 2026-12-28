"""FN077. Run the existing 20-session log drift baseline on an actual export before the next open."""
import json,math,os,shutil,time
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import local_pair,main

def drift(data):
    bars=data['bars'][-21:]
    dates=data['tradeDates']
    i=dates.index(data['originDate'])
    assert len(bars)==21 and [r['date'] for r in bars]==dates[i-20:i+1]
    last=bars[-1]['close']
    step=math.log(last/bars[0]['close'])/20
    values=[dict(**t,point=last*math.exp(step*t['horizon']),pointKind='point',quantiles=[]) for t in data['targets']]
    return dict(schemaVersion=1,inputFingerprint=data['inputFingerprint'],symbol=data['symbol'],provider=data['provider'],
                originDate=data['originDate'],generatedAt=time.time_ns()//1000000,
                model=dict(id='LogDrift20',revision='v1',trainingCutoff=data['originDate']),forecasts=values)

def verify(browser,base,password,root):
    original=Path(os.environ['FAYO_DATA_ROOT'])/'ob36/observations'
    shutil.copytree(original,root/'observations',dirs_exist_ok=True)
    p,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(16000)
    p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    p.goto(base+'/nova/index.html#/lab/records',wait_until='domcontentloaded')
    screen=p.locator('[data-research-workspace=records]')
    screen.get_by_label('股票',exact=True).fill('600519')
    screen.locator('select').filter(has=p.locator('option[value=tencent]')).first.select_option('tencent')
    url=base+'/api/research/workspace'
    def submit(name):
        with p.expect_response(lambda r:r.url.startswith(url+'?') and 'runId=' in r.url) as read:
            with p.expect_response(url) as reply:
                screen.get_by_role('button',name=name,exact=True).click()
            body=reply.value.json()
            print(name,body.get('code') or body.get('ok'),flush=True)
            assert body['ok']
        return body,read.value.json()['result']['forecastEvaluation'],reply.value.request.post_data_json
    review,f,req=submit('比较已存股票')
    print(f.get('inputReason'),f['freezeAllowed'],flush=True)
    assert f['freezeAllowed']
    screen.get_by_text('封存自己的模型报告（可选）',exact=True).click()
    with p.expect_download() as file:
        screen.get_by_role('button',name='导出固定输入与空模板').click()
    data=json.loads(file.value.path().read_text())['input']
    assert data==f['input'] and data['runId']==review['runId']
    report=drift(data)
    screen.locator('details').filter(has_text='封存自己的模型报告').last.locator('input[type=file]').set_input_files(dict(name='drift.json',mimeType='application/json',buffer=json.dumps(report).encode()))
    result,view,request=submit('封存这份预测')
    expect(screen).to_contain_text('模型前向评测')
    rows=view['rows']
    assert len(rows)==len(report['forecasts']) and all(r['id']==result['forecastId'] and
        r['runId']==data['runId'] and r['inputFingerprint']==data['inputFingerprint'] and
        r['status']=='pending' and r['actual'] is None and r['absoluteError'] is None for r in rows)
    assert {r['targetDate']:r['point'] for r in rows}=={r['targetDate']:r['point'] for r in report['forecasts']}
    expect(screen).to_contain_text(result['forecastId'])
    expect(screen).to_contain_text('LogDrift20')
    replay=p.request.post(url,headers=headers,data=request).json()
    assert replay['ok'] and replay['reused'] and replay['forecastId']==result['forecastId']
    assert not events.read_text() and not errors,errors
    return dict(input=data,report=report,rows=rows,receipt=result,replayed=True,pushCalls=0)
if __name__=='__main__':
    main(verify)
