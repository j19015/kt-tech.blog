#!/usr/bin/env node
/**
 * 記事の OGP 画像（アイキャッチ + 記事タイトル）を作り、R2 に置く（#778）。
 *
 *   1. Notion から公開記事のタイトルとアイキャッチを読む
 *   2. まだ R2 に無い画像だけを、Chrome で描いて images/og/<ページID>-<ハッシュ>.jpg に置く
 *   3. 使える画像の一覧を src/generated/og-images.json に書く。src/lib/ogImage.ts がこれを読む
 *   4. 同じ一覧を R2 の images/og/manifest.json にも置く（#791）。デプロイのあとに公開した記事は、
 *      ビルドに入った一覧に載っていないので、Worker がこちらを読む（src/lib/ogManifest.ts）
 *
 * ハッシュはタイトル・アイキャッチ・見た目の版から作る。どれかが変わるとファイル名も変わるので、
 * 記事のタイトルを変えたときに、SNS や CDN に残った古い画像を消して回らずに済む。
 * 前の画像は、すでに共有された投稿から読まれるので消さない（1枚およそ100KB）。
 *
 * なぜ Worker の中で描かないのか: next/og は WebP のアイキャッチを読めない。Worker の CPU 時間も、
 * 有料プランに含まれる月3,000万ミリ秒の近くまで使っている（2026-12 に計測）。
 * GitHub Actions の Chrome なら、サイトと同じフォントで描けて、配信のときは R2 の画像を返すだけで済む。
 *
 * 1枚ごとの失敗では止めない。作れなかった記事は一覧に載らず、今までどおりアイキャッチが使われる。
 *
 * 使い方:
 *   deploy.yml がビルドの前に実行する。og-images.yml が1時間ごとに実行し、新しい記事の分を作る
 *   node scripts/generate-og-images.mjs --sample 出力先 [slug ...]
 *     R2 には置かず、指定した記事の画像を手元に書き出す（PR Check が使う。NOTION_API_KEY だけでよい）
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { metaTitleOf } from '../src/lib/metaTitle.ts';
import { HEIGHT, TEMPLATE_VERSION, WIDTH, renderCard } from './og-image-template.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = path.join(ROOT, 'src/generated/og-images.json');
const PREFIX = 'images/og/';
/** src/lib/ogManifest.ts と worker/refresh.js が読む */
const MANIFEST_KEY = `${PREFIX}manifest.json`;
const IMAGE_HOST = 'img.kt-tech.blog';
/** src/lib/eyecatch.ts の R2_PUBLIC_HOST と同じ */
const R2_PUBLIC_HOST = 'pub-9d03846db4364486bb0806774184931a.r2.dev';
const JPEG_QUALITY = 88;

const { NOTION_API_KEY, NOTION_DATABASE_ID, CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID } = process.env;
const sampleAt = process.argv.indexOf('--sample');
const sampleDir = sampleAt > 0 ? process.argv[sampleAt + 1] : undefined;
const sampleSlugs = sampleAt > 0 ? process.argv.slice(sampleAt + 2) : [];

if (!NOTION_API_KEY || !NOTION_DATABASE_ID) throw new Error('NOTION_API_KEY と NOTION_DATABASE_ID が必要です');
if (!sampleDir && (!CLOUDFLARE_API_TOKEN || !CLOUDFLARE_ACCOUNT_ID)) {
  throw new Error('CLOUDFLARE_API_TOKEN と CLOUDFLARE_ACCOUNT_ID が必要です（--sample なら要りません）');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 429 と 5xx は待ってからやり直す */
async function request(url, init = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
    if (res.ok) return res;
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await sleep((Number(res.headers.get('Retry-After')) || 2 ** attempt) * 1000);
      continue;
    }
    throw new Error(`${init.method ?? 'GET'} ${new URL(url).pathname}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  }
}

// ------------------------------------------------ Notion

const plain = (rich = []) => rich.map((t) => t.plain_text ?? '').join('');

async function publishedPosts() {
  const posts = [];
  let cursor;
  do {
    const res = await request(`https://api.notion.com/v1/databases/${NOTION_DATABASE_ID}/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${NOTION_API_KEY}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        page_size: 100,
        filter: { property: 'Status', select: { equals: 'Published' } },
        ...(cursor ? { start_cursor: cursor } : {}),
      }),
    });
    const data = await res.json();
    for (const { id, properties: props } of data.results) {
      // Notion の「カバー画像」は URL の期限が短く、毎回変わる。Eyecatch の欄にある R2 の画像だけを使う
      const eyecatch = (props.Eyecatch?.url ?? '').replace(`https://${R2_PUBLIC_HOST}/`, `https://${IMAGE_HOST}/`);
      if (!eyecatch.startsWith(`https://${IMAGE_HOST}/`)) continue;
      const title = metaTitleOf({
        title: plain(props.Title?.title),
        seoTitle: plain(props['SEO Title']?.rich_text).trim(),
        categoryName: props.Category?.select?.name,
      });
      if (!title) continue;
      const hash = createHash('sha256')
        .update(JSON.stringify([TEMPLATE_VERSION, title, eyecatch]))
        .digest('hex')
        .slice(0, 12);
      posts.push({
        id,
        slug: plain(props.Slug?.rich_text),
        title,
        eyecatch,
        key: `${PREFIX}${id.replace(/-/g, '')}-${hash}.jpg`,
      });
    }
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);
  return posts;
}

