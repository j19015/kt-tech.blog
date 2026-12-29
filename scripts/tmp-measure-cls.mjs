// 一時的な計測（#450）。マージ前に消す
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const [,, base, label] = process.argv;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const map = await (await fetch('https://kt-tech.blog/sitemap.xml')).text();
const slugs = [...map.matchAll(/<loc>https:\/\/kt-tech\.blog\/blogs\/([^<\/]+)<\/loc>/g)].map((m) => m[1]);
const profile = await mkdtemp(path.join(tmpdir(), 'cls-'));
const child = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ep = await new Promise((res) => { let l = ''; child.stderr.on('data', (c) => { l += c; const m = l.match(/listening on (ws:\S+)/); if (m) res(m[1]); }); });
const ws = new WebSocket(ep); await new Promise((r) => (ws.onopen = r));
const pending = new Map(); let id = 0;
ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); } };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; const t = setTimeout(() => rej(new Error(method + ' timeout')), 120000); pending.set(i, (m) => { clearTimeout(t); m.error ? rej(new Error(m.error.message)) : res(m.result); }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const OBS = `window.__s=[];new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)__s.push([e.startTime,e.value,(e.sources||[]).slice(0,2).map(s=>{const n=s.node;return n?(n.nodeName+'.'+String(n.className||'').slice(0,30)):'?'}).join('+')])}).observe({type:'layout-shift',buffered:true});`;
const cls = (s) => { let best = 0, cur = 0, first = 0, last = 0; for (const [t, v] of s) { if (t - last < 1000 && t - first < 5000) cur += v; else { cur = v; first = t; } last = t; best = Math.max(best, cur); } return best; };
async function run(url, vp) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  try {
    await s('Page.enable'); await s('Network.enable');
    await s('Emulation.setDeviceMetricsOverride', vp);
    await s('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
    await s('Page.addScriptToEvaluateOnNewDocument', { source: OBS });
    await s('Page.navigate', { url });
    await sleep(6000);
    const ev = async (expression) => (await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
    // 読者が画像の手前まで読み進む動き（1画面の7割ずつ）
    await ev(`(async()=>{const z=ms=>new Promise(r=>setTimeout(r,ms));const end=()=>{const a=[...document.querySelectorAll('.znc img')].filter(i=>!i.closest('.link-card')).pop();return a?a.getBoundingClientRect().bottom+scrollY+innerHeight/2:0};const t0=Date.now();while(scrollY+innerHeight<end()&&Date.now()-t0<30000){scrollBy(0,innerHeight*0.7);await z(500)}})()`);
    await sleep(4000);
    const shifts = await ev('window.__s');
    const imgs = await ev(`[...document.querySelectorAll('.znc img')].filter(i=>!i.closest('.link-card')&&!i.closest('.embed')).map(i=>[i.getAttribute('width'),i.clientWidth,i.clientHeight,i.naturalWidth,i.naturalHeight,i.complete,i.currentSrc.split('/').slice(2,4).join('/')])`);
    return { cls: cls(shifts), top: shifts.sort((a, b) => b[1] - a[1]).slice(0, 2), imgs: imgs ?? [] };
  } finally { await send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}); }
}
const SP = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };
const PC = { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false };
const counts = [];
for (let i = 0; i < slugs.length; i += 4) counts.push(...await Promise.all(slugs.slice(i, i + 4).map(async (slug) => {
  try { const h = await (await fetch(`${base}/blogs/${slug}?m=${label}`)).text(); const im = [...h.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
    const body = im.filter((t) => /loading="lazy" decoding="async"/.test(t) && !/link-card|i\.ytimg/.test(t));
    return { slug, n: body.length, sized: body.filter((t) => / width="/.test(t)).length, un: body.filter((t) => !/ width="/.test(t)).map((t) => t.match(/src="([^"?]*)/)?.[1]) };
  } catch { return { slug, n: -1, sized: 0, un: [] }; } })));
const withImg = counts.filter((c) => c.n > 0);
const hosts = {}; for (const c of withImg) for (const u of c.un) { const h = u.startsWith('/') ? 'notion' : u.split('/')[2]; hosts[h] = (hosts[h] ?? 0) + 1; }
console.log(`::notice::CLS-COUNT ${label} 記事${slugs.length} 画像あり${withImg.length} 画像${withImg.reduce((a, c) => a + c.n, 0)} 大きさあり${withImg.reduce((a, c) => a + c.sized, 0)} 失敗${counts.filter((c) => c.n < 0).length} 大きさ無しの配信元${JSON.stringify(hosts)} ${withImg.filter((c) => c.un.length).slice(0, 12).map((c) => c.slug + ':' + c.un[0]).join(' ')}`);
const must = ['lgtmkit-dev-02-cloudflare-stack', 'lgtmkit-dev-03-upload-and-moderation'];
const pick = [...must, ...withImg.map((c) => c.slug).filter((s) => !must.includes(s)).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 6)) === 0).slice(0, 6)];
const lines = []; let bad = [];
const one = async (slug) => {
  const out = [slug];
  for (const [n, vp] of [['SP', SP], ['PC', PC]]) {
    try { const r = await run(`${base}/blogs/${slug}?m=${label}2`, vp);
      const off = r.imgs.filter(([, cw, ch, nw, nh]) => nw && cw && Math.abs(cw / ch - nw / nh) / (nw / nh) > 0.01);
      const wide = r.imgs.filter(([, cw]) => cw > vp.width);
      if (off.length || wide.length) bad.push(`${slug}/${n}:${JSON.stringify(off.slice(0, 2))}`);
      out.push(`${n}=${r.cls.toFixed(3)} 画像${r.imgs.filter((i) => i[3]).length}/${r.imgs.length} ${r.top.map((t) => t[1].toFixed(2) + t[2]).join(',')}`);
      if (must.includes(slug)) out.push(JSON.stringify(r.imgs.map((i) => i.slice(0, 5).join('x'))));
    } catch (e) { out.push(`${n}=ERR ${e.message}`); }
  }
  lines.push(out.join(' | '));
};
for (let i = 0; i < pick.length; i += 3) await Promise.all(pick.slice(i, i + 3).map(one));
console.log(`::notice::CLS ${label}%0A${lines.join('%0A')}%0A比率のずれ ${bad.length} ${bad.join(' ')}`);
child.kill(); process.exit(0);
