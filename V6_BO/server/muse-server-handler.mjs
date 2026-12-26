// 隔离服务端请求处理层（框架无关）：把真实身份/权限/写入回读串成完整闭环。
// 主工程集成时把其 HTTP 框架的 req 适配为 { method, url, headers, body } 传入，
// 把返回 { status, body } 写回响应即可；本模块不监听端口、不碰生产配置。
//
// 判定顺序（默认拒绝）：
//   1. 身份：Authorization Bearer token 验签+过期+服务端会话，失败 401。
//   2. 权限：permissionFor(服务端会话角色, method, route) 白名单，失败 403。
//      前端自报 role（x-role 头 / body.role / query.role）永不参与判定。
//   3. 处理器存在性：白名单内但未注册处理器 -> 501 如实，不造假成功。
//   4. GET 调只读处理器，结果脱敏；业务拒绝（ok:false/error 等）映射 422。
//      例外：readHandlers 值可为 { handle, verdict:true } 诊断裁决形态
//      （中央集成4 回读裁决）——裁决词（unknown/conflict/unverified 等）
//      是服务端自有判定而非上游数据拒绝，只做结构信封校验+脱敏+
//      模拟标记拒绝，ok:true→200、ok:false→422 且裁决体原样透传
//      （停显/差异组件等安全详情不被机器码吞掉）；普通函数形态不变。
//      POST 走写入执行器（规格校验+幂等+回读核对），状态码随执行器终态。
// 错误响应只回 { ok:false, error:<机器码> }，不回显正文/token/堆栈。

import { businessRejection } from '../public/nova/muse-wiring-runtime.mjs';
import { redactText, stripSensitive } from '../public/nova/muse-wiring-sensitive.mjs';
import { validateEnvelope } from '../public/nova/muse-wiring-envelope.mjs';
import { simulatedMarker } from '../public/nova/muse-wiring-state.mjs';
import { expandedTooLarge, snapshotExpanded } from '../public/nova/muse-wiring-write.mjs';

