// Forge API with retries for rate limits. Under load, Jira and Confluence answer some
// requests with 429 (too many requests) or 503 (temporarily unavailable) and ask the
// caller to try again. Without a retry, a busy morning shows staff an error or drops a
// signal comment.
//   429: retried for any request (it was not processed, so a retry cannot duplicate).
//   503: retried only for reads, since a write may have gone through. Some reads are
//        POST requests (JQL search, bulk fetch); callers mark those with readOnly: true.
// Waits follow Retry-After (capped), else 0.5 s, 1 s, 2 s; at most 3 retries, so a
// call stays well inside Forge's time limit.
import { asApp as rawAsApp, asUser as rawAsUser, route } from '@forge/api';

export { route };

export const retryOptions = { retries: 3, baseMs: 500, maxWaitMs: 4000 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function waitFor(res, attempt) {
  const header = Number(res.headers?.get?.('Retry-After'));
  const ms = Number.isFinite(header) && header > 0 ? header * 1000 : retryOptions.baseMs * 2 ** attempt;
  return Math.min(ms, retryOptions.maxWaitMs);
}

/** Call fn() and retry it while the response says "try again later". */
export async function withRetry(fn, method = 'GET') {
  const isRead = String(method).toUpperCase() === 'GET';
  for (let attempt = 0; ; attempt++) {
    const res = await fn();
    const retryable = res.status === 429 || (res.status === 503 && isRead);
    if (!retryable || attempt >= retryOptions.retries) return res;
    await sleep(waitFor(res, attempt));
  }
}

const wrap = (product) => ({
  requestJira: (path, { readOnly = false, ...init } = {}) =>
    withRetry(() => product.requestJira(path, init), readOnly ? 'GET' : init.method),
  requestConfluence: (path, init = {}) => withRetry(() => product.requestConfluence(path, init), init.method),
});

export const asApp = () => wrap(rawAsApp());
export const asUser = () => wrap(rawAsUser());
