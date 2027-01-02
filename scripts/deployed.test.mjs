// worker/deployed.js のテスト（#818）
import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_REBUILDS, purgeOldBuild, STATE_KEY } from '../worker/deployed.js';
import { PAGE_TAG } from '../worker/pageStore.js';
import { PAGE_REVISION } from '../worker/revision.js';
import { fakeBucket, storedPage } from './fake-bucket.mjs';

// fakeBucket のページは 2026-12-29T12:00:05Z に置いたことになっている
const uploaded = Date.parse('2026-12-29T12:00:05Z');
const now = uploaded + 10 * 60_000;
const page = (revision) => ({ edited: '2026-12-01', renderedAt: uploaded, revision });
const NEW = PAGE_REVISION;

async function setup(pages, { purged = 'before', status = 200, purge = { success: true } } = {}) {
  const env = { PAGES: fakeBucket(pages) };
  if (purged) await env.PAGES.put(STATE_KEY, purged);
  const drawn = [];
  const calls = [];
  const render = async (request) => {
    drawn.push(new URL(request.url).pathname);
    return storedPage('2026-12-01', status);
  };
  const cache = { purge: async (options) => (calls.push(options), purge) };
  const state = async () => (await env.PAGES.get(STATE_KEY))?.text();
  return { env, drawn, calls, state, run: (at = now) => purgeOldBuild(env, cache, render, { now: at }) };
}
test.beforeEach((t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
});

test('前回消したときと番号が同じなら、何もしない', async () => {
  const { calls, drawn, run } = await setup({ 'blogs/a': page('before') }, { purged: NEW });
  await run();
  assert.deepEqual([calls, drawn], [[], []]);
});

test('R2 のページが全部新しければ、ページのタグだけを消して番号を残す。2回目は消さない', async () => {
  const { calls, drawn, state, run } = await setup({ 'blogs/a': page(NEW), 'blogs/b': page(NEW), 'blogs/c': page(NEW) });
  await run();
  await run();
  assert.deepEqual(calls, [{ tags: [PAGE_TAG] }]);
  assert.deepEqual(drawn, []);
  assert.equal(await state(), NEW);
});

test('番号の記録が無いときは、タグの無いページも残らないよう全部消す', async () => {
  const { calls, run } = await setup({ 'blogs/a': page(NEW) }, { purged: '' });
  await run();
  assert.deepEqual(calls, [{ purgeEverything: true }]);
});

test('少しだけ残った前のビルドのページは、描き直してから消す', async () => {
  const { env, calls, drawn, run } = await setup({ 'blogs/a': page(NEW), 'blogs/b': page(NEW), 'blogs/c': page(undefined) });
  await run();
  assert.deepEqual(drawn, ['/blogs/c']);
  assert.equal(env.PAGES.meta('blogs/c').revision, NEW);
  assert.equal(calls.length, 1);
});

const many = () => Object.fromEntries(Array.from({ length: MAX_REBUILDS + 2 }, (_, i) => [`blogs/p${i}`, page('before')]));

test('全記事を開く処理の途中なら、描かずに次の実行を待つ', async () => {
  const { calls, drawn, state, run } = await setup(many());
  await run(uploaded + 60_000);
  assert.deepEqual([calls, drawn], [[], []]);
  assert.equal(await state(), 'before');
});

test('全記事を開く処理が終わっているのに残っていたら、数回に分けて描き直し、そろってから消す', async () => {
  const { calls, drawn, run } = await setup(many());
  await run();
  assert.equal(drawn.length, MAX_REBUILDS);
  assert.deepEqual(calls, []);
  await run();
  assert.equal(drawn.length, MAX_REBUILDS + 2);
  assert.equal(calls.length, 1);
});

test('Notion から取れなかったら消さない。記事が無くなっていたら R2 から外して消す', async () => {
  const down = await setup({ 'blogs/a': page('before') }, { status: 503 });
  await down.run();
  assert.deepEqual(down.calls, []);
  const gone = await setup({ 'blogs/a': page('before') }, { status: 404 });
  await gone.run();
  assert.equal(gone.calls.length, 1);
  assert.deepEqual(gone.env.PAGES.keys(), [STATE_KEY]);
});

test('消すのに失敗したら番号を残さず、次の実行でやり直す', async () => {
  const { state, run } = await setup({ 'blogs/a': page(NEW) }, { purge: { success: false, errors: [{ message: 'rate' }] } });
  await assert.rejects(run(), /rate/);
  assert.equal(await state(), 'before');
});
