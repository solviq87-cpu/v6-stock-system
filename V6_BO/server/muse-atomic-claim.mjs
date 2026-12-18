// 跨进程原子占键（架构收敛第二轮，红方 F2 整改）：
// 发布走「写完整临时文件 → link() 原子占位」，不存在空文件窗口；
// 损坏/空占位按 mtime 宽限期回收（不立即偷），过期占位 rename 抢回收权；
// 占位文件 0600、元数据大小上限、expiresAt 远期伪造按损坏处理（宽限后回收）。
import { open, readFile, rename, unlink, mkdir, link, stat } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { join } from 'node:path';

const fileFor = (dir, key) =>
  join(dir, createHash('sha256').update(String(key).normalize('NFC')).digest('hex') + '.claim');
const MAX_META_BYTES = 4096;

export function createAtomicClaimStore({ dir, ttlMs = 30_000, graceMs = 5_000, now = () => Date.now() } = {}) {
  if (!dir || typeof dir !== 'string') throw new Error('atomic-claim: dir 必填');
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new Error('atomic-claim: ttlMs 必须为正数');
  if (!Number.isFinite(graceMs) || graceMs < 0) throw new Error('atomic-claim: graceMs 必须为非负数');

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
      if (st.size > MAX_META_BYTES) return { corrupt: true, mtimeMs: st.mtimeMs };
      const meta = JSON.parse(await readFile(file, 'utf8'));
      return { meta, mtimeMs: st.mtimeMs };
    } catch (e) {
      if (e?.code === 'ENOENT') return null;
      try { const st = await stat(file); return { corrupt: true, mtimeMs: st.mtimeMs }; }
      catch { return null; }
    }
  }

  async function claim(key) {
    await mkdir(dir, { recursive: true });
    const file = fileFor(dir, key);
    const token = randomBytes(16).toString('hex');
    const meta = { token, pid: process.pid, at: now(), expiresAt: now() + ttlMs };
    if (await publish(file, meta)) return held(file, token);
    const existing = await readMeta(file);
    if (!existing) { // 刚被释放，重试一次发布
      if (await publish(file, meta)) return held(file, token);
      return { ok: false, reason: 'held-unknown' };
    }
    const m = existing.meta;
    const saneExpiry = m && Number.isFinite(m.expiresAt) &&
      m.expiresAt <= now() + Math.max(ttlMs * 10, 60_000);
    if (saneExpiry && m.expiresAt > now())
      return { ok: false, reason: 'held' };
    if (!saneExpiry && now() - existing.mtimeMs < graceMs)
      return { ok: false, reason: 'held-unknown' }; // 损坏/伪造占位宽限期内不偷
    const grave = `${file}.reclaim-${token}`;
    try { await rename(file, grave); }
    catch { return { ok: false, reason: 'held-unknown' }; }
    await unlink(grave).catch(() => {});
    if (await publish(file, meta)) return held(file, token);
    return { ok: false, reason: 'held-unknown' };
  }

  function held(file, token) {
    return {
      ok: true, token,
      async release() {
        const cur = await readMeta(file);
        if (cur?.meta?.token !== token) return false;
        await unlink(file).catch(() => {});
        return true;
      },
    };
  }

  return { claim };
}
