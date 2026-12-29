// worker/pageStore.js のテスト（#787）
import assert from 'node:assert/strict';
import test from 'node:test';
import { articleSlug, MAX_AGE_MS, readPage, REBUILD_AFTER_MS, savePage } from '../worker/pageStore.js';
import { fakeBucket, storedPage } from './fake-bucket.mjs';

const now = Date.parse('2026-12-29T12:00:00Z');
const slugOf = (path, init) => articleSlug(new Request(`https://kt-tech.blog${path}`, init));

test('記事の URL だけを対象にする', () => {
  assert.equal(slugOf('/blogs/herdr'), 'herdr');
  assert.equal(slugOf('/blogs/herdr?utm_source=x&fbclid=1'), 'herdr');
  for (const path of ['/', '/blogs', '/blogs/', '/blogs/page/2', '/blogs/herdr/md', '/blogs/herdr?check=1',
    '/blogs/329a0ffb73d181ecb4afd07822605670', '/blogs/329a0ffb-73d1-81ec-b4af-d07822605670']) {
    assert.equal(slugOf(path), undefined, path);
  }
  assert.equal(slugOf('/blogs/herdr', { headers: { RSC: '1' } }), undefined);
  assert.equal(slugOf('/blogs/herdr', { method: 'HEAD' }), undefined);
});

test('置いたページを、同じ中身とヘッダーで返す', async () => {
  const env = { PAGES: fakeBucket() };
  assert.equal(await readPage(env, 'a', now), undefined);
  assert.equal(await savePage(env, 'a', storedPage('2026-12-01'), now), '2026-12-01');
  const { response, outdated } = await readPage(env, 'a', now + 1000);
  assert.equal(outdated, false);
  assert.equal(response.headers.get('X-Page-Store'), 'hit');
  assert.equal(response.headers.get('Cache-Control'), 's-maxage=300');
  assert.equal(await response.text(), await storedPage('2026-12-01').text());
});

test('1時間たつか、デプロイで変わったら描き直しの対象にし、28日たったら返さない', async () => {
  const env = { PAGES: fakeBucket() };
  await savePage(env, 'a', storedPage('2026-12-01'), now);
  assert.equal((await readPage(env, 'a', now + REBUILD_AFTER_MS + 1)).outdated, true);
  assert.equal((await readPage({ ...env, CF_VERSION_METADATA: { id: 'next' } }, 'a', now)).outdated, true);
  assert.equal(await readPage(env, 'a', now + MAX_AGE_MS), undefined);
});

test('R2 が失敗したら、今までどおり描く', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const PAGES = { get: async () => { throw new Error('R2 down'); } };
  assert.equal(await readPage({ PAGES }, 'a', now), undefined);
});

test('新しい記事のページを、古い記事から描いたページで上書きしない', async () => {
  const env = { PAGES: fakeBucket() };
  await savePage(env, 'a', storedPage('2026-12-29'), now);
  assert.equal(await savePage(env, 'a', storedPage('2026-12-01'), now), undefined);
  assert.equal(env.PAGES.meta('blogs/a').edited, '2026-12-29');
  assert.equal(await savePage(env, 'a', storedPage('2026-12-29'), now + 1), '2026-12-29');
});

test('途中で切れたページ、エラー、Cookie の付いた応答は置かない', async () => {
  const env = { PAGES: fakeBucket() };
  const html = { headers: { 'Content-Type': 'text/html' } };
  const cookie = storedPage('2026-12-01');
  cookie.headers.set('Set-Cookie', 'a=1');
  for (const response of [
    storedPage('2026-12-01', 503),
    new Response('<meta name="kt:edited" content="2026-12-01"/><body>', html),
    new Response('<html></html>', html),
    new Response('{}', { headers: { 'Content-Type': 'application/json' } }),
    cookie,
  ]) {
    assert.equal(await savePage(env, 'a', response, now), undefined);
  }
  assert.deepEqual(env.PAGES.keys(), []);
});
