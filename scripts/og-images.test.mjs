// worker/ogImages.js のテスト（#791）
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EDIT_LOOKBACK_MS,
  makeOgImages,
  MAX_ATTEMPTS,
  MAX_MS_PER_MONTH,
  MAX_PER_DAY,
  MAX_PER_RUN,
  RESERVED_MS,
  USAGE_KEY,
} from '../worker/ogImages.js';
import { fakeBucket } from './fake-bucket.mjs';
import { MANIFEST_KEY, cardOf, imageEntry } from './og-image-card.mjs';

const now = Date.parse('2026-12-29T12:00:00Z');
const page = (slug, { minutes = 10, title = `${slug} の記事`, eyecatch = 'images/eyecatch/a.webp' } = {}) => ({
  id: `00000000-0000-0000-0000-${slug.padStart(12, '0')}`,
  last_edited_time: new Date(now - minutes * 60_000).toISOString(),
  properties: {
    Title: { title: [{ plain_text: title }] },
    Slug: { rich_text: [{ plain_text: slug }] },
    Eyecatch: { url: eyecatch && `https://img.kt-tech.blog/${eyecatch}` },
  },
});
const jpeg = () => {
  const bytes = new Uint8Array(50_000);
  bytes.set([0xff, 0xd8, 0xff]);
  return bytes;
};

/** `respond` は Browser Run の応答。`usage` は R2 に残っている記録 */
async function run(pages, { respond, usage, images = fakeBucket(), store = fakeBucket(), notionStatus = 200 } = {}) {
  const shots = [];
  const queries = [];
  if (usage) await store.put(USAGE_KEY, JSON.stringify(usage), {});
  const env = {
    NOTION_API_KEY: 'k',
    NOTION_DATABASE_ID: 'd',
    IMAGES: images,
    PAGES: store,
    BROWSER: {
      quickAction: async (action, options) => {
        shots.push({ action, ...options });
        return respond?.(shots.length) ?? new Response(jpeg(), { headers: { 'X-Browser-Ms-Used': '1200' } });
      },
    },
  };
  const fetchImpl = async (_url, init) => {
    queries.push(JSON.parse(init.body));
    return Response.json({ results: pages }, { status: notionStatus });
  };
  const logs = [];
  const { log } = console;
  console.log = (line) => logs.push(line);
  try {
    await makeOgImages({ scheduledTime: now }, env, fetchImpl);
  } finally {
    console.log = log;
  }
  const read = async (bucket, key) => {
    const object = await bucket.get(key);
    return object ? new Response(object.body).json() : undefined;
  };
  return {
    shots,
    queries,
    logs,
    images,
    store,
    manifest: await read(images, MANIFEST_KEY),
    usage: await read(store, USAGE_KEY),
  };
}

test('足りない画像を作って一覧に足し、使った時間を残す', async () => {
  const post = page('new');
  const { shots, queries, images, manifest, usage, logs } = await run([post]);
  const card = cardOf(post);
  assert.equal(shots.length, 1);
  assert.equal(shots[0].action, 'screenshot');
  assert.match(shots[0].html, /<div class="main">new の/);
  assert.match(shots[0].html, /https:\/\/kt-tech\.blog\/noto-sans-jp\.css/);
  assert.ok(images.keys().includes(card.key));
  assert.deepEqual(manifest[card.id], { ...imageEntry(card), slug: 'new', createdAt: '2026-12-29T12:00:05.000Z' });
  assert.equal(usage.ms, 1200);
  assert.equal(usage.count, 1);
  assert.match(logs[0], /作った new（49KB、ブラウザ 1200ms）/);
  const [status, edited] = queries[0].filter.and;
  assert.equal(status.select.equals, 'Published');
  assert.equal(edited.last_edited_time.on_or_after, new Date(now - EDIT_LOOKBACK_MS).toISOString());
});

test('画像が変わらない回は、ブラウザを起動しない', async () => {
  const { images } = await run([page('new')]);
  const again = await run([page('new')], { images });
  assert.equal(again.shots.length, 0);
  assert.deepEqual(again.logs, ['[og] 作る画像なし']);
  assert.equal(again.usage, undefined);
  assert.equal((await run([])).shots.length, 0);
});

test('タイトルを変えた記事は作り直し、ほかの記事の一覧は残す', async () => {
  const { images } = await run([page('a'), page('b')]);
  const { shots, manifest } = await run([page('a', { title: '新しい題' })], { images });
  assert.equal(shots.length, 1);
  assert.equal(manifest[page('a').id].title, '新しい題');
  assert.equal(manifest[page('b').id].title, 'b の記事');
});