// ------------------------------------------------ R2（Cloudflare の API。upload-r2.yml と同じトークン）

const r2Headers = { Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}` };
const r2Base = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/r2/buckets`;

/** img.kt-tech.blog が繋がっているバケットを探す。バケット名をリポジトリに書かないため */
async function findBucket() {
  const { result } = await (await request(r2Base, { headers: r2Headers })).json();
  for (const { name } of result.buckets) {
    const domains = await (await request(`${r2Base}/${name}/domains/custom`, { headers: r2Headers })).json();
    if (domains.result?.domains?.some((d) => d.domain === IMAGE_HOST)) return name;
  }
  throw new Error(`${IMAGE_HOST} が繋がっているバケットが見つかりません`);
}

/** 置いてある画像のキーと、置いた日時 */
async function existingKeys(bucket) {
  const keys = new Map();
  let cursor = '';
  do {
    const query = new URLSearchParams({ prefix: PREFIX, per_page: '1000', ...(cursor ? { cursor } : {}) });
    const data = await (await request(`${r2Base}/${bucket}/objects?${query}`, { headers: r2Headers })).json();
    for (const { key, last_modified: createdAt } of data.result ?? []) keys.set(key, createdAt);
    cursor = data.result_info?.is_truncated ? data.result_info.cursor : '';
  } while (cursor);
  return keys;
}

/** 一覧を R2 に置く。中身が同じなら置き直さない */
async function publishManifest(bucket, images) {
  const body = JSON.stringify(images);
  const current = await fetch(`${r2Base}/${bucket}/objects/${MANIFEST_KEY}`, {
    headers: r2Headers,
    signal: AbortSignal.timeout(30_000),
  });
  if (current.ok && (await current.text()) === body) return false;
  await request(`${r2Base}/${bucket}/objects/${MANIFEST_KEY}`, {
    method: 'PUT',
    headers: { ...r2Headers, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' },
    body,
  });
  return true;
}

async function upload(bucket, key, body) {
  await request(`${r2Base}/${bucket}/objects/${key}`, {
    method: 'PUT',
    // 中身が変わるとファイル名も変わるので、長く持たせてよい
    headers: { ...r2Headers, 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' },
    body,
  });
}

// ------------------------------------------------ 描画（Actions のマシンに最初から入っている Chrome）

/** 画像の HTML と、サイトと同じフォント（public/fonts の Noto Sans JP、OFL）を Chrome に渡すサーバー */
async function startServer(posts) {
  const types = { '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp' };
  const server = createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      const card = pathname.match(/^\/card\/(\d+)$/);
      if (card) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.end(renderCard(posts[Number(card[1])]));
      }
      const file =
        pathname === '/noto-sans-jp.css'
          ? path.join(ROOT, 'styles/noto-sans-jp.css')
          : path.join(ROOT, 'public', path.normalize(pathname));
      const body = await readFile(file);
      res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream');
      res.end(body);
    } catch {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

async function startChrome() {
  const profile = await mkdtemp(path.join(tmpdir(), 'og-chrome-'));
  const child = spawn(
    process.env.CHROME_PATH || 'google-chrome',
    ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars', '--no-first-run', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  const endpoint = await new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error(`Chrome が起動しない: ${log.slice(-300)}`)), 30_000);
    child.on('error', reject);
    child.on('exit', (code) => reject(new Error(`Chrome が終了した (${code}): ${log.slice(-300)}`)));
    child.stderr.on('data', (chunk) => {
      log += chunk;
      const match = log.match(/DevTools listening on (ws:\/\/\S+)/);
      if (!match) return;
      clearTimeout(timer);
      resolve(match[1]);
    });
  });

  const ws = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('Chrome に接続できない'));
  });
  const pending = new Map();
  const waiters = new Map();
  let lastId = 0;
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { resolve, reject } = pending.get(message.id) ?? {};
      pending.delete(message.id);
      if (message.error) reject?.(new Error(message.error.message));
      else resolve?.(message.result);
    } else {
      waiters.get(message.method)?.();
      waiters.delete(message.method);
    }
  };
  const withTimeout = (promise, what) =>
    Promise.race([
      promise,
      sleep(20_000).then(() => {
        throw new Error(`${what} が20秒で終わらない`);
      }),
    ]);
  const send = (method, params = {}, sessionId) =>
    withTimeout(
      new Promise((resolve, reject) => {
        const id = ++lastId;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
      }),
      method
    );

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send(
    'Emulation.setDeviceMetricsOverride',
    { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false },
    sessionId
  );

  return {
    async capture(url) {
      const loaded = new Promise((resolve) => waiters.set('Page.loadEventFired', resolve));
      const { errorText } = await send('Page.navigate', { url }, sessionId);
      if (errorText) throw new Error(errorText);
      await withTimeout(loaded, '画像の HTML の読み込み');
      const { result, exceptionDetails } = await send(
        'Runtime.evaluate',
        { expression: 'window.cardReady', awaitPromise: true, returnByValue: true },
        sessionId
      );
      // アイキャッチが 404 のときなどは img.decode() が失敗してここに来る
      if (exceptionDetails) {
        throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      }
      const { data } = await send(
        'Page.captureScreenshot',
        { format: 'jpeg', quality: JPEG_QUALITY, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 } },
        sessionId
      );
      return { image: Buffer.from(data, 'base64'), ...result.value };
    },
    async close() {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.kill();
      await Promise.race([exited, sleep(5000)]);
      await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    },
  };
}

