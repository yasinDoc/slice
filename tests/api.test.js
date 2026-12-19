// Retry rules for rate-limited Atlassian calls (src/api.js).
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const product = { requestJira: null };
mock.module('@forge/api', { namedExports: { asApp: () => product, asUser: () => ({}), route: String.raw } });
const { withRetry, retryOptions, asApp } = await import('../src/api.js');
retryOptions.baseMs = 1;
retryOptions.maxWaitMs = 5;

const res = (status, retryAfter) => ({ status, ok: status < 300, headers: { get: (h) => (h === 'Retry-After' ? retryAfter : null) } });
const replies = (...statuses) => {
  const calls = [];
  return { calls, fn: async () => (calls.push(1), res(statuses[Math.min(calls.length - 1, statuses.length - 1)], '0.001')) };
};

test('429 is retried, for reads and writes, until it succeeds', async () => {
  const get = replies(429, 429, 200);
  assert.equal((await withRetry(get.fn, 'GET')).status, 200);
  assert.equal(get.calls.length, 3);
  const post = replies(429, 201);
  assert.equal((await withRetry(post.fn, 'POST')).status, 201);
  assert.equal(post.calls.length, 2);
});

test('503 is retried for reads only, so a write is never sent twice', async () => {
  const get = replies(503, 200);
  assert.equal((await withRetry(get.fn)).status, 200);
  const post = replies(503, 201);
  assert.equal((await withRetry(post.fn, 'POST')).status, 503);
  assert.equal(post.calls.length, 1);
});

test('gives up after 3 retries, and never retries other errors', async () => {
  const busy = replies(429);
  assert.equal((await withRetry(busy.fn)).status, 429);
  assert.equal(busy.calls.length, 4);
  for (const status of [400, 403, 404, 500]) {
    const r = replies(status);
    assert.equal((await withRetry(r.fn)).status, status);
    assert.equal(r.calls.length, 1, `${status} is not retried`);
  }
});

test('a search sent as POST is a read: retried on 503, and the marker is not sent to Jira', async () => {
  const search = replies(503, 200);
  const sent = [];
  product.requestJira = (path, init) => (sent.push(init), search.fn());
  assert.equal((await asApp().requestJira('/search', { method: 'POST', readOnly: true })).status, 200);
  assert.deepEqual(sent, [{ method: 'POST' }, { method: 'POST' }]);
});
