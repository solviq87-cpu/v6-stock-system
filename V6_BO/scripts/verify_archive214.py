"""C26. Replay the retained vendor response and check read boundaries in the original card."""
import os
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_capture64 import historical_transport
from verify_capture131 import verify as capture


def verify(browser,base,password,root):
    historical_transport(root,Path(os.environ['FAYO_DATA_ROOT'])/'ob36/observations')
    pair=local_pair(browser,base,password)
    result=capture(browser,base,password,root,pair=pair)
    page,viewer,token,visitor,origin,headers=pair
    url=base+'/api/research/stock-observations?symbol=600519&provider='
    assert viewer.request.get(url+'tencent',headers=dict(origin,Authorization='Bearer '+visitor)).json()['locked']
    rejected=['&view=bar','&mode=import','&code=600000','&provider=eastmoney','&token=x&token=y','&view=bars&asOf=0']
    for extra in rejected:
        reply=page.request.get(url+'tencent'+extra,headers=headers)
        assert reply.status==400 and not reply.json().get('result'),(extra,reply.status)
    files=list((root/'observations/600519').glob('*/*.json'))
    assert len(files)==1
    before=files[0].read_bytes()
    p=page
    bench=p.locator('#cardData-C26 .fy-signal-research-bench').first
    read=bench.get_by_role('button',name='核对原始历史')
    with p.expect_response(lambda r:r.url.startswith(url+'eastmoney')) as rx:
        read.click()
    empty=rx.value.json()['result']
    assert empty['history']['provider']=='eastmoney' and empty['history']['symbol']=='600519'
    expect(bench).to_contain_text('尚无已存档案')
    expect(bench).not_to_contain_text(result['hash'])
    bench.locator('select').first.select_option('tencent')
    def mismatched(route):
        response=route.fetch()
        data=response.json()
        data['result']['stock']['bars'][1]['provider']='eastmoney'
        route.fulfill(response=response,json=data)
    p.route('**/api/research/stock-observations?*',mismatched)
    read.click()
    expect(bench).to_contain_text('原始档案的证券')
    expect(bench).not_to_contain_text(result['hash'])
    p.unroute('**/api/research/stock-observations?*',mismatched)
    read.click()
    expect(bench).to_contain_text(result['hash'])
    assert before==files[0].read_bytes() and not (root/'wash-events').read_text()
    return dict(result,invalidQueries=len(rejected),emptyProvider='eastmoney',mixedBarRejected=True,
                originalRestored=True,viewerReadDenied=True,live=False)


if __name__=='__main__':
    main(verify)
