// worker/refresh.js のテスト（#777、#787）
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  articlesWithNewOgImage,
  editedArticles,
  MAX_REBUILDS,
  purgePaths,
  refreshEditedArticles,
  syncStoredPages,
} from '../worker/refresh.js';
import { fakeBucket, storedPage } from './fake-bucket.mjs';

const now = Date.parse('2026-12-29T12:00:00Z');
const minutesAgo = (minutes) => new Date(now - minutes * 60_000).toISOString();
const page = (slug, minutes, id = '1234abcd-0000-0000-0000-000000000000') => ({
  id,
  last_edited_time: minutesAgo(minutes),
  properties: { Status: { select: { name: 'Published' } }, Slug: { rich_text: slug ? [{ plain_text: slug }] : [] } },
});
const notion = (...pages) => {
  const bodies = [];
  const fetchImpl = async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    const index = bodies.length - 1;
    return Response.json({ results: pages[index], has_more: index < pages.length - 1, next_cursor: `c${index}` });
  };
  return { bodies, fetchImpl };
};
const run = async (fetchImpl) =>
  (await editedArticles({ now, notionKey: 'k', databaseId: 'd', fetchImpl })).flatMap(({ slugs }) => slugs);

test('編集から17分たった記事だけを返す', async () => {
  const { bodies, fetchImpl } = notion([page('old', 40), page('settled', 17), page('just-edited', 16)]);
  assert.deepEqual(await run(fetchImpl), ['old', 'settled']);
  assert.equal(bodies[0].filter.last_edited_time.on_or_after, minutesAgo(60));
});

test('Slug が空の記事はページ ID を使う（/blogs/ だけのパスにはしない）', async () => {
  const { fetchImpl } = notion([page('  ', 20)]);
  const slugs = await run(fetchImpl);
  assert.deepEqual(slugs, [
    '1234abcd-0000-0000-0000-000000000000',
    '1234abcd000000000000000000000000',
  ]);
});

test('100件を超えたら続きも読む', async () => {
  const { bodies, fetchImpl } = notion([page('a', 20)], [page('b', 20)]);
  assert.deepEqual(await run(fetchImpl), ['a', 'b']);
  assert.equal(bodies[1].start_cursor, 'c0');
});

test('Notion が失敗したら何も消さずに終わる', async () => {
  await assert.rejects(run(async () => new Response('', { status: 429 })), /429/);
});

test('100件ずつ消し、失敗したらエラーにする', async () => {
  const calls = [];
  const ok = { purge: async ({ pathPrefixes }) => (calls.push(pathPrefixes.length), { success: true }) };
  await purgePaths(ok, Array.from({ length: 150 }, (_, i) => `/blogs/${i}`));
  assert.deepEqual(calls, [100, 50]);
  const ng = { purge: async () => ({ success: false, errors: [{ code: 1, message: 'rate' }] }) };
  await assert.rejects(purgePaths(ng, ['/blogs/a']), /rate/);
});

test('6分から60分前にできた OGP 画像の記事だけを返す（#791）', async () => {
  const entry = (slug, minutes) => ({ slug, createdAt: minutesAgo(minutes) });
  const fetchImpl = async () =>
    Response.json({ a: entry('new', 10), b: entry('too-new', 3), c: entry('old', 90), d: entry('', 10), e: { slug: 'x' } });
  assert.deepEqual((await articlesWithNewOgImage({ now, fetchImpl })).map(({ slugs }) => slugs), [['new']]);
});

// ------------------------------------------------ R2 のページの入れ替え（#787）

const article = (slug, minutes, published = true) => ({
  slugs: [slug],
  published,
  edited: minutesAgo(minutes),
  notBefore: now - (minutes - 17) * 60_000,
});
/** いつも `edited` の時点の記事を描く */
const renderer = (edited, status = 200) => {
  const urls = [];
  const render = async (request) => {
    urls.push(new URL(request.url).pathname);
    return storedPage(edited, status);
  };
  return { urls, render };
};

