"""Shared C26 product entry and independent reference calculations."""
import json,statistics
from playwright.sync_api import expect


def open_observation(browser,base,token,width,preopen=None):
    page=browser.new_page(service_workers='block',viewport=dict(width=width,height=940),is_mobile=width==390,has_touch=width==390)
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.set_default_timeout(12000)
    if preopen:page.clock.set_fixed_time((preopen+60000)/1000)
    page.goto(base+('/' if width==1440 else '/m'),wait_until='domcontentloaded')
    if width==390:
        page.locator('#bottomMore').click()
        target=page.locator('#sideDrawer [data-anchor=card-C20]').first
        group=target.locator('xpath=../..')
        if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
        target.click()
    else:page.locator('#deskDash button[data-anchor=card-C20]').first.click()
    page.get_by_role('link',name='核对市场宽度与涨跌分布',exact=True).click()
    page.on('dialog',lambda d:d.accept())
    button=page.get_by_role('button',name='验证市场观测',exact=True)
    bench=page.locator('.fy-signal-research-bench').filter(has=button)
    expect(button).to_be_enabled(timeout=15000)
    return page,bench,button


def reference(changes,total):
    downs=[x for x in changes if x<0]
    n=len(changes)
    q=statistics.quantiles(changes,method='inclusive')
    return dict(medianPct=statistics.median(changes),meanPct=statistics.mean(changes),
                declinerMeanPct=statistics.mean(downs),downShare=len(downs)/n,
                minimumDownShare=len(downs)/total,maximumDownShare=(len(downs)+total-n)/total,
                returnIqrPctPoints=q[2]-q[0],returnPopulationSdPctPoints=statistics.pstdev(changes))


def verify_distribution(bench,expected):
    def fmt(v):return f'{v:.3f}'.rstrip('0').rstrip('.')
    labels={'实收下跌占比':fmt(expected['downShare']*100)+'%',
            '名册下跌占比范围':fmt(expected['minimumDownShare']*100)+'% 至 '+fmt(expected['maximumDownShare']*100)+'%',
            '下跌股平均涨跌幅':fmt(expected['declinerMeanPct'])+'%',
            '等权平均涨跌幅':fmt(expected['meanPct'])+'%','涨跌幅中位数':fmt(expected['medianPct'])+'%',
            '涨跌幅四分位距':fmt(expected['returnIqrPctPoints'])+' 个百分点'}
    for label,value in labels.items():
        expect(bench.locator('.fy-metric').filter(has_text=label).locator('strong')).to_have_text(value)
    return labels
