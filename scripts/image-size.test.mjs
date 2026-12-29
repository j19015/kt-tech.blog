/**
 * 本文の画像に width と height を付ける処理（src/lib/imageSize.ts）のテスト。
 * PR Check が実行する。手元では `node --test scripts/image-size.test.mjs`（Node 22.18 以上）
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addImageSizes, externalImageKey, notionImageKey } from '../src/lib/imageSize.ts';

const BLOCK = '437a0ffb-73d1-817d-a305-cc231b6fd2e1';
const sizes = {
  [notionImageKey(BLOCK)]: [1600, 900],
  [externalImageKey('https://img.kt-tech.blog/images/posts/図 1.webp')]: [800, 1200],
  [externalImageKey('https://example.com/a.png?w=1&h=2')]: [10, 20],
};

test('Notion の画像は署名が変わってもブロックの ID で見つかる', () => {
  assert.equal(
    addImageSizes(`<p><img src="/api/notion-image/${BLOCK}?s=abc" alt="図"></p>`, sizes),
    `<p><img width="1600" height="900" src="/api/notion-image/${BLOCK}?s=abc" alt="図"></p>`
  );
});

test('外部の画像は URL の書き方が違っても見つかる', () => {
  const encoded = '<img src="https://img.kt-tech.blog/images/posts/%E5%9B%B3%201.webp" alt="">';
  assert.match(addImageSizes(encoded, sizes), /width="800" height="1200"/);
  assert.match(addImageSizes('<img src="https://example.com/a.png?w=1&amp;h=2" alt="">', sizes), /width="10" height="20"/);
});

test('大きさの分からない画像と、すでに大きさのある画像は変えない', () => {
  for (const html of [
    '<img src="https://example.com/unknown.png" alt="">',
    `<img src="/api/notion-image/${BLOCK}?s=abc" width="14" height="14" alt="">`,
    '<img alt="src が無い">',
  ]) {
    assert.equal(addImageSizes(html, sizes), html);
  }
});
