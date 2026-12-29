// worker/refresh.js のテスト（#777）
import assert from 'node:assert/strict';
import test from 'node:test';
import { editedPaths, pathsWithNewOgImage, purgePaths } from '../worker/refresh.js';

const now = Date.parse('2026-12-29T12:00:00Z');
const minutesAgo = (minutes) => new Date(now - minutes * 60_000).toISOString();
const page = (slug, minutes, id = '1234abcd-0000-0000-0000-000000000000') => ({
  id,
  last_edited_time: minutesAgo(minutes),
  properties: { Slug: { rich_text: slug ? [{ plain_text: slug }] : [] } },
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
const run = (fetchImpl) => editedPaths({ now, notionKey: 'k', databaseId: 'd', fetchImpl });

test('編集から16分たった記事だけを返す', async () => {
  const { bodies, fetchImpl } = notion([page('old', 40), page('settled', 16), page('just-edited', 5)]);
  assert.deepEqual(await run(fetchImpl), ['/blogs/old', '/blogs/settled']);
  assert.equal(bodies[0].filter.last_edited_time.on_or_after, minutesAgo(60));
});

test('Slug が空でも /blogs/ だけのパスにはしない', async () => {
  const { fetchImpl } = notion([page('', 20), page('  ', 20)]);
  const paths = await run(fetchImpl);
  assert.deepEqual(paths, [
    '/blogs/1234abcd-0000-0000-0000-000000000000',
    '/blogs/1234abcd000000000000000000000000',
  ]);
});

test('100件を超えたら続きも読む', async () => {
  const { bodies, fetchImpl } = notion([page('a', 20)], [page('b', 20)]);
  assert.deepEqual(await run(fetchImpl), ['/blogs/a', '/blogs/b']);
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
  assert.deepEqual(await pathsWithNewOgImage({ now, fetchImpl }), ['/blogs/new']);
});
