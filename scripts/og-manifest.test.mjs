// 実行中に読む OGP 画像の一覧（src/lib/ogManifest.ts）のテスト（#791）
import assert from 'node:assert/strict';
import test from 'node:test';
import { matchOgImage, runtimeOgImages } from '../src/lib/ogManifest.ts';

const images = { p1: { title: '題名', eyecatch: 'https://img/e.webp', url: 'https://img/og.jpg' } };

test('タイトルとアイキャッチが両方とも同じときだけ画像を返す', () => {
  assert.equal(matchOgImage(images, 'p1', '題名', 'https://img/e.webp'), 'https://img/og.jpg');
  assert.equal(matchOgImage(images, 'p1', '変えた題名', 'https://img/e.webp'), undefined);
  assert.equal(matchOgImage(images, 'p1', '題名', 'https://img/other.webp'), undefined);
  assert.equal(matchOgImage(images, 'p2', '題名', 'https://img/e.webp'), undefined);
});

test('一覧は5分だけ使い回し、読めないときは前の一覧を使う', async () => {
  let calls = 0;
  const ok = async () => (calls++, Response.json(images));
  const ng = async () => (calls++, Promise.reject(new Error('timeout')));
  assert.deepEqual(await runtimeOgImages(ng, 0), {});
  assert.deepEqual(await runtimeOgImages(ok, 6 * 60_000), images);
  await runtimeOgImages(ok, 10 * 60_000);
  assert.equal(calls, 2);
  assert.deepEqual(await runtimeOgImages(ng, 20 * 60_000), images);
  assert.equal(calls, 3);
});
