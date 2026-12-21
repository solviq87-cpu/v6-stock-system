"""C04, FN017, REVIEW08. Local HTTP replay of the retained public subset only."""
from pathlib import Path
import json
import hashlib
from verify_brief58 import main, local_pair, expect


def verify(browser, base, password, root):
    inputs = Path(__file__).resolve().parents[2] / 'docs/validation'
    archive = json.loads((inputs / 'fayo-1149-auction199.json').read_bytes())
    source = json.loads((inputs / 'fayo-1149-followup201.json').read_bytes())
    rows = archive['rows']
    assert len(rows) == len(set(r['code'] for r in rows)) == 11
    assert all(batch['hashes']['auction_log.json'] == archive['archiveHash'] for batch in source['batches'])
    raw = json.dumps(rows, ensure_ascii=False).encode()
    path = root / 'auction_log.json'
    path.write_bytes(raw)
    edit, viewer, key, visitor, _, _ = local_pair(browser, base, password)
    events = root / 'wash-events'
    events.write_text('')
    roles = []
    for page, role, token in [(edit, 'edit', key), (viewer, 'view', visitor)]:
        page.route('**/*', lambda route: route.fallback() if route.request.url.startswith(base+'/') else route.abort())
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/pulse/auction-review')
        counts = {}
        for row in rows:
            page.get_by_role('button', name='读取最近竞价流水', exact=True).click()
            expect(page.locator('[data-auction-log]')).to_have_count(len(rows))
            with page.expect_response(lambda r: '/api/auction-review?' in r.url) as response:
                page.get_by_role('button', name='复盘 '+row['code'], exact=True).click()
            receipt = response.value.json()
            assert receipt['signal'] == row
            panel = page.locator('[data-auction-minutes]')
            expect(panel).to_be_visible()
            assert all(x in panel.inner_text() for x in row['why']+row['risk'])
            assert receipt['followup']['status'] == 'unknown'
            assert receipt['outcome']['pending']
            count = len((row['ticks'] or {}).get('bars', []))
            expect(panel.locator('svg circle')).to_have_count(count)
            counts[row['code']] = count
        # Check previously published observation envelopes separately in the
        # same real component. Do not insert them into the server's live cache.
        result = page.evaluate("""async ({rows,batches})=>{
          const {arFollowup}=await import('/nova/auction-review-summary.mjs');
          const {h,dateTime}=await import('/nova/ui.js');
          const samples=[];
          for(const batch of batches)for(const row of rows){
            const point=batch.points[row.code];if(!point)continue;
            const element=arFollowup(h,row,point,dateTime,true);
            if(element.dataset.auctionFollowup!==row.code||!element.textContent.includes('距09:30'))throw Error('bad observation');
            samples.push({code:row.code,quoteAt:point.quoteAt,below:element.textContent.includes('高开后低于昨收')});
          }
          return samples;
        }""", dict(rows=rows, batches=source['batches']))
        assert len(result) == 29 and sum(s['below'] for s in result) == 4
        page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
        roles.append(dict(role=role, width=page.viewport_size['width'], minutePoints=counts,
                          componentReplay=result))
    assert path.read_bytes() == raw and not events.read_text()
    return dict(archiveHash=archive['archiveHash'], subsetHash=hashlib.sha256(raw).hexdigest(),
                roles=roles, live=False, fullArchive=False, nextSessionVerified=False, pushCalls=0)


if __name__ == '__main__':
    main(verify)
