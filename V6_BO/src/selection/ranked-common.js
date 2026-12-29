'use strict';
// Shared reporting and policy calculations, f70ee237 server.js 5093, 5364, 5390 and 5689.
function listedDaysAgo(ld, asOf=Date.now()) {
  const input=String(ld??'');
  const m=/^(\d{4})(-?)(\d{2})\2(\d{2})$/.exec(input);
  if(!m)return null;
  const day=m[1]+'-'+m[3]+'-'+m[4],t=Date.parse(day+'T00:00:00Z');
  if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==day)return null;
  const days=Math.floor((asOf+8*3600000)/86400000)-t/86400000;
  return days>=0?days:null;
}
function scoreNoteOf(score, basis) {
  const b = basis;
  if (!b) return '';
  if (!b.rows) return '未评分（无K线，不是 0 分）';
  const miss = b.missing || [], par = b.partial || [];
  if (!miss.length && !par.length) return '';
  const seg = [];
  if (miss.length) seg.push('未计入：' + miss.join('、'));
  if (par.length) seg.push('窗口不足：' + par.join('、'));
  return `评分 ${score}（K线仅${b.rows}根，满分按${b.avail}计；${seg.join('；')}）`;
}
const WIN_RULE = {
  zt5:       { n: 5,  what: '近5日涨停基因窗口（精选池，gm 轮新增）' },
  zt90:      { n: 90, what: '涨停基因窗口（精选池）' },
  zt60:       { n: 60, what: '涨停基因窗口（趋势池）' },
  hi60:       { n: 60, what: '60日高点 / 回撤' },
  low95:      { n: 95, what: '95日低点' },
  hi20:       { n: 20, what: '20日高点（含今日）' },
  prevHigh20: { n: 20, what: '20日高点（不含今日）' },
  r20:        { n: 20, what: '近20日涨幅' },
  ma20:       { n: 20, what: '20日均线' },
  ma60:       { n: 60, what: '60日均线' },
  amp20:      { n: 20, what: '20日振幅' },
  news3:      { n: 3,  what: '新闻近3日归档（⛔ 自然日，不是交易日 —— 同一句「近3日」两种算法）' }
};
function winLabel(k, actualN) {
  const d = WIN_RULE[k]; if (!d) return '';
  const n = Number.isFinite(actualN) && actualN > 0 ? Math.min(actualN, d.n) : 0;
  return n ? n + '日' : d.n + '日';
}
function winShort(k, actualN) {
  const d = WIN_RULE[k]; if (!d) return '';
  const n = Number.isFinite(actualN) && actualN > 0 ? Math.min(actualN, d.n) : 0;
  if (!n || n >= d.n) return '';
  return `（数据仅${n}根，名义${d.n}日）`;
}
function signTxt(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? '+' : '';
}
function signNum(v, unit) {
  if (v == null) return '-';                 // ⛔ 判空在转数字之前
  const n = Number(v);
  if (!Number.isFinite(n)) return '-';
  const r = Math.round(n * 10) / 10;
  return (r > 0 ? '+' : '') + r + (unit || '');
}

module.exports={listedDaysAgo,scoreNoteOf,winLabel,winShort,signTxt,signNum};