// ------------------------------------------------ 本体

async function main() {
  const all = await publishedPosts();
  const posts = sampleSlugs.length ? all.filter((p) => sampleSlugs.includes(p.slug)) : all;
  const bucket = sampleDir ? undefined : await findBucket();
  const existing = bucket ? await existingKeys(bucket) : new Map();

  const available = posts.filter((p) => existing.has(p.key));
  const todo = posts.filter((p) => !existing.has(p.key));
  const failed = [];

  if (todo.length) {
    if (sampleDir) await mkdir(sampleDir, { recursive: true });
    const server = await startServer(todo);
    let chrome;
    try {
      chrome = await startChrome();
      for (const [i, post] of todo.entries()) {
        try {
          const { image, size, clamped } = await chrome.capture(`${server.origin}/card/${i}`);
          if (sampleDir) await writeFile(path.join(sampleDir, `${post.slug || post.id}.jpg`), image);
          else await upload(bucket, post.key, image);
          existing.set(post.key, new Date().toISOString());
          available.push(post);
          console.log(`${Math.round(image.length / 1024)}KB ${size}px${clamped ? ' 省略あり' : ''} ${post.title}`);
        } catch (error) {
          failed.push(post);
          console.log(`::warning::OGP 画像を作れなかったので、アイキャッチを使います: ${post.slug || post.id} (${error.message})`);
        }
      }
    } catch (error) {
      // Chrome が動かなくても、すでに R2 にある画像は使う
      failed.push(...todo.filter((p) => !available.includes(p) && !failed.includes(p)));
      console.log(`::warning::OGP 画像を新しく作れませんでした: ${error.message}`);
    } finally {
      await chrome?.close();
      server.close();
    }
  }

  const entry = ({ title, eyecatch, key }) => ({ title, eyecatch, url: `https://${IMAGE_HOST}/${key}` });
  available.sort((a, b) => a.id.localeCompare(b.id));
  const manifest = Object.fromEntries(available.map((post) => [post.id, entry(post)]));
  await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  if (bucket) {
    // slug と createdAt は、画像ができた記事の古いページを消すために worker/refresh.js が使う
    const published = Object.fromEntries(
      available.map((post) => [post.id, { ...entry(post), slug: post.slug, createdAt: existing.get(post.key) }])
    );
    const changed = await publishManifest(bucket, published);
    console.log(`R2 の一覧: ${changed ? '更新した' : '変わりなし'}`);
  }
  console.log(
    `::notice::OGP 画像: 対象 ${posts.length}本、作成 ${todo.length - failed.length}枚、前からある ${posts.length - todo.length}枚、失敗 ${failed.length}枚`
  );
  if (sampleDir && (failed.length || !posts.length)) process.exit(1);
}

await main();
