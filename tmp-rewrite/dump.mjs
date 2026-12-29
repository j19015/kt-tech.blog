// request.txt の1行目を保存先のフォルダ名、2行目以降を slug として、公開中の /blogs/<slug>/md を順に保存する。
// slug が「*」なら sitemap.xml の全記事を対象にする。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const SITE = 'https://kt-tech.blog';
const [dir, ...rest] = readFileSync('tmp-rewrite/request.txt', 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
if (dir.startsWith('verify')) { await import('./verify.mjs'); process.exit(0); }
if (!/^[a-z0-9-]+$/.test(dir)) throw new Error('保存先の名前が不正');
const out = `tmp-rewrite/${dir}`;
mkdirSync(out, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (url) => {
  for (let i = 0; i < 5; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'kt-tech-blog-rewrite-check' } });
    if (res.ok) return res.text();
    if (res.status === 404) return null;
    await sleep(15000 * (i + 1));
  }
  return null;
};

let slugs = rest;
if (rest[0] === '*') {
  const xml = await get(`${SITE}/sitemap.xml`);
  slugs = [...xml.matchAll(/<loc>https:\/\/kt-tech\.blog\/blogs\/([^/<]+)<\/loc>/g)].map((m) => decodeURIComponent(m[1]));
}
const failed = [];
for (const slug of slugs) {
  const text = await get(`${SITE}/blogs/${encodeURIComponent(slug)}/md?check=${Date.now()}`);
  if (text) writeFileSync(`${out}/${slug}.md`, text);
  else failed.push(slug);
  await sleep(1500);
}
writeFileSync(`${out}/_result.txt`, `対象 ${slugs.length}\n失敗 ${failed.length}\n${failed.join('\n')}\n`);
console.log(`::notice::対象 ${slugs.length} 失敗 ${failed.join(' ') || 'なし'}`);