test('編集したばかりの記事と、アイキャッチの無い記事は作らない', async () => {
  const { shots } = await run([page('typing', { minutes: 2 }), page('plain', { eyecatch: '' })]);
  assert.equal(shots.length, 0);
});

test('一覧から消えただけの画像は、描かずに一覧へ戻す', async () => {
  const { images } = await run([page('new')]);
  await images.put(MANIFEST_KEY, '{}', {});
  const { shots, manifest } = await run([page('new')], { images });
  assert.equal(shots.length, 0);
  assert.equal(manifest[page('new').id].slug, 'new');
});

test('1回に作る枚数に上限がある', async () => {
  const { shots, logs } = await run(Array.from({ length: MAX_PER_RUN + 2 }, (_, i) => page(`p${i}`)));
  assert.equal(shots.length, MAX_PER_RUN);
  assert.match(logs[0], /作らない（1回の上限） p5/);
});

test('1日と1か月の上限に達したら作らず、日と月が変わったら数え直す', async () => {
  const base = { month: '2026-12', day: '2026-12-29', ms: 0, count: 0, attempts: {} };
  const shotsWith = async (usage) => (await run([page('new')], { usage: { ...base, ...usage } })).shots.length;
  assert.equal(await shotsWith({ count: MAX_PER_DAY - 1 }), 1);
  assert.equal(await shotsWith({ count: MAX_PER_DAY }), 0);
  assert.equal(await shotsWith({ count: MAX_PER_DAY, day: '2026-12-28' }), 1);
  assert.equal(await shotsWith({ ms: MAX_MS_PER_MONTH - RESERVED_MS }), 1);
  assert.equal(await shotsWith({ ms: MAX_MS_PER_MONTH - RESERVED_MS + 1 }), 0);
  assert.equal(await shotsWith({ ms: MAX_MS_PER_MONTH, month: '2026-11', day: '2026-11-30' }), 1);
});

test('使った時間が分からないときは、最大の時間を使ったことにする', async () => {
  const { usage } = await run([page('new')], { respond: () => new Response(jpeg()) });
  assert.equal(usage.ms, RESERVED_MS);
});

test('使った時間の記録を読めない、書けないときは作らない', async () => {
  const unreadable = fakeBucket();
  unreadable.get = async () => {
    throw new Error('R2 が落ちている');
  };
  let shots = 0;
  const respond = () => void shots++;
  await assert.rejects(run([page('new')], { store: unreadable, respond }));
  const readOnly = fakeBucket();
  readOnly.put = async () => {
    throw new Error('R2 に書けない');
  };
  await assert.rejects(run([page('new')], { store: readOnly, respond }));
  assert.equal(shots, 0);
});

test('1枚の失敗で止めず、同じ画像は決まった回数でやめる', async () => {
  const images = fakeBucket();
  const store = fakeBucket();
  const respond = (n) => (n === 1 ? new Response('timeout', { status: 422 }) : undefined);
  const first = await run([page('bad'), page('good')], { images, store, respond });
  assert.match(first.logs[0], /失敗 bad（Browser Run 422 timeout） \/ 作った good/);
  assert.deepEqual(Object.keys(first.manifest), [page('good').id]);
  for (let i = 1; i < MAX_ATTEMPTS; i++) await run([page('bad')], { images, store, respond });
  const last = await run([page('bad')], { images, store, respond });
  assert.equal(last.shots.length, 0);
  assert.match(last.logs[0], /今日はもう3回試した/);
});

test('画像ではない応答は置かない', async () => {
  const { images, manifest } = await run([page('new')], { respond: () => new Response('<html>') });
  assert.deepEqual(images.keys(), []);
  assert.equal(manifest, undefined);
});

test('読んだあとに書き換わった一覧は上書きしない', async () => {
  const images = fakeBucket();
  await images.put(MANIFEST_KEY, '{}', {});
  const { logs, manifest } = await run([page('new')], {
    images,
    respond: () => void images.put(MANIFEST_KEY, '{"other":{}}', {}),
  });
  assert.deepEqual(manifest, { other: {} });
  assert.match(logs[0], /次の回で足す/);
});

test('ブラウザのバインディングが無い環境では何もしない', async () => {
  await makeOgImages({ scheduledTime: now }, { PAGES: fakeBucket() }, () => assert.fail('Notion を読んだ'));
});
