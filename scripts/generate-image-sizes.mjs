#!/usr/bin/env node
/**
 * 記事本文の画像の大きさを測り、src/generated/image-sizes.json に書く（#450）。
 * src/lib/imageSize.ts がこれを読み、<img> に width と height を付ける。
 *
 * deploy.yml と pr-check.yml が、ビルドの前に実行する。
 *
 * 全記事の本文を毎回読むと2分ほどかかり、Notion の回数制限（平均3回/秒）も使う。
 * そこで、測った結果を本番の /image-sizes.json として一緒に上げておき、次のデプロイで読む
 * （scripts/retain-static-assets.mjs と同じやり方）。読み直すのは、前回のあとに編集された記事だけ。
 *
 * 測れない画像があっても止めない。その画像には width と height が付かないだけで、表示は変わらない。
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { externalImageKey, notionImageKey } from '../src/lib/imageSize.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const GENERATED = path.join(ROOT, 'src/generated/image-sizes.json');
const PUBLIC_STATE = path.join(ROOT, 'public/image-sizes.json');
const STATE_URL = 'https://kt-tech.blog/image-sizes.json';
/** 測り方を変えたら上げる。全部測り直す */
const STATE_VERSION = 1;
const MAX_BYTES = 30 * 1024 * 1024;

const { NOTION_API_KEY, NOTION_DATABASE_ID } = process.env;
if (!NOTION_API_KEY || !NOTION_DATABASE_ID) throw new Error('NOTION_API_KEY と NOTION_DATABASE_ID が必要です');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ------------------------------------------------ Notion（直列で 350ms 空ければ、平均3回/秒を超えない）

let lastCall = 0;
async function notion(apiPath, body) {
  for (let attempt = 0; ; attempt++) {
    const wait = lastCall + 350 - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const res = await fetch(`https://api.notion.com/v1${apiPath}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${NOTION_API_KEY}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      await sleep((Number(res.headers.get('Retry-After')) || 2 ** attempt) * 1000);
      continue;
    }
    throw new Error(`Notion API ${apiPath.split('?')[0]}: ${res.status}`);
  }
}

async function publishedPages() {
  const pages = [];
  let cursor;
  do {
    const data = await notion(`/databases/${NOTION_DATABASE_ID}/query`, {
      page_size: 100,
      filter: { property: 'Status', select: { equals: 'Published' } },
      ...(cursor ? { start_cursor: cursor } : {}),
    });
    pages.push(...data.results.map(({ id, last_edited_time }) => ({ id, editedAt: last_edited_time })));
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);
  return pages;
}

/** 折りたたみや補足の中の画像も拾う */
async function imagesIn(blockId, out = []) {
  let cursor;
  do {
    const query = new URLSearchParams({ page_size: '100', ...(cursor ? { start_cursor: cursor } : {}) });
    const data = await notion(`/blocks/${blockId}/children?${query}`);
    for (const block of data.results) {
      if (block.type === 'image') {
        const url = block.image[block.image.type]?.url;
        const key = block.image.type === 'external' ? externalImageKey(url) : notionImageKey(block.id);
        if (url) out.push({ key, url });
      }
      if (block.has_children && block.type !== 'child_page' && block.type !== 'child_database') {
        await imagesIn(block.id, out);
      }
    }
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);
  return out;
}

// ------------------------------------------------ 画像の大きさ

async function measure(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${res.status}`);
  if (Number(res.headers.get('Content-Length')) > MAX_BYTES) throw new Error('大きすぎる');
  const buffer = Buffer.from(await res.arrayBuffer());
  const { format, width, height, orientation } = await sharp(buffer).metadata();
  if (format === 'svg') {
    // width と height を持たない SVG は、ブラウザが画面の幅に合わせる。大きさを付けると表示が変わる
    const root = buffer.toString('utf8').match(/<svg\b[^>]*>/)?.[0] ?? '';
    if (!/\swidth="[\d.]+(?:px)?"/.test(root) || !/\sheight="[\d.]+(?:px)?"/.test(root)) return null;
  }
  if (!width || !height) throw new Error('大きさを読めない');
  // スマホの写真は、横倒しのまま保存して向きを別に書いてあることがある。ブラウザは向きを直して表示する
  return orientation >= 5 ? [height, width] : [width, height];
}

// ------------------------------------------------ 本体

async function previousState() {
  try {
    const res = await fetch(STATE_URL, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return {};
    const state = await res.json();
    return state.version === STATE_VERSION ? (state.pages ?? {}) : {};
  } catch {
    return {};
  }
}

/**
 * 前回の結果をそのまま使ってよいか。
 * Notion の編集日時は分単位なので、読んだのと同じ分に編集されたものは読み直す
 */
const isCurrent = (previous, page) =>
  previous?.complete && Date.parse(page.editedAt) + 60_000 <= Date.parse(previous.scannedAt);

async function scan(page) {
  const scannedAt = new Date().toISOString();
  const images = {};
  let complete = true;
  for (const { key, url } of await imagesIn(page.id)) {
    try {
      images[key] = await measure(url);
    } catch (error) {
      complete = false;
      console.log(`::warning::画像の大きさを測れませんでした: 記事 ${page.id} ${key.slice(0, 120)} (${error.message})`);
    }
  }
  return { scannedAt, complete, images };
}

async function main() {
  const previous = await previousState();
  let pages = previous;
  let scanned = 0;
  let failed = 0;
  try {
    const published = await publishedPages();
    pages = {};
    for (const page of published) {
      if (isCurrent(previous[page.id], page)) {
        pages[page.id] = previous[page.id];
        continue;
      }
      try {
        pages[page.id] = await scan(page);
        scanned++;
      } catch (error) {
        failed++;
        if (previous[page.id]) pages[page.id] = previous[page.id];
        console.log(`::warning::記事の画像を調べられませんでした: ${page.id} (${error.message})`);
      }
    }
  } catch (error) {
    // 記事の一覧が取れないときは、前回の結果をそのまま引き継ぐ
    console.log(`::warning::画像の大きさを調べられなかったので、前回の結果を使います: ${error.message}`);
  }

  const found = Object.values(pages).flatMap(({ images }) => Object.entries(images));
  const sizes = Object.fromEntries(found.filter(([, size]) => size).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(GENERATED, `${JSON.stringify(sizes)}\n`);
  await writeFile(PUBLIC_STATE, `${JSON.stringify({ version: STATE_VERSION, pages })}\n`);
  console.log(
    `::notice::本文の画像の大きさ: 記事 ${Object.keys(pages).length}本（読み直し ${scanned}本、失敗 ${failed}本）、画像 ${Object.keys(sizes).length}枚（Notion ${Object.keys(sizes).filter((k) => k.startsWith('notion:')).length}枚）`
  );
}

await main();
