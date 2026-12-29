// ふつうの URL の記事ページに、直した後の文が出ていて、直す前の文が残っていないかを見る。
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
const T = 'tmp-rewrite';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, '');
// 装飾のない文の切れ端だけを取り出す（コードは除く）
const segs = (md) => new Set(md.replace(/^[ \t]*```[\s\S]*?^[ \t]*```[ \t]*$/gm, '').split('\n')
  .filter((l) => !l.startsWith('- 最終更新') && !l.startsWith('- URL'))
  .map((l) => l.replace(/^[\s>]*(?:[-+]|\d+\.)\s+/, '')).flatMap((l) => l.split(/[`*\[\]()|#<>_~:"'\\]|https?:\S+/)).map(norm).filter((s) => s.length >= 14));
const only = readFileSync(`${T}/request.txt`, 'utf8').split('\n').slice(1).filter(Boolean);
const slugs = readdirSync(`${T}/before`).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).filter((s) => !only.length || only.includes(s));
const rows = [];
const one = async (slug) => {
  const before = segs(readFileSync(`${T}/before/${slug}.md`, 'utf8'));
  const p = existsSync(`${T}/final2/${slug}.md`) ? 'final2' : 'final';
  const after = segs(readFileSync(`${T}/${p}/${slug}.md`, 'utf8'));
  let res;
  for (let i = 0; i < 4; i++) { res = await fetch(`https://kt-tech.blog/blogs/${encodeURIComponent(slug)}`, { headers: { 'User-Agent': 'kt-tech-blog-rewrite-check' } }); if (res.ok) break; await sleep(8000); }
  const html = await res.text();
  const text = norm(html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ''));
  const add = [...after].filter((s) => !before.has(s)), old = [...before].filter((s) => !after.has(s) && ![...after].some((a) => a.includes(s)));
  const missing = add.filter((s) => !text.includes(s)), remain = old.filter((s) => text.includes(s));
  rows.push({ slug, status: res.status, store: res.headers.get('x-page-store'), noindex: /name="robots" content="[^"]*noindex/.test(html), add: add.length, missing, old: old.length, remain });
};
const q = [...slugs];
await Promise.all([1, 2, 3].map(async () => { while (q.length) { await one(q.shift()); await sleep(300); } }));
rows.sort((a, b) => a.slug.localeCompare(b.slug));
writeFileSync(`${T}/verify.json`, JSON.stringify(rows, null, 1));
