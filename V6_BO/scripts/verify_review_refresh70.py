"""Independent re-render check. Present and withdraw a real archived union, without changing the report."""
import hashlib,json,sys,threading
from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright

class Local(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

archive=Path(sys.argv[1]).read_bytes()
with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(Path(__file__).resolve().parents[1]/'public'))) as http, sync_playwright() as pw:
    threading.Thread(target=http.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page()
    page.goto('http://127.0.0.1:'+str(http.server_port)+'/nova/')
    test=page.evaluate("""async snap=>{
      const {renderCloseReview}=await import('/nova/close-review.js');
      const abort=new AbortController(),listeners=[];
      const base={closeSession:{day:snap.reviewMeta.tradeDate}};
      const ctx={role:"edit",state:base,signal:abort.signal,onState:fn=>listeners.push(fn)};
      const element=renderCloseReview(ctx,document.createElement('div'));
      document.body.replaceChildren(element);
      const pool=element.querySelector('[data-source-review]');
      const initial=pool.hidden;
      const refresh=state=>{ctx.state=state;for(const fn of listeners)fn()};
      refresh({...base,ztReviewPool:snap.reviewPool,ztReviewPoolMeta:snap.reviewMeta});
      const appeared=!pool.hidden&&pool.querySelector('summary').textContent.includes('57 只');
      refresh(base);
      const withdrawn=pool.hidden;
      abort.abort();
      return {initial,appeared,withdrawn};
    }""",json.loads(archive))
    assert all(test.values()),test
    browser.close()
    http.shutdown()
    print(json.dumps(dict(sha256=hashlib.sha256(archive).hexdigest(),controlledRefresh=test)))
