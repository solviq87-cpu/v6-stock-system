"""Controlled browser timer regression, never a market observation."""
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from threading import Thread
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright,expect


def verify():
    assets=Path(__file__).resolve().parents[1]/'public'
    class Local(SimpleHTTPRequestHandler):
        def log_message(self,*args):pass
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(assets))) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pl:
                browser=pl.chromium.launch(executable_path=shutil.which('chromium'))
                for width in (390,1440):
                    base=f'http://127.0.0.1:{server.server_port}'
                    page=browser.new_page(viewport={'width':width,'height':900},service_workers='block',has_touch=width==390)
                    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
                    page.goto(base+'/nova/market.js')
                    page.evaluate("""async()=>{
                      const {fastMovesPanel,fastObservationWindow}=await import('/nova/market.js');
                      const {createExpiryRepaint}=await import('/nova/ui.js');
                      const at=Date.now();
                      const data={checkedAt:at,phase:'morning',items:[14900,10000].map((age,i)=>({
                        code:'60000'+i,price:10,basePrice:9,quoteAt:at-age,spanMs:5000,risePct:11}))};
                      const timer=createExpiryRepaint({repaint:draw});
                      function draw(){
                        timer.watch(fastObservationWindow(data,Date.now()).deadlines);
                        document.body.replaceChildren(fastMovesPanel({fastStockMoves:data,trading:true,
                          servedAt:at,readMs:1},{},false,new Set()));
                      }
                      draw();
                    }""")
                    cards=page.locator('[data-move-key]')
                    expect(cards).to_have_count(2)
                    expect(cards.first).to_contain_text('仅历史观察',timeout=3000)
                    expect(cards.last).to_contain_text('到页面约不超过')
                    expect(cards.last).to_contain_text('仅历史观察',timeout=7000)
                    expect(cards.last).not_to_contain_text('到页面约不超过')
                    print(width,'two deadlines observed')
                    page.close()
                browser.close()
        finally:server.shutdown()


if __name__=='__main__':verify()
