"""22.b. Independently compare a complete historical index path to both actual displays."""
import base64,hashlib,json,os,statistics
from pathlib import Path
from verify_pages85 import main,prepare,local_pair,wait_for_scan,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(editor,base,token)['closeScan']
    day=scan['day']
    packet=json.loads((Path(os.environ['FAYO_DATA_ROOT'])/'ths1149'/('sh000001-'+day+'.json')).read_text())
    raw=base64.b64decode(packet['data'])
    p=scan['indexPath']
    assert hashlib.sha256(raw).hexdigest()==p['indexHash']==packet['sha256']
    rows=json.loads(raw)['data']['sh000001']['day']
    prices=[float(r[2]) for r in rows]
    assert p['baselineDate']==rows[0][0] and p['sessions']==len(rows)-1
    for key,measure,level in [('peakDate','declineFromPeakPct',max(prices)),('troughDate','reboundFromTroughPct',min(prices))]:
        assert p[key]==rows[prices.index(level)][0]
        assert abs(p[measure]-100*(prices[-1]/level-1))<1e-8
    assert abs(p['quantityRatio']-float(rows[-1][5])/statistics.median(float(r[5]) for r in rows[:-1]))<1e-9
    assert p['classification']=='unknown' and p['volumeRatio'] is None and not p['canTrade']
    roles=[]
    for page,actor,key,width in [(editor,'edit',token,1440),(viewer,'view',visitor,390)]:
        page.set_viewport_size(dict(width=width,height=900))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+actor+"')")
        page.goto(base+('/' if actor=='edit' else '/m'))
        page.locator('button[data-go=review]:visible').first.click(timeout=12000)
        page.locator('#view-review [data-pool-review=REVIEW01]').click()
        line=page.locator('[data-index-path="'+scan['snapshotId']+'"]').first
        expect(line).to_be_visible(timeout=15000)
        text=line.inner_text()
        print(actor,text,flush=True)
        for label in [p['peakDate'],p['troughDate'],'反转未判定']+[format(p[k],'.2f') for k in ('quantityRatio','declineFromPeakPct','reboundFromTroughPct')]:
            assert label in text
        roles.append(dict(actor=actor,width=width,text=text))
    assert not events.read_text()
    return dict(path=p,roles=roles,snapshot=scan['snapshotId'],notifications=0)
if __name__=='__main__':main(verify,prepare)
