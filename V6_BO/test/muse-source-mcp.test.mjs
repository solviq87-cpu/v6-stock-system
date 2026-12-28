// AI/MCP 行情适配器离线测试：合成回包按 MCP JSON-RPC/SSE 协议构造，
// 非真实 Key 验收；各家延迟/上游/额度仍待本人注册后盘中验证。
import test from 'node:test';
import assert from 'node:assert/strict';
import { MCP_PROVIDERS, buildMcpCall, parseMcpResponse, callMcpTool,
  planSnapshotQuota, wudaoFreePaused }
  from '../public/nova/muse-source-mcp.mjs';

test('注册表: 独立性标注不冒充（东财同源/开合悟道上游未证/iFinD万得独立）', () => {
  assert.equal(MCP_PROVIDERS['eastmoney-miaoxiang'].independence, 'same-as-main');
  assert.equal(MCP_PROVIDERS.openbox.independence, 'unproven');
  assert.equal(MCP_PROVIDERS.wudao.independence, 'unproven');
  assert.equal(MCP_PROVIDERS['ifind-stock'].independence, 'independent');
  assert.equal(MCP_PROVIDERS['wind-aifin'].endpoint, null);
});

test('构造: 会员工具/写入工具/超批量/URL带Key/无公开端点均拒绝', () => {
  assert.equal(buildMcpCall('openbox', 'openbox_stock_institution').note,
    'member-tool-not-free');
  assert.equal(buildMcpCall('wudao', 'watchlist_add').note, 'write-tool-refused');
  assert.equal(buildMcpCall('openbox', 'openbox_stock_quote',
    { codes: Array(201).fill('600519') }).note, 'batch-over-provider-max');
  assert.equal(buildMcpCall('investoday', 'quote').note, 'key-in-url-refused');
  assert.equal(buildMcpCall('wind-aifin', 'get_stock_quote').note,
    'endpoint-not-public');
  const ok = buildMcpCall('openbox', 'openbox_stock_quote',
    { codes: ['600519', '000001'] });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.body.method, 'tools/call');
  assert.equal(ok.independence, 'unproven');
});

test('额度测算: 开合全市场10分钟一轮在免费额度内，悟道/iFinD不可测算', () => {
  const p = planSnapshotQuota('openbox', 5582, 24); // 4小时/10分钟
  assert.equal(p.callsPerSnapshot, 28);
  assert.equal(p.callsPerDay, 672);
  assert.equal(p.withinFreeQuota, true);
  assert.equal(planSnapshotQuota('openbox', 5582, 48).withinFreeQuota, false);
  assert.equal(planSnapshotQuota('wudao', 5582, 24).status, 'undetermined');
  assert.equal(planSnapshotQuota('eastmoney-miaoxiang', 5582, 24).status,
    'undetermined'); // 免费额度未公开，不当无限额
});

test('悟道免费档早盘暂停窗 09:15-10:30', () => {
  assert.equal(wudaoFreePaused(9 * 60 + 15), true);
  assert.equal(wudaoFreePaused(10 * 60 + 29), true);
  assert.equal(wudaoFreePaused(10 * 60 + 30), false);
  assert.equal(wudaoFreePaused(13 * 60), false);
});

test('解析: JSON/SSE成功标注vendor-calculated，错误一律undetermined', () => {
  const ok = parseMcpResponse(JSON.stringify({ jsonrpc: '2.0', id: 1,
    result: { content: [{ type: 'text', text: '{}' }] } }));
  assert.equal(ok.status, 'ok'); assert.equal(ok.kind, 'vendor-calculated');
  const sse = parseMcpResponse('event: message\ndata: {"jsonrpc":"2.0","id":1,'
    + '"result":{"structuredContent":{"last":10.5}}}\n\n');
  assert.equal(sse.status, 'ok'); assert.equal(sse.structured.last, 10.5);
  assert.equal(parseMcpResponse('{}', 401).note,
    'unauthorized-key-missing-or-invalid');
  assert.equal(parseMcpResponse('{}', 403).note, 'member-required-or-forbidden');
  assert.equal(parseMcpResponse('{}', 429).note, 'rate-or-quota-limited');
  assert.equal(parseMcpResponse(JSON.stringify({ error:
    { code: -32000, message: 'quota' } })).status, 'undetermined');
  assert.equal(parseMcpResponse(JSON.stringify({ result:
    { isError: true, content: [{ type: 'text', text: 'member_required' }] } }))
    .status, 'undetermined');
  assert.equal(parseMcpResponse('not-json').status, 'invalid');
  assert.equal(parseMcpResponse('').status, 'undetermined');
});

test('调用: 无Key不发请求；有Key只进请求头不回显', async () => {
  let called = 0;
  const fetchFn = async (url, init) => { called++;
    assert.equal(init.headers.Authorization, 'Bearer TESTKEY');
    assert.ok(!url.includes('TESTKEY'));
    return { status: 200, text: async () => JSON.stringify(
      { result: { content: [] } }) }; };
  const noKey = await callMcpTool('openbox', 'openbox_stock_quote', {},
    { fetchFn });
  assert.equal(noKey.note, 'api-key-not-provided'); assert.equal(called, 0);
  const r = await callMcpTool('openbox', 'openbox_stock_quote',
    { codes: ['600519'] }, { fetchFn, apiKey: 'TESTKEY' });
  assert.equal(r.status, 'ok'); assert.equal(called, 1);
  assert.ok(!JSON.stringify(r).includes('TESTKEY'));
});
