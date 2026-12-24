function renderWashTrend(d){
  const card = document.getElementById('wtCard');
  const body = document.getElementById('wtBody');
  const meta = document.getElementById('wtMeta');
  if (!card || !body) return;
  if (d && d.locked){ card.style.display = 'none'; return; }
  card.style.display = '';
  const items = (d && d.items) || [];
  const t = d && d.asOf ? new Date(d.asOf).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}) : '';
  const verifiedEmpty = d && d.count === 0 && d.completeForScope === true && !d.freezeUnavailable && !d.error;
  meta.innerHTML = (items.length || verifiedEmpty ? items.length + ' 只' : '数量待核验') + (t ? ' · ' + t : '') + (d && d.frozen ? ' · 🔒收盘已锁' : '') + ' <button class="qp-refresh" onclick="event.stopPropagation();loadWashTrend(true)">🔄 刷新</button>';
  // lu：主板/创业板无命中回退全板块时，说明行必须可见（否则创业板票出现在主板页签像数据出错）
  if (d && d.boardFallback) meta.innerHTML += ' <span style="color:#e67700;font-size:12px">（本页签无命中·已回退全板块）</span>';
  // ki 轮：主板/创业板/全部口径切换（与竞价共振同 pattern，localStorage 记忆 wtBoard）
  const board = window._wtBoard || 'all';
  const filterBar = '<div class="ar-filter" onclick="event.stopPropagation()">'
    + ['all','main','gem'].map(k => `<button class="${k === board ? 'on' : ''}" onclick="setWtBoard('${k}')">${{all:'全部',main:'主板',gem:'创业板'}[k]}</button>`).join('')
    + '</div>';
  if (!items.length){
    body.innerHTML = filterBar + '<div class="empty">' + (d && d.note ? esc(d.note) : verifiedEmpty ? '暂无命中' : '等待后台发布有效结果') + '</div>';
    return;
  }
  body.innerHTML = filterBar + items.map(x => {
    const reasons = (x.reasons || []).map((r, i) => `<span class="id">${i + 1}</span>${esc(r)}`).join('<br>');
    const sectorLine = x.sector ? `<div class="qp-sector">所属板块：${esc(x.sector)}</div>` : '';
    const moneyLine = Number.isFinite(x.mainPct) ? `<span class="tag" title="当日主力净流入占比">主力净占比 ${x.mainPct}%</span>` : '';
    // kl/km 轮：分级触发——黄灯=放量站上5日线(量比>1.5)，红灯=再站上10日线且量≥前5日均量1.9倍
    const breakLine = x.breakout && x.breakout.fired
      ? (x.breakout.level === 'red'
        ? `<span class="tag" style="background:rgba(255,77,79,.18);color:#ff4d4f" title="${esc(x.breakout.text)}">🔴 洗盘结束·红灯</span>`
        : `<span class="tag" style="background:rgba(250,173,20,.15);color:${x.breakout.suspect ? '#ff4d4f' : '#faad14'}" title="${esc(x.breakout.text)}">${x.breakout.suspect ? '⚠️🟡' : '🟡'} 洗盘结束·黄灯${x.breakout.suspect ? '(存疑)' : ''}</span>`)
      : '';
    return `<div class="qp-item">
      <div class="qp-head">
        <span class="nm">${esc(x.name)}<span class="tag">${esc(x.code)}</span></span>
        <span class="pc ${x.pct>0?'up':x.pct<0?'down':'flat'}">${x.pct>0?'+':''}${x.pct.toFixed(1)}% · ${x.signal === '吸筹' ? '📥吸筹' : '🧹洗盘'}+${x.score}分</span>
      </div>
      <div style="margin:3px 0">${moneyLine}${breakLine}</div>
      ${sectorLine}
      <div class="qp-reason">${reasons}</div>
    </div>`;
  }).join('');
}

function setWtBoard(board){
  window._wtBoard = ['main','gem'].includes(board) ? board : 'all';
  try { localStorage.setItem('wtBoard', window._wtBoard); } catch(e) {}
  loadWashTrend(false);
}

let washReadGeneration = 0;
async function loadWashTrend(){
  const request = ++washReadGeneration;
  const t = getToken();
  if (!t) return;
  const board = window._wtBoard || (window._wtBoard = (function(){ try { return localStorage.getItem('wtBoard') || 'all'; } catch(e) { return 'all'; } })());
  try {
    const r = await fetch('/api/wash-trend/published?board=' + encodeURIComponent(board),
      {headers:{Authorization:'Bearer '+t},cache:'no-store'});
    if(request!==washReadGeneration || t!==getToken() || board!==window._wtBoard)return;
    if (r.status === 401 || r.status === 403){
      const c = document.getElementById('wtCard'); if (c) c.style.display = 'none';
      return;
    }
    if (!r.ok) throw Error('读取失败');
    const d = await r.json();
    if(request===washReadGeneration && t===getToken() && board===window._wtBoard)renderWashTrend(d);
  } catch(e) {
    if(request===washReadGeneration && t===getToken() && board===window._wtBoard)
      renderWashTrend({items:[],note:'洗盘观察读取失败，请稍后重试'});
  }
}
