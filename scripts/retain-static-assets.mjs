// 前のビルドの /_next/static/ のファイルを、配信をやめてから一定期間は新しいビルドに足して上げ続ける（#733）。
//
// Workers の静的ファイルはデプロイのたびに新しいビルドの中身に入れ替わり、前のビルドにしか無いファイルは消える。
// Meta などのクローラは HTML を取ってから数日後に CSS と JS を取りに来るので、消えたチャンクが 404 になっていた
// （12/8〜12/12 は1日150〜200件。404 は Worker まで届き、Next.js の 404 ページを毎回描画する）。
//
// 保存先は本番そのものを使う。配信中の /_next/static/ のファイルの一覧を、最後に配信した日時つきで
// /static-history.json として一緒に上げておき、次のデプロイでその一覧を本番から読む。
// 新しいビルドに無いファイルは本番からダウンロードして .open-next/assets/_next/static/ に足す。
// 配信をやめてから RETAIN_DAYS を過ぎたファイルは足さない。
//
// 使い方: `npx opennextjs-cloudflare build` のあと、deploy の前に `node scripts/retain-static-assets.mjs`
// 失敗してもデプロイは止めない（deploy.yml で continue-on-error）。古いチャンクが 404 に戻るだけ。

import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SITE = (process.env.RETAIN_SITE || 'https://kt-tech.blog').replace(/\/$/, '');
const ASSETS_DIR = process.env.RETAIN_ASSETS_DIR || '.open-next/assets';
const RETAIN_DAYS = Number(process.env.RETAIN_DAYS || 30);
const HISTORY_FILE = 'static-history.json';
// 一覧が本番に無いとき（この仕組みを入れた最初のデプロイ）は、主なページの HTML から参照中のファイルを拾う
const SEED_PAGES = ['/', '/blogs/page/1', '/about'];
const CONCURRENCY = 8;
const TIMEOUT_MS = 15_000;

const STATIC_DIR = path.join(ASSETS_DIR, '_next', 'static');
// /_next/static/ の下の相対パスとして受け付ける形。一覧は本番から読むので、変な値は捨てる
const SAFE_REL = /^[A-Za-z0-9._~\-]+(?:\/[A-Za-z0-9._~\-]+)*$/;

function isSafeRel(rel) {
  return typeof rel === 'string' && rel.length < 300 && SAFE_REL.test(rel) && !rel.split('/').includes('..');
}

async function listFiles(dir, prefix = '') {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await listFiles(path.join(dir, entry.name), rel)));
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

async function get(url) {
  return fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': 'kt-tech-blog-deploy' } });
}

async function readHistory() {
  try {
    const res = await get(`${SITE}/${HISTORY_FILE}`);
    if (!res.ok) {
      console.log(`[retain] ${HISTORY_FILE} が本番に無い（${res.status}）。主なページの HTML から拾う`);
      return null;
    }
    const json = await res.json();
    const files = {};
    for (const [rel, lastServed] of Object.entries(json?.files ?? {})) {
      if (isSafeRel(rel) && !Number.isNaN(Date.parse(lastServed))) files[rel] = lastServed;
    }
    return files;
  } catch (error) {
    console.log(`[retain] ${HISTORY_FILE} を読めない: ${error}`);
    return null;
  }
}

async function seedFromPages(nowIso) {
  const files = {};
  for (const page of SEED_PAGES) {
    try {
      const res = await get(`${SITE}${page}`);
      if (!res.ok) continue;
      const html = await res.text();
      for (const match of html.matchAll(/\/_next\/static\/([A-Za-z0-9._~\-\/]+)/g)) {
        const rel = match[1].replace(/\/+$/, '');
        if (isSafeRel(rel)) files[rel] = nowIso;
      }
    } catch (error) {
      console.log(`[retain] ${page} を読めない: ${error}`);
    }
  }
  return files;
}

async function download(rel) {
  const res = await get(`${SITE}/_next/static/${rel}`);
  if (!res.ok) return false;
  const body = Buffer.from(await res.arrayBuffer());
  const dest = path.join(STATIC_DIR, ...rel.split('/'));
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, body, { flag: 'wx' }).catch((error) => {
    // 同じ名前が新しいビルドにあれば、そちらを使う（中身はハッシュで同じはず）
    if (error.code !== 'EEXIST') throw error;
  });
  return true;
}

async function main() {
  const now = new Date();
  const nowIso = now.toISOString();
  const current = await listFiles(STATIC_DIR);
  if (current.length === 0) {
    throw new Error(`${STATIC_DIR} にファイルが無い。ビルドのあとに実行してください`);
  }
  const currentSet = new Set(current);

  const previous = (await readHistory()) ?? (await seedFromPages(nowIso));
  const cutoff = now.getTime() - RETAIN_DAYS * 24 * 60 * 60 * 1000;

  const history = {};
  for (const rel of current) history[rel] = nowIso;

  const targets = [];
  let expired = 0;
  for (const [rel, lastServed] of Object.entries(previous)) {
    if (currentSet.has(rel)) continue;
    if (Date.parse(lastServed) < cutoff) {
      expired += 1;
      continue;
    }
    targets.push([rel, lastServed]);
  }

  let kept = 0;
  let missing = 0;
  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    const batch = targets.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async ([rel, lastServed]) => {
        try {
          if (await download(rel)) {
            history[rel] = lastServed;
            return true;
          }
        } catch (error) {
          console.log(`[retain] ${rel} を取れない: ${error}`);
        }
        return false;
      })
    );
    for (const ok of results) ok ? (kept += 1) : (missing += 1);
  }

  const sorted = Object.fromEntries(Object.entries(history).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(
    path.join(ASSETS_DIR, HISTORY_FILE),
    JSON.stringify({ retainDays: RETAIN_DAYS, generatedAt: nowIso, files: sorted }, null, 2)
  );
  console.log(
    `[retain] 新しいビルド ${current.length} 件、前のビルドから足した ${kept} 件、取れなかった ${missing} 件、` +
      `${RETAIN_DAYS} 日を過ぎて外した ${expired} 件。一覧は ${Object.keys(sorted).length} 件`
  );
}

main().catch((error) => {
  console.error(`::warning::前のビルドの静的ファイルを足せなかった（#733）: ${error}`);
  process.exit(1);
});
