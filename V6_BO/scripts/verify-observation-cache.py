"""FN105/FN108. Start with only the original stock observation, never a seeded chart."""
import json,math,runpy,sys,shutil
from pathlib import Path
from verify_brief58 import main,local_pair,expect
from verify_cache58 import open_research_card
helpers=runpy.run_path(str(Path(__file__).with_name('verify-scan-clocks.py')))
sha=helpers['sha']

def verify(browser,base,password,root):
    src=Path(sys.argv[2])
    code='600884'
    dest=root/'observations'
    shutil.copytree(src,dest,dirs_exist_ok=True)
    file,=(dest/code).glob('*/000001.json')
    record=json.loads(file.read_bytes())
    digest=record['observationHash']
    stock=record['stock']
    bars=stock['bars']
    at=stock['observedAt']
    day=bars[-1]['date']
    assert day=='2026-12-21' and len(bars)==120 and stock['provider']=='sina'
    assert all(b['firstObservedAt']==b['priceKnownAt']==at for b in bars)
    raw,=dest.rglob(record['context']['rawEvidence']['sha256']+'.json')
    assert sha(raw.read_bytes())==raw.stem
    rows=json.loads(raw.read_bytes())['result']['data']
    assert len(rows)==len(bars)
    for row,b in zip(rows,bars):
        assert row['day']==b['date'] and all(float(row[k])==b[k] for k in ['open','high','low','close','volume'])
    values=helpers['measures']([dict(b,volume=b['volume']/100) for b in bars])
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/'
    def post(path,auth=headers):
        return editor.request.post(url+path,headers=auth,data=dict(codes=[code])).json()
    assert not post('cache-scan')['ok']
    views=[]
    for width in [1440,390]:
        page=browser.new_page(viewport=dict(width=width,height=940),has_touch=width==390,is_mobile=width==390,service_workers='block')
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        open_research_card(page,base,width)
        def panel(name):
            return page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name=name,exact=True))
        bench=panel('历史实验')
        bench.get_by_text('补充自己的历史资料（可选）',exact=True).click()
        bench.get_by_label('档案证券代码（导入文件优先）').fill(code)
        def click(button):
            button.tap() if width==390 else button.click()
        with page.expect_response(lambda r:r.url.startswith(url+'automatic-evidence?symbol='+code),timeout=30000) as response:
            click(bench.get_by_role('button',name='查看本期历史数据',exact=True))
        data=response.value.json()
        assert data['ok'] and data['result']['stock']['bars']==bars,data.get('error')
        bench=panel('服务端历史库')
        bench.get_by_placeholder('600519,000001',exact=True).fill(code)
        output=bench.locator('.fy-signal-research-output')
        def action(path,label):
            with page.expect_response(url+path) as answer:
                click(bench.get_by_role('button',name=label,exact=True))
            data=answer.value.json()
            assert data['ok'] and not data['skipped'],(path,data.get('error'),data.get('skipped'))
            return data
        for kind,label in [('cache','内存'),('disk','磁盘')]:
            if kind=='disk':
                page.once('dialog',lambda d:d.accept())
                saved,=action('disk-save','保存指定历史到磁盘')['saved']
                expect(output).to_contain_text(saved['hash'])
                packet=json.loads((root/'data/research-kline-cache'/f'{code}.json').read_bytes())
                assert packet['hash']==saved['hash'] and packet['payload']['rows']==bars
                assert saved['cachedAt']>=data['result']['asOf']>saved['observedAt']==at
                assert packet['payload']['observationHash']==digest and packet['payload']['volumeUnit']=='shares'
            result=action(kind+'-scan',label+'形态扫描')
            evidence,=result['cacheEvidence']
            assert evidence['firstObservations']==dict(sameDay=1,late=119,missing=0)
            assert evidence['provider']=='sina' and evidence['observationHash']==digest and evidence['observedAt']==at
            assert evidence['priceBasis']=='unadjusted' and evidence['lastVolumeShares']==bars[-1]['volume']
            expect(output).to_contain_text('当日收盘后 1 根 · 后补 119 根 · 缺失 0 根')
            expect(output).to_contain_text(digest)
            row,=result['result']['items']
            assert row['symbol']==code and row['quality']['timestamp']==at and row['patternDate']==day
            assert all(math.isclose(v,row['patterns']['inputs'][k],abs_tol=1e-9) for k,v in values.items())
            target=output.get_by_text(code+' · '+day+' · 形态与策略依据',exact=True)
            click(target)
            detail=target.locator('..')
            click(detail.get_by_text('逐项查看形态条件与缺项',exact=True))
            lines=detail.locator('details').filter(has_text='逐项查看形态条件与缺项').locator('tbody tr').all_inner_texts()
            checks=row['patterns']['checks']
            assert len(lines)==len(checks)==17
            for item,line in zip(checks,lines):
                status=dict(matched='命中',not_matched='未命中',insufficient_data='数据不足')[item['status']]
                assert line.split('\t')==[item['label'],status,item['detail'],str(item['requiredBars'])]
            assert row['strategy']['configHash'] in detail.inner_text()
            views.append(dict(width=width,kind=kind,evidence=evidence,config=row['strategy']['configHash'],
                              checks=len(lines),checksHash=sha(json.dumps(lines).encode()),funnel=result['result']['screeningFunnel']))
        page.close()
    assert all({k:v for k,v in x.items() if k not in ('width','kind')}=={k:v for k,v in views[0].items() if k not in ('width','kind')} for x in views)
    for path in ['cache-ledger','disk-ledger']:assert not post(path)['ok']
    for path in ['cache-scan','disk-save','disk-scan']:
        assert post(path,dict(origin,Authorization='Bearer '+visitor)).get('locked')
    assert not (root/'.kline_cache'/(code+'.json')).exists() and not events.read_text()
    raw.unlink()
    assert not post('cache-scan')['ok'] and not post('disk-scan')['ok']
    assert not post('disk-save')['saved']
    return dict(entry='C31',rawRowsChecked=len(rows),code=code,day=day,views=views,inputs=values,rawHash=raw.stem,observationHash=digest,
                chartUntouched=True,rawRemovalRejected=True,ledgerDenied=True,viewerDenied=True,
                notifications=0,physicalDevice=False,saved=saved)

if __name__=='__main__':main(verify)
