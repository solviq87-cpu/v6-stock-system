import {payloadRejection} from './muse-wiring-state.mjs';

// 只检查响应头状态，正文由对应适配器解码后校验。
export function sourceResponseOk(response) {
  return response?.ok === true &&
    (response.status == null || (Number.isInteger(response.status) &&
      response.status >= 200 && response.status < 300)) &&
    !payloadRejection({ok:response.ok, httpStatus:response.status});
}

// 包住整个请求（含读 body）。不支持取消的注入器也必须在期限内让出调度权。
export async function withSourceDeadline(request, timeoutMs = 8000, parentSignal) {
  const ms = Number.isFinite(timeoutMs) && timeoutMs > 0
    ? Math.min(timeoutMs, 60000) : 8000;
  const ctl = new AbortController();
  let timer, cancel;
  try {
    const deadline = new Promise((_, reject) => {
      cancel = () => {
        reject(Object.assign(new Error('fetch-timeout'), {name: 'AbortError'}));
        ctl.abort();
      };
      timer = setTimeout(cancel, ms);
      parentSignal?.addEventListener('abort', cancel, {once: true});
    });
    if (parentSignal?.aborted) cancel();
    return await Promise.race([deadline, Promise.resolve().then(() => {
      if (!ctl.signal.aborted) return request(ctl.signal);
    })]);
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener('abort', cancel);
  }
}