test('直す前のページが R2 にあれば描き直し、直したあとのページなら何もしない', async () => {
  const env = {
    PAGES: fakeBucket({
      'blogs/old': { edited: minutesAgo(500), renderedAt: now - 60 * 60_000 },
      'blogs/fresh': { edited: minutesAgo(30), renderedAt: now - 5 * 60_000 },
      // 編集のすぐあとに描いたページは、古い本文が混ざっているかもしれない
      'blogs/early': { edited: minutesAgo(30), renderedAt: now - 25 * 60_000 },
    }),
  };
  const { urls, render } = renderer(minutesAgo(30));
  const result = await syncStoredPages(env, [article('old', 30), article('fresh', 30), article('early', 30)], render);
  assert.deepEqual(urls, ['/blogs/old', '/blogs/early']);
  assert.deepEqual(result, { rebuilt: ['old', 'early'], removed: [], failed: [] });
  assert.equal(env.PAGES.meta('blogs/old').edited, minutesAgo(30));
});

test('公開をやめた記事は描かずに R2 から消す。描いたら 404 だった記事も消す', async () => {
  const old = { edited: minutesAgo(500), renderedAt: now - 60 * 60_000 };
  const env = { PAGES: fakeBucket({ 'blogs/draft': old, 'blogs/gone': old }) };
  const { urls, render } = renderer('', 404);
  const result = await syncStoredPages(
    env, [article('draft', 30, false), article('never-stored', 30, false), article('gone', 30)], render);
  assert.deepEqual(urls, ['/blogs/gone']);
  assert.deepEqual(result.removed, ['draft']);
  assert.deepEqual(env.PAGES.keys(), []);
});

test('古い本文で描いたページでは入れ替えず、失敗として次の実行に回す', async () => {
  const env = { PAGES: fakeBucket({ 'blogs/a': { edited: minutesAgo(500), renderedAt: now - 60 * 60_000 } }) };
  const stale = await syncStoredPages(env, [article('a', 30)], renderer(minutesAgo(500)).render);
  assert.deepEqual(stale.failed, ['a(200)']);
  const down = await syncStoredPages(env, [article('a', 30)], renderer('', 503).render);
  assert.deepEqual(down.failed, ['a(503)']);
  assert.deepEqual(env.PAGES.keys(), ['blogs/a']);
});

test('一度に描き直す数を超えた分は、R2 から消しておく', async () => {
  const slugs = Array.from({ length: MAX_REBUILDS + 2 }, (_, i) => `p${i}`);
  const old = { edited: minutesAgo(500), renderedAt: now - 60 * 60_000 };
  const env = { PAGES: fakeBucket(Object.fromEntries(slugs.map((slug) => [`blogs/${slug}`, old]))) };
  const { urls, render } = renderer(minutesAgo(30));
  const result = await syncStoredPages(env, slugs.map((slug) => article(slug, 30)), render);
  assert.equal(urls.length, MAX_REBUILDS);
  assert.deepEqual(result.removed, slugs.slice(MAX_REBUILDS));
});

test('R2 を入れ替えてから、キャッシュを消す', async (t) => {
  const env = {
    NOTION_API_KEY: 'k',
    NOTION_DATABASE_ID: 'd',
    PAGES: fakeBucket({ 'blogs/a': { edited: minutesAgo(500), renderedAt: now - 60 * 60_000 } }),
  };
  t.mock.method(globalThis, 'fetch', async (url) =>
    Response.json(String(url).includes('notion') ? { results: [page('a', 30)], has_more: false } : {}));
  t.mock.method(console, 'log', () => {});
  const order = [];
  const { render } = renderer(minutesAgo(30));
  const cache = {
    purge: async ({ pathPrefixes }) => {
      order.push(env.PAGES.meta('blogs/a').edited, ...pathPrefixes);
      return { success: true };
    },
  };
  await refreshEditedArticles({ scheduledTime: now }, env, cache, render);
  assert.deepEqual(order, [minutesAgo(30), '/blogs/a']);
});
