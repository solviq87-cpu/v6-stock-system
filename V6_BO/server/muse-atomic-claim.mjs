// 跨进程原子占键（架构收敛第二/三轮）：
// 发布走「写完整临时文件 → link() 原子占位」，不存在空文件窗口；
// 损坏/空占位按 mtime 宽限期回收（不立即偷），过期占位回收；
// 第三轮：claim/reclaim/release/renew 全部进 per-key 互斥临界区
// （mkdir 原子锁目录，消除 check-then-act 竞态），续租 renew() 延长
// expiresAt 并推进 fencing 代次 gen，回收者 gen+1，下游可用
// fencingToken 拒绝旧持有人。占位文件 0600、元数据大小上限、
// expiresAt 远期伪造按损坏处理（宽限后回收）。
import { open, readFile, rename, unlink, mkdir, link, stat, rmdir, rm, utimes, writeFile, readdir } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { join } from 'node:path';

const fileFor = (dir, key) =>
  join(dir, createHash('sha256').update(String(key).normalize('NFC')).digest('hex') + '.claim');
const MAX_META_BYTES = 4096;
const MUTEX_STALE_MS = 10_000;
const MUTEX_WAIT_MS = 5_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MAX_TTL_MS = 7 * 24 * 3600_000;
const MIN_TTL_MS = 1_000; // 下限：低于 executor 续租地板/互斥开销会被误偷
const CLOCK_SKEW_MS = 60_000;
export function createAtomicClaimStore(rawOpts = {}) {
  const { dir, ttlMs = 30_000, graceMs = 5_000,
  now = () => Date.now(), mutexStaleMs = MUTEX_STALE_MS,
  mutexWaitMs = MUTEX_WAIT_MS } = rawOpts ?? {};
  if (typeof now !== 'function')
    throw new Error('atomic-claim: now 必须为函数');
  if (!dir || typeof dir !== 'string') throw new Error('atomic-claim: dir 必填');
  if (!Number.isFinite(ttlMs) || ttlMs < MIN_TTL_MS || ttlMs > MAX_TTL_MS)
    throw new Error(`atomic-claim: ttlMs 必须在 [${MIN_TTL_MS}, ${MAX_TTL_MS}] 内`);
  if (!Number.isFinite(graceMs) || graceMs < 0 || graceMs > 5 * 60_000)
    throw new Error('atomic-claim: graceMs 必须在 [0, 300000] 内');
  if (!Number.isFinite(mutexStaleMs) || mutexStaleMs < 100 || mutexStaleMs > 60_000)
    throw new Error('atomic-claim: mutexStaleMs 必须在 [100, 60000] 内');
  if (!Number.isFinite(mutexWaitMs) || mutexWaitMs < 50 || mutexWaitMs > 60_000)
    throw new Error('atomic-claim: mutexWaitMs 必须在 [50, 60000] 内');

  async function publish(file, meta) {
    const tmp = `${file}.tmp-${meta.token}`;
    const fh = await open(tmp, 'wx', 0o600);
    try { await fh.writeFile(JSON.stringify(meta)); await fh.sync(); }
    finally { await fh.close(); }
    try { await link(tmp, file); return true; }
    catch (e) { if (e?.code === 'EEXIST') return false; throw e; }
    finally { await unlink(tmp).catch(() => {}); }
  }

  async function readMeta(file) {
    try {
      const st = await stat(file);
      // batch27b：占位被植成 FIFO/设备/套接字（或符号链接指向之）时
      // readFile 永久阻塞、心跳续命互斥锁，该键 claim 挂死；非普通
      // 文件一律按损坏占位走宽限回收（目录同口径，rm 只删链接本身）。
      if (!st.isFile()) return { corrupt: true, mtimeMs: st.mtimeMs };
      if (st.size > MAX_META_BYTES) return { corrupt: true, mtimeMs: st.mtimeMs };
      const meta = JSON.parse(await readFile(file, 'utf8'));
      return { meta, mtimeMs: st.mtimeMs };
    } catch (e) {
      if (e?.code === 'ENOENT') return null;
      try { const st = await stat(file); return { corrupt: true, mtimeMs: st.mtimeMs }; }
      catch { return null; }
    }
  }

  // per-key 互斥（第八轮竞态整改）：mkdir 原子抢锁 + owner token 文件
  // 标识持有人；持锁期间心跳刷新 lockdir/owner mtime，活持有人（临界区
  // 异步 IO 慢）不被当陈旧锁偷走；释放时核 owner token，锁已被回收
  // 换代时绝不删除继任者的 lockdir（旧实现无条件 rmdir 会删新锁，
  // 第三方随即闯入临界区）。陈旧回收 rename 抢占后复核 grave mtime：
  // 心跳竞态下其实仍新鲜则尝试 rename 回原位。grave 递归清理（含
  // owner 文件，旧 rmdir 必然失败泄漏）。
  async function withMutex(file, fn) {
    const lockDir = `${file}.lockdir`;
    const ownerFile = join(lockDir, 'owner');
    const token = `${process.pid}-${randomBytes(12).toString('hex')}`;
    const deadline = Date.now() + mutexWaitMs;
    for (;;) {
      try {
        await mkdir(lockDir);
        try { await writeFile(ownerFile, token, { flag: 'wx', mode: 0o600 }); }
        catch (e) { await rmdir(lockDir).catch(() => {}); throw e; }
        break;
      } catch (e) {
        if (e?.code !== 'EEXIST') throw e;
        let stale = false;
        try {
          const st = await stat(lockDir);
          stale = Date.now() - st.mtimeMs > mutexStaleMs ||
            st.mtimeMs > Date.now() + CLOCK_SKEW_MS;
        } catch {
          // batch24b：陈旧/stat 失败分支同样受 deadline 约束，
          // lockdir 被反复重植时不无界自旋绕过 mutexWaitMs。
          if (Date.now() > deadline) throw new Error('atomic-claim: mutex timeout');
          await sleep(1);
          continue;
        }
        if (stale) {
          if (Date.now() > deadline) throw new Error('atomic-claim: mutex timeout');
          const grave = `${lockDir}.grave-${randomBytes(8).toString('hex')}`;
          try {
            await rename(lockDir, grave);
            const gst = await stat(grave).catch(() => null);
            if (gst && Date.now() - gst.mtimeMs <= mutexStaleMs &&
                gst.mtimeMs <= Date.now() + CLOCK_SKEW_MS) {
              // 回收竞态：原持有人心跳刚刷新，锁其实活着——放回原位等待。
              try { await rename(grave, lockDir); }
              catch { await rm(grave, { recursive: true, force: true }).catch(() => {}); }
            } else {
              await rm(grave, { recursive: true, force: true }).catch(() => {});
            }
            continue;
          } catch { /* 别人已回收，继续等 */ }
        }
        if (Date.now() > deadline) throw new Error('atomic-claim: mutex timeout');
        await sleep(5 + Math.floor(Math.random() * 10));
      }
    }
    const heartbeat = setInterval(() => {
      readFile(ownerFile, 'utf8').then(async (cur) => {
        if (cur !== token) return; // 已被换代，不碰继任者的锁
        const t = new Date();
        await utimes(ownerFile, t, t).catch(() => {});
        await utimes(lockDir, t, t).catch(() => {});
      }).catch(() => {});
    }, Math.max(25, Math.floor(mutexStaleMs / 4)));
    heartbeat.unref?.();
    try { return await fn(); }
    finally {
      clearInterval(heartbeat);
      // batch23b mutex TOCTOU：旧实现 read owner==token 后按路径
      // unlink+rmdir，校验与删除之间被陈旧回收换代时删的是继任者
      // 的锁。改原子 rename lockDir 到唯一 grave 后在 grave 内验
      // owner：只删 grave（唯一路径），永不按 lockDir 路径删除；
      // grave 内 owner 非己（已被回收、继任者已装锁）则 rename
      // 回原位恢复，恢复失败（第三方已抢占）清理 grave。
      // 残余：持锁进程暂停超 stale 被回收后又 resume 的极端窗口
      // 仍可能短暂移走继任者锁目录，靠 heartbeat+stale 阈值与
      // fencing gen 下游校验兜底（无条件删除原语不存在）。
      const cur = await readFile(ownerFile, 'utf8').catch(() => null);
      if (cur === token) {
        const grave = `${lockDir}.grave-${randomBytes(8).toString('hex')}`;
        try {
          await rename(lockDir, grave);
          const owner = await readFile(join(grave, 'owner'), 'utf8')
            .catch(() => null);
          if (owner === token) {
            await rm(grave, { recursive: true, force: true }).catch(() => {});
          } else {
            try { await rename(grave, lockDir); }
            catch { await rm(grave, { recursive: true, force: true }).catch(() => {}); }
          }
        } catch { /* lockDir 已被回收/不存在，不按路径强删 */ }
      }
      // cur !== token：锁已被陈旧回收换代，继任者 lockdir 不得触碰。
    }
  }

  async function claim(key) {
    // batch26b：键必须为非空字符串——String(key) 强转曾让 null/'null'、
    // 123/'123' 碰撞同一占位，跨主体误占/误拒。
    if (typeof key !== 'string' || key.length === 0 || key.length > 512)
      throw new Error('atomic-claim: key 必须为 1..512 字符字符串');
    await mkdir(dir, { recursive: true });
    const file = fileFor(dir, key);
    return withMutex(file, async () => {
      const token = randomBytes(16).toString('hex');
      const existing = await readMeta(file);
      if (!existing) {
        const meta = { token, pid: process.pid, at: now(), gen: 1, epoch: 0,
          ttlMs, expiresAt: now() + ttlMs };
        if (await publish(file, meta)) return held(file, token, meta);
        return { ok: false, reason: 'held-unknown' };
      }
      const m = existing.meta;
      const t = now();
      // 元数据规整性：token/ttl/at/expires 任一越界即损坏（ttl 超 7d、
      // at 在未来超时钟容差、expires 超 at+ttl 均不认），损坏走宽限回收；
      // at 远期未来（>7d，合法持有人不可能）属毒化，立即回收不占宽限。
      const metaTtl = m && Number.isFinite(m.ttlMs) && m.ttlMs >= MIN_TTL_MS &&
        m.ttlMs <= MAX_TTL_MS ? m.ttlMs : null;
      const sane = m && typeof m.token === 'string' && m.token.length >= 1 &&
        metaTtl != null && Number.isFinite(m.at) && Number.isFinite(m.expiresAt) &&
        m.at <= t + CLOCK_SKEW_MS && m.expiresAt > m.at &&
        m.expiresAt <= m.at + metaTtl + CLOCK_SKEW_MS &&
        m.expiresAt <= t + MAX_TTL_MS + CLOCK_SKEW_MS;
      const released = m?.released === true;
      // batch24b：gen/epoch 非法（类型/负数/小数）held-unknown 不回收，
      // 旧口径过期后 gen 复位 1 与旧持有人 fencingToken 碰撞；
      // epoch 缺失为旧记录兼容按 0，gen 缺失的规整 meta 同样不回收。
      const genSane = Number.isSafeInteger(m?.gen) && m.gen >= 1;
      const epochSane = m?.epoch === undefined ||
        (Number.isSafeInteger(m.epoch) && m.epoch >= 0);
      if (m && typeof m === 'object' &&
          (('gen' in m && !genSane) || ('epoch' in m && !epochSane) ||
           (sane && !genSane)))
        return { ok: false, reason: 'held-unknown' };
      // batch22 P12：损坏墓碑（released 但 meta 不完整/gen 非法）
      // held-unknown 不回收，fencing gen 不复用；需集成清理占位文件
      if (released && !(sane && Number.isSafeInteger(m.gen) && m.gen >= 1 &&
          Number.isSafeInteger(m.epoch) && m.epoch >= 0))
        return { ok: false, reason: 'held-unknown' };
      if (sane && !released && m.expiresAt > t)
        return { ok: false, reason: 'held' };
      const farFuturePoison = m && Number.isFinite(m.at) && m.at > t + MAX_TTL_MS;
      if (!sane && !released && !farFuturePoison && t - existing.mtimeMs < graceMs)
        return { ok: false, reason: 'held-unknown' }; // 损坏/伪造占位宽限期内不偷
      // 临界区内回收+发布：无 check-then-act 窗口，fencing 代次推进。
      // gen 耗尽且已过期/损坏可回收：epoch+1、gen 复位 1，fencingToken
      // 带 epoch 前缀与旧持有人区分，不再永久 gen-exhausted 毒化该键；
      // 未过期耗尽占位上面已按 held 返回，不偷。
      const exhausted = Number.isSafeInteger(m?.gen) &&
        m.gen >= Number.MAX_SAFE_INTEGER;
      const epochBase = Number.isSafeInteger(m?.epoch) && m.epoch >= 0 ? m.epoch : 0;
      // batch25b：gen+epoch 双耗尽无法推进 fencing，拒绝回收不复位碰撞
      if (exhausted && epochBase >= Number.MAX_SAFE_INTEGER)
        return { ok: false, reason: 'held-unknown' };
      const epoch = epochBase + (exhausted ? 1 : 0);
      const gen = exhausted ? 1
        : (Number.isSafeInteger(m?.gen) && m.gen >= 0 ? m.gen : 0) + 1;
      // batch26b：占位被植成目录时 unlink 必然失败、publish 永远
      // EEXIST，该键永久 held-unknown。互斥临界区内递归清理目录占位
      // （路径为 dir 内哈希名；符号链接 rm 只删链接本身）。
      await unlink(file).catch(async () => {
        await rm(file, { recursive: true, force: true }).catch(() => {});
      });
      const meta = { token, pid: process.pid, at: t, gen, epoch, ttlMs,
        expiresAt: t + ttlMs };
      if (await publish(file, meta)) return held(file, token, meta);
      return { ok: false, reason: 'held-unknown' };
    });
  }

  function held(file, token, meta) {
    let gen = meta.gen;
    let epoch = Number.isSafeInteger(meta.epoch) ? meta.epoch : 0;
    let expiresAt = meta.expiresAt;
    const fence = () => (epoch > 0 ? `${epoch}-${gen}` : gen);
    return {
      ok: true, token,
      get gen() { return gen; },
      get epoch() { return epoch; },
      get fencingToken() { return fence(); },
      get expiresAt() { return expiresAt; },
      async renew() {
        return withMutex(file, async () => {
          const cur = await readMeta(file);
          if (cur?.meta?.token !== token || cur.meta.released === true)
            return { ok: false, reason: 'not-holder' };
          // batch24b：gen/epoch 被篡改非法时不续租（防 fencing 复位）
          if (!(Number.isSafeInteger(cur.meta.gen) && cur.meta.gen >= 1) ||
              !(cur.meta.epoch === undefined ||
                (Number.isSafeInteger(cur.meta.epoch) && cur.meta.epoch >= 0)))
            return { ok: false, reason: 'not-holder' };
          if (!(cur.meta.expiresAt > now())) return { ok: false, reason: 'expired' }; // 过期不复活
          const exhausted = Number.isSafeInteger(cur.meta.gen) &&
            cur.meta.gen >= Number.MAX_SAFE_INTEGER;
          const nextEpoch = (Number.isSafeInteger(cur.meta.epoch) ? cur.meta.epoch : epoch) +
            (exhausted ? 1 : 0);
          // batch25b：双耗尽不续租复位 fencing
          if (!Number.isSafeInteger(nextEpoch))
            return { ok: false, reason: 'fencing-exhausted' };
          const nextGen = exhausted ? 1
            : (Number.isSafeInteger(cur.meta.gen) ? cur.meta.gen : gen) + 1;
          // renew 同步推进 at：否则 expiresAt-at 超过 ttl+容差会被他人判损坏偷键
          const next = { ...cur.meta, ttlMs, at: now(), gen: nextGen,
            epoch: nextEpoch, expiresAt: now() + ttlMs };
          const tmp = `${file}.tmp-${token}-renew`;
          const fh = await open(tmp, 'wx', 0o600).catch(async (e) => {
            if (e?.code === 'EEXIST') { await unlink(tmp).catch(() => {}); return open(tmp, 'wx', 0o600); }
            throw e;
          });
          try { await fh.writeFile(JSON.stringify(next)); await fh.sync(); }
          finally { await fh.close(); }
          await rename(tmp, file);
          gen = next.gen; epoch = next.epoch; expiresAt = next.expiresAt;
          return { ok: true, gen, epoch, fencingToken: fence(), expiresAt };
        }).catch((e) => {
          if (e?.code === 'ENOENT') return { ok: false, reason: 'not-holder' };
          throw e;
        });
      },
      async release() {
        return withMutex(file, async () => {
          const cur = await readMeta(file);
          if (cur?.meta?.token !== token) return false;
          if (cur.meta.released === true) return true;
          // batch21 中风险：fencing gen 不复用——释放留墓碑保留 gen，
          // 下一持有人 gen+1，旧 fencingToken 永不重现。
          // batch25b：旧记录 epoch 缺失按兼容口径补 0，墓碑不毒化该键
          const tomb = { ...cur.meta, released: true, releasedAt: now(),
            ...(cur.meta.epoch === undefined ? { epoch: 0 } : {}) };
          const tmp = `${file}.tmp-${token}-release`;
          const fh = await open(tmp, 'wx', 0o600).catch(async (e) => {
            if (e?.code === 'EEXIST') { await unlink(tmp).catch(() => {}); return open(tmp, 'wx', 0o600); }
            throw e;
          });
          try { await fh.writeFile(JSON.stringify(tomb)); await fh.sync(); }
          finally { await fh.close(); }
          await rename(tmp, file);
          return true;
        }).catch((e) => {
          if (e?.code === 'ENOENT') return false;
          throw e;
        });
      },
    };
  }

  // batch28b：tombstone/孤儿 tmp 回收——旧口径每键释放留墓碑文件
  // 永不清理，多键写致文件/inode 无界增长（实测 50 键留 50 文件，
  // 无 prune API）。只删 released 且 releasedAt 早于 retention 的
  // 墓碑：互斥临界区内重读核 token/gen/releasedAt 后删，与
  // claim/renew/release 同一原子域，不删活跃占位。retention 应
  // 不小于幂等记录 TTL（executor 以 ttlMs 传入）：记录过期后同键
  // 本就允许重执行，fencing 代次重置与该口径一致；retention 内
  // 墓碑保留，旧 fencingToken 不复现。单次删除上限防回收本身
  // 成为 IO 洪泛；mtime 先行便宜过滤，不逐文件读内容。
  async function prune(rawArgs = {}) {
    const { retentionMs = MAX_TTL_MS, limit = 256 } = rawArgs ?? {};
    if (!Number.isFinite(retentionMs) || retentionMs < 0 ||
        retentionMs > MAX_TTL_MS)
      throw new Error(`atomic-claim: retentionMs 必须在 [0, ${MAX_TTL_MS}] 内`);
    if (!Number.isSafeInteger(limit) || limit < 1) limit = 256;
    const cutoff = now() - retentionMs;
    let names;
    try { names = await readdir(dir); }
    catch (e) {
      if (e?.code === 'ENOENT') return { deleted: 0, tmpDeleted: 0 };
      throw e;
    }
    let deleted = 0, tmpDeleted = 0;
    for (const name of names) {
      const file = join(dir, name);
      if (name.includes('.claim.tmp-')) {
        // publish 孤儿 tmp（崩溃残留）：发布在互斥内瞬时完成，
        // mtime 超 1 小时必为孤儿，删之不影响活跃发布。
        try {
          const st = await stat(file);
          if (st.isFile() && Date.now() - st.mtimeMs > 3600_000) {
            await unlink(file); tmpDeleted++;
          }
        } catch { /* 已被清理/竞态，跳过 */ }
        continue;
      }
      if (!name.endsWith('.claim') || deleted >= limit) continue;
      let first;
      try {
        const st = await stat(file);
        if (!st.isFile() || st.mtimeMs >= cutoff) continue;
        first = await readMeta(file);
      } catch { continue; }
      const m = first?.meta;
      if (!m || m.released !== true ||
          !Number.isFinite(m.releasedAt) || m.releasedAt >= cutoff)
        continue;
      try {
        const removed = await withMutex(file, async () => {
          const cur = (await readMeta(file))?.meta;
          if (!cur || cur.released !== true ||
              cur.token !== m.token || cur.gen !== m.gen ||
              cur.releasedAt !== m.releasedAt ||
              cur.releasedAt >= cutoff) return false;
          await unlink(file);
          return true;
        });
        if (removed) deleted++;
      } catch { /* 互斥超时/竞态跳过，下轮再回收 */ }
    }
    return { deleted, tmpDeleted };
  }

  return { claim, prune };
}
