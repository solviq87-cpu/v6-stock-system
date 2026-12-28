import {payloadRejection} from './muse-wiring-state.mjs';

// Check transport and business status separately from the private rows.
// A locked position and historical trade outcomes are not session flags.
function rejected(data, toggle = false) {
  if (!data || typeof data !== 'object') return true;
  const {items, paper, ...envelope} = data;
  // The paper toggle receipt reports the new account state. An explicit
  // false is expected when pausing. matchesPaper verifies both copies.
  if (toggle && typeof envelope.enabled === 'boolean') delete envelope.enabled;
  return Boolean(payloadRejection(envelope));
}

export function holdingCheckLine(response){
  if(response?.ok!==true||rejected(response)||response.partial||response.hidden||response.readOnly||response.needPassword||
     !Number.isSafeInteger(response.fired)||response.fired<0||typeof response.time!=='string'||!/^([01]?\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(response.time))
    throw new Error('巡检时间或触发数无效，请核对服务记录');
  return '本次会话最近一次手工巡检 · 服务端时间 '+response.time+' · 触发 '+response.fired+' 项。仅统计符合提醒条件且未被静音或抑制的动作。零触发不能证明行情完整或没有风险。送达情况请查看投递追踪。';
}

// Native routes accept nested holdings and pool/pre accounts. Check the
// authoritative GET independently of the mutation receipt and UI refresh.
const holdings = '/api/holdings';
const paper = '/api/paper';
const declared = holdings + '?view=declared';
const pending = new WeakMap();

function editable(ctx) {
  if (ctx.sessionSignal?.aborted || ctx.signal?.aborted || ctx.role !== 'edit' || ctx.readOnlyPreview) throw Error('编辑会话已失效，请重新核对账户');
}

function completeBook(data) {
  if (data?.ok !== true || rejected(data) || data.hidden || data.partial || !Array.isArray(data.items) ||
      data.summary?.count !== data.items.length ||
      !data.items.every(row => typeof row?.code === 'string' && /^\d{6}$/.test(row.code))) return false;
  return new Set(data.items.map(row => row.code)).size === data.items.length;
}

function matchesDeclaration(body, before, data) {
  if (!completeBook(data)) return false;
  const {items, summary, cfg} = data;
  const {action, code, item, data: patch} = body;
  const row = items.find(value => value.code === (item?.code ?? code));
  switch (action) {
    case 'remove': return !row;
    case 'removeMany': return body.codes.every(id => !items.some(value => value.code === id));
    case 'clear': return items.length === 0;
    case 'capital': return summary.capital === body.capital;
    case 'cfg': return Object.entries(body.cfg).every(([key, value]) =>
      key === 'capital' ? summary.capital === value :
        cfg?.[key] === (['stopPct','reducePct'].includes(key) ? -1 : 1) * Math.abs(value));
    case 'lock': return row?.locked === true && row.shares === item.shares;
    case 'mute': return row?.muted === body.muted;
    case 'setlocked': return row?.locked === body.locked;
    case 'update':
    case 'add': {
      const entry = action === 'add' ? item : patch;
      const prev = before?.items.find(value => value.code === entry.code);
      const shares = entry.shares + (prev?.shares ?? 0);
      const cost = prev ? (prev.cost * prev.shares + entry.cost * entry.shares) / shares : entry.cost;
      const tags = [...new Set([...(prev?.tags ?? []), ...entry.tags]
        .map(tag => tag.trim().slice(0, 6)).filter(Boolean))].slice(0, 6);
      const name = action === 'add' ? entry.name.trim() : entry.name.slice(0, 20);
      return row?.shares === shares && (!name || name === row.code || row.name === name) && row.cost === Number(cost.toFixed(4)) &&
        row.locked === (entry.locked || Boolean(prev?.locked)) &&
        row.muted === (entry.mute || Boolean(prev?.muted)) &&
        row.note === (entry.note || prev?.note || '').slice(0, 60) &&
        JSON.stringify(row.tags) === JSON.stringify(tags);
    }
    default: return false;
  }
}

function matchesPaper(body, receipt, data) {
  const account = data?.paper?.[body.account];
  if (data?.ok !== true || rejected(data) || data.hidden || data.partial || !account || data.paper.hidden) return false;
  if (body.action === 'toggle') return typeof body.expectedEnabled === 'boolean' &&
    receipt.enabled === !body.expectedEnabled && account.enabled === receipt.enabled;
  if (body.action !== 'reset' && account.initial !== body.amount) return false;
  if (body.action === 'setInitialKeep') return true;
  return Number.isFinite(account.initial) && account.cash === account.initial &&
    account.realized === 0 && Array.isArray(account.positions) && !account.positions.length &&
    account.tradesTotal === 0 && Array.isArray(account.trades) && !account.trades.length;
}

export function accountReadbackRoute(path, action) {
  if (path === holdings && ['add','update','mute','setlocked','lock','remove','removeMany',
    'clear','capital','cfg'].includes(action)) return declared;
  if (path === paper && ['toggle','setInitial','setInitialKeep','reset'].includes(action)) return paper;
  return null;
}

export async function writeAccount(ctx, path, input, request) {
  editable(ctx);
  const body = structuredClone(input);
  const readPath = accountReadbackRoute(path, body.action);
  if (!readPath || (path === paper && !['pool','pre'].includes(body.account))) throw Error('不支持此账户操作');
  const mute=path===holdings&&body.action==='mute';
  if(mute&&typeof body.muted!=='boolean')throw Error('静音状态须为布尔值');
  const owner = ctx.sessionSignal || ctx.signal || ctx;
  const busy = pending.get(owner) || new Set();
  if (busy.has(path)) throw Error('正在核对账户变更，请勿重复操作');
  pending.set(owner, busy);
  busy.add(path);
  try {
    // Existing holdings accumulate at a weighted cost, not a replacement.
    const before = body.action === 'add' ? await request(ctx, readPath) : null;
    if (body.action === 'add' && !completeBook(before)) throw Error('无法核对原持仓，未提交加仓');
    if(path===holdings&&ctx.declarationRevision!==undefined){
      if(!/^[a-f0-9]{64}$/.test(ctx.declarationRevision)||before&&before.declarationRevision!==ctx.declarationRevision)
        throw Error('申报资产簿已变化，请重新读取后再操作');
      body.expectedDeclaration=ctx.declarationRevision;
    }
    editable(ctx);
    let receipt;
    try {
      receipt = await ctx.api(path, {method:'POST', body, signal:ctx.signal});
    } catch (error) {
      if ((error?.body && rejected(error.body)) || [401,403].includes(error?.status)) throw error;
      throw Error('提交结果未知，请重新读取账户核对，勿重复提交');
    }
    editable(ctx);
    if (receipt && rejected(receipt, path === paper && body.action === 'toggle')) throw Error(receipt.error || receipt.message || '账户变更未完成');
    if (receipt?.ok !== true) throw Error('变更回执缺失，请重新读取账户核对，勿重复提交');
    if(mute&&receipt.muted!==body.muted)throw Error('静音回执不符，请重新读取账户核对，勿重复提交');
    let data;
    try { data = await request(ctx, readPath); }
    catch { throw Error('已收到变更回执，但回读失败，请重新读取账户核对，勿重复提交'); }
    editable(ctx);
    if (!(path === holdings ? matchesDeclaration(body, before, data) : matchesPaper(body, receipt, data)))
      throw Error('账户回读与提交不符，请重新读取账户核对，勿重复提交');
    return {...receipt, msg:(receipt.msg || '账户已更新') + '，已回读核对'};
  } finally {
    busy.delete(path);
  }
}

const watch = '/api/fast-stock-moves/watch';

export function validWatchList(data) {
  if (data?.ok !== true || rejected(data) || data.partial || data.hidden || !Array.isArray(data.items) ||
      !Number.isSafeInteger(data.limit) || data.limit < data.items.length || data.limit <= 0 ||
      new Set(data.items.map(row => row?.code)).size !== data.items.length) return false;
  return data.items.every(row => {
    if (typeof row?.code !== 'string' || !/^(?:00|30|60|68|43|83|87|88|92)\d{4}$/.test(row.code) ||
        row.name !== undefined && (typeof row.name !== 'string' || row.name.length > 50)) return false;
    const c = row.condition;
    return c == null || (['above','below'].includes(c.direction) && Number.isFinite(c.price) &&
      c.price > 0 && Number.isFinite(c.approachDistance) && c.approachDistance >= 0 &&
      c.approachDistance < c.price && Number.isSafeInteger(c.expiresAt) && c.expiresAt > 0 &&
      Number.isFinite(new Date(c.expiresAt+28800000).getTime()));
  });
}

function matchesWatch(data, body) {
  if (!validWatchList(data)) return false;
  const row = data.items.find(stock => stock.code === body.code);
  if (!body.enabled) return !row;
  if (!row) return false;
  if (body.condition === undefined) return true;
  if (body.condition === null) return row.condition == null;
  return ['price','direction','approachDistance','expiresAt'].every(key =>
    row.condition?.[key] === body.condition[key]);
}

// Both the stock detail and the radar edit the same watch list.
export async function writeWatch(ctx, input, signal = ctx.signal) {
  const body = structuredClone(input);
  const check = () => {
    editable(ctx);
    if (signal?.aborted) throw Error('已切换股票，请重新核对自选监控');
  };
  check();
  const owner = ctx.sessionSignal || ctx.signal || ctx;
  const busy = pending.get(owner) || new Set();
  if (busy.has(watch)) throw Error('正在核对自选监控，请勿重复操作');
  pending.set(owner, busy);
  busy.add(watch);
  try {
    const receipt = await ctx.api(watch, {method:'POST', body, signal});
    check();
    if (!matchesWatch(receipt, body)) throw Error(receipt?.error || '自选变更回执不符，请刷新核对');
    const data = await ctx.api(watch, {method:'GET', signal});
    check();
    if (!matchesWatch(data, body) || data.limit !== receipt.limit ||
        data.items.length !== receipt.items.length || receipt.items.some((saved,i) => {
          const seen=data.items[i];
          return saved.code!==seen.code || saved.name!==seen.name ||
            ['price','direction','approachDistance','expiresAt'].some(k=>saved.condition?.[k]!==seen.condition?.[k]);
        })) throw Error('自选回读与提交不符，请刷新核对');
    return data;
  } finally {
    busy.delete(watch);
  }
}
