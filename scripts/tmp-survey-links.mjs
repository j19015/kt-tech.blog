// 一時的な調査用（マージ前に消す）
const K = process.env.NOTION_API_KEY;
const DB = process.env.NOTION_DATABASE_ID || '2eca0ffb73d181ffba0aecf7cad44701';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function n(path, body) {
  for (let a = 0; ; a++) {
    const w = last + 340 - Date.now(); if (w > 0) await sleep(w); last = Date.now();
    const r = await fetch(`https://api.notion.com/v1${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${K}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    if (r.ok) return r.json();
    if (a < 6 && (r.status === 429 || r.status >= 500)) { await sleep((Number(r.headers.get('Retry-After')) || 1) * 1000); continue; }
    throw new Error(`${path} ${r.status}`);
  }
}
const pages = []; let c;
do { const r = await n(`/databases/${DB}/query`, { page_size: 100, filter: { property: 'Status', select: { equals: 'Published' } }, ...(c && { start_cursor: c }) }); pages.push(...r.results); c = r.has_more ? r.next_cursor : null; } while (c);
const out = []; let links = 0, blocks = 0; const failed = [];
const plain = (a) => (a || []).map((t) => t.plain_text).join('');
function look(rts, slug, type) {
  rts.forEach((t, i) => {
    if (!t.href) return; links++;
    let u; try { u = new URL(t.href); } catch { return; }
    // パスの無いリンクと、http のリンクをすべて出す
    if ((u.pathname === '/' && !u.search) || u.protocol !== 'https:') out.push([slug, type, t.plain_text, t.href, t.annotations?.code ? 'code' : '', rts[i - 1]?.plain_text.slice(-6) ?? '', rts[i + 1]?.plain_text.slice(0, 6) ?? ''].join(' | '));
  });
}
async function walk(id, slug) {
  let cur;
  do {
    const r = await n(`/blocks/${id}/children?page_size=100${cur ? `&start_cursor=${cur}` : ''}`);
    for (const b of r.results) {
      blocks++; const v = b[b.type] || {};
      look([...(v.rich_text || [])], slug, b.type); look([...(v.caption || [])], slug, `${b.type}:caption`);
      for (const cell of v.cells || []) look(cell, slug, 'cell');
      if (b.type === 'bookmark' && /^https?:\/\/[^/]+\/?$/.test(v.url || '')) out.push(`${slug} | bookmark | ${v.url}`);
      if (b.has_children && !/^child_/.test(b.type)) await walk(b.id, slug);
    }
    cur = r.has_more ? r.next_cursor : null;
  } while (cur);
}
for (const p of pages) {
  const slug = plain(p.properties.Slug?.rich_text) || p.id;
  for (const [k, v] of Object.entries(p.properties)) if (v?.rich_text) look(v.rich_text, slug, `prop:${k}`);
  try { await walk(p.id, slug); } catch (e) { failed.push(`${slug} ${e.message}`); }
}
const esc = (s) => s.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A');
console.log(`::notice::SURVEY pages=${pages.length} blocks=${blocks} links=${links} hits=${out.length} failed=${failed.length} ${esc(failed.join(' '))}`);
for (let i = 0; i < out.length && i < 9 * 30; i += 30) console.log(`::notice::SURVEY ${esc(out.slice(i, i + 30).join('\n'))}`);
