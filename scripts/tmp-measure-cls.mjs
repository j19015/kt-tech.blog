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
const OBS = `window.__s=[];new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)__s.push([e.startTime,e.value,(e.sources||[]).slice(0,2).map(s=>{const n=s.node;return n?(n.nodeName+'.'+String(n.className||'').slice(0,24)+'['+Math.round(s.previousRect.y)+'>'+Math.round(s.currentRect.y)+' h'+Math.round(s.previousRect.height)+'>'+Math.round(s.currentRect.height)+'] '+String(n.textContent||'').slice(0,14)):'?'}).join('+')])}).observe({type:'layout-shift',buffered:true});`;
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
    const early = cls(await ev('window.__s'));
    await ev(`(async()=>{const z=ms=>new Promise(r=>setTimeout(r,ms));const is=[...document.querySelectorAll('.znc img')].filter(i=>!i.closest('.link-card')&&!i.closest('.embed'));for(const i of is.slice(0,6)){document.documentElement.style.scrollBehavior='auto';scrollTo(0,i.getBoundingClientRect().top+scrollY-innerHeight*0.15);for(let t=0;t<40&&!(i.complete&&i.naturalWidth);t++)await z(200);await z(1300)}})()`);
    const shifts = await ev('window.__s');
    const imgs = await ev(`[...document.querySelectorAll('.znc img')].filter(i=>!i.closest('.link-card')&&!i.closest('.embed')).map(i=>[i.getAttribute('width'),i.clientWidth,i.clientHeight,i.naturalWidth,i.naturalHeight,i.complete,i.currentSrc.split('/').slice(2,4).join('/')])`);
    return { early, cls: cls(shifts), top: shifts.sort((a, b) => b[1] - a[1]).slice(0, 2), imgs: imgs ?? [] };
  } finally { await send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}); }
}
const SP = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };
const PC = { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false };
const sizes = JSON.parse(await (await import('node:fs/promises')).readFile('src/generated/image-sizes.json', 'utf8'));
const counts = [];
for (let i = 0; i < slugs.length; i += 3) counts.push(...await Promise.all(slugs.slice(i, i + 3).map(async (slug) => {
  const res = await fetch(`${base}/blogs/${slug}${label === 'before' ? '' : '?m=' + label}`); const h = await res.text();
  const body = [...h.matchAll(/<img [^>]*>/g)].map((m) => m[0]).filter((t) => /src="(\/api\/notion-image|[^"]*)/.test(t) && !/link-card|i\.ytimg|eyecatch|meow_koki|data:image/.test(t));
  return { slug, st: res.status, n: body.length, sized: body.filter((t) => / width="/.test(t)).length, un: body.filter((t) => !/ width="/.test(t)).map((t) => t.match(/src="([^"?]*)/)?.[1]) };
})));
const withImg = counts.filter((c) => c.n > 0);
console.log(`::notice::CLS-COUNT ${label} 記事${slugs.length} 200以外${counts.filter((c) => c.st !== 200).length} 本文画像のある記事${withImg.length} 画像${withImg.reduce((a, c) => a + c.n, 0)} 大きさあり${withImg.reduce((a, c) => a + c.sized, 0)} 大きさ無し: ${withImg.filter((c) => c.un.length).slice(0, 15).map((c) => c.slug + ':' + c.un[0]).join(' ')}`);
const must = ['lgtmkit-dev-02-cloudflare-stack', 'lgtmkit-dev-03-upload-and-moderation'];
const pick = [...must, 'claude-code-skill-inspection', ...withImg.filter((c) => !must.includes(c.slug) && c.un.concat(['']).every((u) => !u.startsWith('/api'))).map((c) => c.slug).filter((s) => !/lgtmkit/.test(s)).slice(0, 3)];
const lines = []; let bad = [];
const one = async (slug) => {
  const out = [slug];
  for (const [n, vp] of [['SP', SP], ['PC', PC]]) {
    try { const r = await run(`${base}/blogs/${slug}?m=${label}2`, vp);
      const off = r.imgs.filter(([, cw, ch, nw, nh]) => nw && cw && Math.abs(cw / ch - nw / nh) / (nw / nh) > 0.01);
      const wide = r.imgs.filter(([, cw]) => cw > vp.width);
      if (off.length || wide.length) bad.push(`${slug}/${n}:${JSON.stringify(off.slice(0, 2))}`);
      out.push(`${n}=${r.cls.toFixed(3)}(読み込み時${r.early.toFixed(3)}) 画像${r.imgs.filter((i) => i[3]).length}/${r.imgs.length} ${r.top.map((t) => t[1].toFixed(2) + t[2]).join(',')}`);
      if (must.includes(slug)) out.push(JSON.stringify(r.imgs.map((i) => i.slice(0, 5).join('x'))));
    } catch (e) { out.push(`${n}=ERR ${e.message}`); }
  }
  lines.push(out.join(' | '));
};
for (let i = 0; i < pick.length; i += 3) await Promise.all(pick.slice(i, i + 3).map(one));
console.log(`::notice::CLS ${label}%0A${lines.join('%0A')}%0A比率のずれ ${bad.length} ${bad.join(' ')}`);
child.kill(); process.exit(0);