const MAX_BODY_BYTES = 256 * 1024;
// batch27b（登记项落地）：GET 结果大小/深度/节点上限——旧口径无上限，
// 5MB 字符串直通、深嵌套靠下游递归抛错兜底。迭代预扫描（不递归、
// 早停）后超限 502 如实拒绝，不截断冒充完整数据。阈值容纳全市场
// 名册级回包（数千行），apply 结果另有 executor 64KB outcome 上限。
const MAX_GET_RESULT_CHARS = 8 * 1024 * 1024;
const MAX_GET_RESULT_NODES = 10_000;
const MAX_GET_RESULT_DEPTH = 64;
function resultTooLarge(root) {
  // batch28b：展开计数——共享引用 DAG 旧 WeakSet 去重只算一份，
  // stripSensitive/JSON 展开爆炸（深度 12 实测 5s）；按访问次数计。
  return expandedTooLarge(root, { maxNodes: MAX_GET_RESULT_NODES,
    maxChars: MAX_GET_RESULT_CHARS, maxDepth: MAX_GET_RESULT_DEPTH });
}
export function createServerHandler(rawOpts = {}) {
  const {
  auth,
  writeExecutor,
  readHandlers = {},
  writeHandlers = {},
  logger = null,
  } = rawOpts ?? {};
  // batch93：handlers 非普通对象此前照单全收、请求期才
  // 501 掩盖集成配错；logger 非函数同理构造期明确拒绝。
  for (const [name, table] of [['readHandlers', readHandlers],
      ['writeHandlers', writeHandlers]])
    if (!table || typeof table !== 'object' || Array.isArray(table))
      throw new Error(`server-handler: ${name} 须为普通对象`);
  if (logger !== null && logger !== undefined &&
      typeof logger !== 'function')
    throw new Error('server-handler: logger 须为函数');
  if (!auth || typeof auth.authenticateAndAuthorize !== 'function') {
    throw new Error('server-handler: 必须注入 createServerAuth 实例');
  }
  if (!writeExecutor || typeof writeExecutor.execute !== 'function') {
    throw new Error('server-handler: 必须注入 createWriteExecutor 实例');
  }

  const log = (event, fields) => {
    if (typeof logger !== 'function') return;
    try { logger(redactText(JSON.stringify({ event, ...fields }))); } catch { /* 日志失败不影响判定 */ }
  };

  const fail = (status, error, extra = {}) => ({ status, body: { ok: false, error, ...extra } });

  async function handle(input = {}) {
    try { return await handleInner(input ?? {}); }
    // 意外抛错是服务端故障 500，不伪装客户端 400（store 故障另走 503）
    catch { return fail(500, 'internal-error'); }
  }
  async function handleInner({ method, url, headers = {}, body } = {}) {
    // batch28b：method/url 只认原始字符串——数组/toString 对象经
    // String() 强转曾绕过 permissionFor 严格口径（实测均 200）；
    // url 长度上限防超大 query 解析放大。
    if (typeof method !== 'string') return fail(405, 'method-not-allowed');
    if (typeof url !== 'string') return fail(404, 'unknown-route');
    if (url.length > 8192) return fail(414, 'uri-too-long');
    const m = method;
    // batch28b：headers 单遍扫描只提取所需三头并限条数——旧口径
    // spread+多次 Object.entries 全扫描，30k 头单请求 227ms；
    // 大小写重复冲突拒绝口径不变（batch26b/27b），无关头不读值
    // （毒化 getter 不触发），后续 gate 只拿单头快照不再全扫。
    const picked = {};
    try {
      if (headers && typeof headers === 'object' && !Array.isArray(headers)) {
        let count = 0;
        for (const k in headers) {
          if (!Object.prototype.hasOwnProperty.call(headers, k)) continue;
          if (++count > 512) return fail(400, 'too-many-headers');
          const name = k.toLowerCase();
          if (name !== 'authorization' && name !== 'x-idempotency-key' &&
              name !== 'x-role') continue;
          const v = headers[k];
          if (v == null) continue;
          if (name in picked && picked[name] !== v)
            return fail(400, 'duplicate-header-conflict');
          picked[name] = v;
        }
      }
    } catch { return fail(400, 'bad-headers'); }
    const gateHeaders = 'authorization' in picked
      ? { authorization: picked.authorization } : {};
    const headerValue = (name) => picked[name];
    // batch26b：auth 抛错收敛 503，不裸 500（写后复核另带 state unknown）
    const safeGate = (args) => {
      try { return auth.authenticateAndAuthorize(args); }
      catch { return { ok: false, status: 503,
        reason: 'session-store-unavailable', session: null }; }
    };
    // 原始路径先查点段/编码分隔符：URL 解析器会归一化 /api/./x，
    // 归一化后再查等于放行，须在原始串上拒绝。
    const rawUrl = url;
    // batch27b：WHATWG URL 解析器会剥除字面 tab/换行并修剪首尾空格，
    // '/api/sta\tte' 归一化成 '/api/state' 放行，与上游路由/日志口径
    // 分叉；原始串含控制字符/空格一律拒绝（合法请求须百分号编码）。
    if (/[\x00-\x20\x7f]/.test(rawUrl))
      return fail(404, 'unknown-route');
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrl) || rawUrl.startsWith('//'))
      return fail(404, 'unknown-route'); // 只认相对路径，绝对/协议相对 URL 不处理
    const rawPath = rawUrl.split(/[?#]/)[0];
    if (/(^|\/)\.\.?(\/|$)/.test(rawPath) || /%2[ef]/i.test(rawPath) ||
        rawPath.includes('\\'))
      return fail(404, 'unknown-route');
    let path;
    let query = {};
    try {
      const u = new URL(url, 'http://internal.invalid');
      path = u.pathname;
      query = Object.fromEntries(u.searchParams.entries());
    } catch {
      return fail(400, 'bad-url');
    }
    // 路径规范化攻击面：编码斜杠/反斜杠/点段一律拒绝，不做「聪明」归一化后放行。
    if (!path.startsWith('/api/') || path.includes('\\') || path.includes('//') ||
        path.split('/').includes('..') || path.split('/').includes('.')) {
      return fail(404, 'unknown-route');
    }
    if (m !== 'GET' && m !== 'POST') return fail(405, 'method-not-allowed');

    const gate = safeGate({
      headers: gateHeaders, method: m, route: path,
      claimedRole: headerValue('x-role') ?? query.role,
    });
    if (!gate.ok) {
      log('request.denied', { method: m, route: path, status: gate.status, reason: gate.reason });
      const error = gate.status === 503 ? 'session-store-unavailable'
        : gate.status === 401 ? 'unauthorized' : 'forbidden';
      return fail(gate.status, error, { reason: gate.reason });
    }
    const session = gate.session;

    if (m === 'GET') {
      // 中央集成4：条目单次捕获（getter 翻转防线同 POST spec）；
      // 函数=数据形态（全信封门），{handle,verdict:true}=裁决形态。
      let handler, verdict = false;
      try {
        const entry = readHandlers[path];
        if (typeof entry === 'function') handler = entry;
        else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
          handler = entry.handle; verdict = entry.verdict === true;
        }
      } catch { handler = null; }
      if (typeof handler !== 'function') return fail(501, 'handler-not-registered', { route: path });
      let result;
      try {
        // batch26b：handler 只拿会话副本，改写不污染写后/读后复核基准
        result = await handler({ session: { ...session,
          accountIds: Array.isArray(session.accountIds)
            ? [...session.accountIds] : session.accountIds },
          query, route: path });
      } catch (err) {
        log('request.error', { method: m, route: path });
        return fail(500, 'internal-error'); // 不向客户端回显适配器内部异常
      }
      if (!result || typeof result !== 'object' || Array.isArray(result))
        return fail(502, 'invalid-result');
      // GET 中途吊销/降级复核（batch21 中风险）：handler 执行期间会话
      // 被吊销/降级/换主体，结果不透传。
      const recheck = safeGate({
        headers: gateHeaders, method: m, route: path });
      // batch22 P4：读期间账户归属被移除/变更同样不透传
      const acctSet = (a) => a == null ? null
        : Array.isArray(a) ? [...a].sort().join('\n') : 'invalid';
      if (!recheck.ok || recheck.session?.sid !== session.sid ||
          recheck.session?.sub !== session.sub ||
          acctSet(recheck.session?.accountIds) !== acctSet(session.accountIds))
        return fail(recheck.status === 503 ? 503 : 403,
          recheck.status === 503 ? 'session-store-unavailable'
            : 'session-revoked-mid-read', { reason: recheck.reason });
      if (resultTooLarge(result))
        return fail(502, 'result-too-large',
          { reason: 'GET 结果超大小/深度上限，不透传' });
      // BigInt/函数等不可 JSON 序列化值先转字符串，集成方 stringify 不抛错
      const clean = JSON.parse(JSON.stringify(stripSensitive(result),
        (k, v) => typeof v === 'bigint' ? String(v) : v));
      if (verdict) {
        // 裁决形态：结构信封（类型/原型污染/深度）+ 模拟标记仍
        // fail-closed；ok 须布尔，状态码随裁决，裁决体脱敏透传。
        const senv = validateEnvelope(result, { structuralOnly: true });
        if (!senv.ok || simulatedMarker(result) ||
            typeof result.ok !== 'boolean')
          return fail(502, 'invalid-result',
            { reason: senv.ok ? 'verdict-shape' : senv.reason });
        clean.ok = result.ok; // 脱敏/克隆不得改写裁决结论
        return { status: result.ok ? 200 : 422, body: clean };
      }
      const env = validateEnvelope(result);
      if (!env.ok) {
        // batch21 B-H6：GET rejected 只回机器码，不透传业务体
        // （拒绝体可能夹带他人数据/敏感字段，脱敏不等于可透传）。
        return env.state === 'rejected'
          ? fail(422, 'business-rejected', { reason: 'business-rejected' })
          : fail(502, 'invalid-result', { reason: env.reason });
      }
      return { status: 200, body: clean };
    }

    // POST 写入
    // batch26b：spec 字段单次捕获——getter 翻转曾让 typeof 检查与
    // 实际执行的 apply 不是同一个函数；readback 缺失预检不落库。
    let specApply, specReadback, specVerify;
    try {
      const spec = writeHandlers[path];
      specApply = spec?.apply; specReadback = spec?.readback;
      specVerify = spec?.verify;
    } catch { return fail(501, 'handler-not-registered', { route: path }); }
    // readback 缺失由 executor 在 apply 前拒绝（batch26b）；handler
    // 不假设 executor 实现，只要求 apply 已注册。
    if (typeof specApply !== 'function') {
      return fail(501, 'handler-not-registered', { route: path });
    }
    if (body != null && (typeof body !== 'object' || Array.isArray(body))) {
      return fail(400, 'body-must-be-object');
    }
    // batch24b：正文以测长串解析快照，getter 翻转/apply 期间调用方
    // 改写 accountId 不得让执行与写后归属复核读到两份正文。
    // batch28b：正文单遍快照（展开计数+克隆，getter 只读一次，
    // 执行与写后归属复核同一份；DAG 正文不爆炸）
    const snapBody = snapshotExpanded(body ?? {},
      { maxNodes: 20000, maxChars: MAX_BODY_BYTES, maxDepth: 64 });
    if (!snapBody.ok)
      return snapBody.tooLarge ? fail(413, 'body-too-large')
        : fail(400, 'bad-body');
    body = snapBody.value;
    let bodyJson;
    try { bodyJson = JSON.stringify(body); } catch { return fail(400, 'bad-body'); }
    if (Buffer.byteLength(bodyJson, 'utf8') > MAX_BODY_BYTES)
      return fail(413, 'body-too-large');

    const headerKey = headerValue('x-idempotency-key');
    // 头/体幂等键不一致拒绝（防代理/客户端口径分叉导致去重失效）
    if (headerKey != null && body?.idempotencyKey != null &&
        headerKey !== body.idempotencyKey)
      return fail(400, 'idempotency-key-mismatch');
    const idempotencyKey = headerKey ?? body?.idempotencyKey;
    let outcome;
    try {
      outcome = await writeExecutor.execute({
        session, sessionAuthority: auth.sessionAuthority, route: path, body: body ?? {}, idempotencyKey,
        apply: specApply, readback: specReadback, verify: specVerify,
      });
    } catch {
      // batch26b：executor 抛错时 apply 可能已落库，如实 state unknown
      // 禁止换键重写，不裸 500 诱导客户端换键重试。
      return fail(502, 'executor-error',
        { state: 'unknown',
          note: '写入执行器异常，落库状态未知，禁止换键重写' });
    }
    // 写后复核：会话吊销/降级之外，账户归属中途被移除同样不报成功
    // （apply 可能已落库，state unknown，禁止换键重写）。
    const recheck = safeGate({ headers: gateHeaders, method: m, route: path });
    if (!recheck.ok)
      return fail(recheck.status === 503 ? 503 : 403,
        recheck.status === 503 ? 'session-store-unavailable' : 'session-revoked-mid-write',
        { reason: recheck.reason, state: 'unknown',
          note: '写后会话复核失败，结果未知，禁止换键重写' });
    const bodyAccountId = body?.accountId;
    const ownedBefore = bodyAccountId != null && Array.isArray(session.accountIds) &&
      session.accountIds.includes(bodyAccountId);
    const ownedAfter = bodyAccountId != null &&
      Array.isArray(recheck.session?.accountIds) &&
      recheck.session.accountIds.includes(bodyAccountId);
    if (recheck.session?.sid !== session.sid || recheck.session?.sub !== session.sub ||
        (ownedBefore && !ownedAfter))
      return fail(403, 'ownership-revoked-mid-write',
        { reason: 'account-ownership-changed-mid-write', state: 'unknown',
          note: '写期间账户归属被移除，结果未知，禁止换键重写' });
    // batch25b：executor outcome 形状/状态码校验 + JSON 安全克隆
    // (BigInt 转字符串同 GET 口径)；畸形 outcome 时 apply 可能已落库，
    // 如实 state:unknown 禁止换键重写，不裸 500/不透传字符串 status。
    let outcomeStatus; let outcomeBody;
    try {
      if (!outcome || typeof outcome !== 'object' || Array.isArray(outcome))
        throw new Error('invalid-outcome');
      // batch70 L10-07：outcome 一致性单次捕获校验——
      // ok === (state==='verified' && status===200)，且 verified/
      // 200 均不得与 ok:false 并存、非 ok 的 status 须 >=400、
      // state 须在已知词表。矛盾按畸形 outcome 映射 unknown/502，
      // 不透传 ok:true+500 之类假成功信号。
      const outcomeOk = outcome.ok;
      const outcomeState = outcome.state;
      outcomeStatus = outcome.status;
      const KNOWN_STATES = new Set(['verified', 'rejected', 'invalid-ack',
        'readback-failed', 'readback-mismatch', 'error-unknown', 'unknown',
        'unauthenticated', 'forbidden', 'invalid', 'not-registered',
        'store-unavailable', 'store-corrupt', 'conflict', 'in-progress',
        'capacity', 'claim-unavailable', 'ownership-unavailable']);
      if (typeof outcomeOk !== 'boolean' ||
          typeof outcomeState !== 'string' ||
          !KNOWN_STATES.has(outcomeState) ||
          !Number.isSafeInteger(outcomeStatus) ||
          outcomeStatus < 100 || outcomeStatus > 599 ||
          outcomeOk !== (outcomeState === 'verified' &&
            outcomeStatus === 200) ||
          (outcomeState === 'verified') !== outcomeOk ||
          (outcomeStatus === 200) !== outcomeOk ||
          (!outcomeOk && outcomeStatus < 400))
        throw new Error('invalid-outcome-consistency');
      const { status, ...rest } = outcome;
      // batch28b：outcome 展开量预扫描先于脱敏，DAG outcome 不透传
      if (expandedTooLarge(rest, { maxNodes: MAX_GET_RESULT_NODES,
          maxChars: 1024 * 1024, maxDepth: MAX_GET_RESULT_DEPTH }))
        throw new Error('outcome-too-large');
      outcomeBody = JSON.parse(JSON.stringify(stripSensitive(rest),
        (k, v) => typeof v === 'bigint' ? String(v) : v));
      // getter 翻转防线：回包 ok/state 以校验时捕获值为准。
      outcomeBody.ok = outcomeOk;
      outcomeBody.state = outcomeState;
      // Old idempotency stores can still contain private exception text.
      if (outcomeState === 'error-unknown' || outcomeState === 'readback-failed') {
        const op = outcomeState === 'error-unknown' ? 'apply' : 'readback';
        if (outcomeBody.reason !== op + '-timeout') outcomeBody.reason = op + '-failed';
      }
    } catch {
      return fail(502, 'invalid-executor-outcome',
        { state: 'unknown',
          note: '写入执行器返回畸形结果，落库状态未知，禁止换键重写' });
    }
    return { status: outcomeStatus, body: outcomeBody };
  }

  return { handle };
}

const isObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
