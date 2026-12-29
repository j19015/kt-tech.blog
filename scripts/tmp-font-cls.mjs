// 一時的な計測（#788）。マージ前に消す
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const base = process.argv[2] ?? 'https://kt-tech.blog';
const label = process.argv[3] ?? process.platform;
const only = process.argv[4];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bin = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find(existsSync);
const child = spawn(bin, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${mkdtempSync(path.join(tmpdir(), 'f-'))}`, '--no-first-run', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ep = await new Promise((res) => { let l = ''; child.stderr.on('data', (c) => { l += c; const m = l.match(/listening on (ws:\S+)/); if (m) res(m[1]); }); });
const ws = new WebSocket(ep); await new Promise((r) => (ws.onopen = r));
const pending = new Map(); let id = 0;
ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); } };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; const t = setTimeout(() => rej(new Error(method + ' timeout')), 60000); pending.set(i, (m) => { clearTimeout(t); m.error ? rej(new Error(m.error.message)) : res(m.result); }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const notice = (title, lines) => console.log(`::notice::${label} ${title}%0A${lines.map((l) => String(l).replace(/[\r\n]+/g, ' ')).join('%0A')}`);
const TRACK = ['*cloudflareinsights.com*', '*googletagmanager.com*', '*google-analytics.com*'];
async function tab(fn, { block = [], vp, slow, obs } = {}) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  try {
    await s('Page.enable'); await s('Network.enable');
    await s('Network.setBlockedURLs', { urls: [...TRACK, ...block] });
    if (vp) await s('Emulation.setDeviceMetricsOverride', vp);
    if (slow) await s('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
    if (obs) await s('Page.addScriptToEvaluateOnNewDocument', { source: obs });
    const ev = async (expression) => { const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300)); return r.result.value; };
    return await fn({ s, ev, go: (u, w) => s('Page.navigate', { url: u }).then(() => sleep(w)) });
  } finally { await send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}); }
}
const V = (width) => ({ width, height: width < 700 ? 844 : 900, deviceScaleFactor: width < 700 ? 2 : 1, mobile: width < 700 });

// 1. 文字の幅を、本物と代わりのフォントで比べる
const W = await tab(async ({ ev, go }) => {
  await go(`${base}/blogs/claude-code-skill-inspection`, 6000);
  return ev(`(async()=>{
    const T={latin:'Claude Code Cloudflare Workers GitHub Actions',digit:'2026 12 29 16',kana:'ひらがなカタカナのまとめ',kanji:'設定環境構築手順確認',punct:'【】「」（）、。',};
    const F={real:"'Noto Sans JP'",fb:"'Noto Sans JP Fallback'",arial:'Arial',roboto:'Roboto',liberation:"'Liberation Sans'",stack:"-apple-system,BlinkMacSystemFont,sans-serif",sans:'sans-serif',yu:"'Yu Gothic'",meiryo:'Meiryo',hira:"'Hiragino Sans'",cjk:"'Noto Sans CJK JP'"};
    const out=[];const d=document.createElement('span');d.style.cssText='position:absolute;white-space:nowrap;font-size:100px;letter-spacing:normal';document.body.append(d);
    for(const w of [400,600,700]){for(const [k,t] of Object.entries(T)){await document.fonts.load(w+" 100px 'Noto Sans JP'",t);const row=[];d.textContent=t;d.style.fontWeight=w;for(const [n,f] of Object.entries(F)){d.style.fontFamily=f+',monospace';row.push(n+'='+d.getBoundingClientRect().width.toFixed(0))}out.push(w+' '+k+' '+row.join(' '))}}
    const L=['Arial','Arial Bold','ArialMT','Arial-BoldMT','Roboto','Roboto Bold','Liberation Sans','Liberation Sans Bold','Helvetica Neue','Hiragino Sans W3','HiraginoSans-W6','Yu Gothic','MS Gothic','Meiryo','Noto Sans CJK JP','Noto Sans CJK JP Bold'];const ok=[];
    for(const n of L){try{await new FontFace('x','local("'+n+'")').load();ok.push(n)}catch{}}out.push('local(): '+ok.join(', '));d.remove();return out})()`);
}, { vp: V(390) }).catch((e) => ['ERR ' + e.message]);
notice('文字の幅', W);

// 2. 各記事で、代わりのフォントのときと本物のときの高さを比べる
const map = await (await fetch('https://kt-tech.blog/sitemap.xml')).text();
const slugs = [...map.matchAll(/<loc>https:\/\/kt-tech\.blog\/blogs\/([^<\/]+)<\/loc>/g)].map((m) => m[1]);
const must = ['claude-code-skill-inspection', 'psl309s8itir', 'herdr-agent-state-in-practice', 'notion-blog-layout-fix', 'terminal-multiplexer-for-coding-agents', 'claude-code-per-project-account-config-dir'];
const pick = [...new Set([...must, ...slugs.filter((_, i) => i % 4 === 0)])].slice(0, 36);
const WID = [360, 390, 412, 1280];
const M = `(()=>{const q=(s)=>document.querySelector(s);const h=q('h1[data-article-title]'),z=q('.znc');const r=(e)=>e?Math.round(e.getBoundingClientRect().height):0;const meta=h?.nextElementSibling;const sum=z?.previousElementSibling;const lh=parseFloat(getComputedStyle(h).lineHeight);return [Math.round(h.getBoundingClientRect().height/lh),r(meta),r(sum),Math.round(z.getBoundingClientRect().top+scrollY)]})()`;
const measure = (slug, block) => tab(async ({ s, ev, go }) => {
  await go(`${base}/blogs/${slug}`, 5000); const o = {};
  for (const w of WID) { await s('Emulation.setDeviceMetricsOverride', V(w)); await sleep(block ? 250 : 900); await ev('document.fonts.ready.then(()=>1)'); o[w] = await ev(M); }
  return o;
}, { vp: V(390), block: block ? ['*/fonts/noto-sans-jp/*'] : [] });
const diff = Object.fromEntries(WID.map((w) => [w, { h1: 0, meta: 0, sum: 0, top: 0, n: 0 }])); const detail = [];
const q = only === 'jump' ? [] : [...pick]; await Promise.all(Array.from({ length: 4 }, async () => { for (;;) { const slug = q.shift(); if (!slug) return; try {
  const [fb, real] = [await measure(slug, true), await measure(slug, false)];
  for (const w of WID) { const a = fb[w], b = real[w], d = diff[w]; d.n++; if (a[0] !== b[0]) d.h1++; if (a[1] !== b[1]) d.meta++; if (Math.abs(a[2] - b[2]) > 3) d.sum++; if (Math.abs(a[3] - b[3]) > 3) d.top++; }
  detail.push(slug.slice(0, 34) + ' ' + WID.map((w) => fb[w].map((v, i) => (v === real[w][i] ? '=' : `${v}>${real[w][i]}`)).join(',')).join(' | '));
} catch (e) { detail.push(slug + ' ERR ' + e.message.slice(0, 80)); } } }));
notice('代わり>本物 [タイトルの行数,日付欄,要約枠,本文の上端] 幅' + WID.join('|'), detail);
notice('違った記事の数', WID.map((w) => w + ' ' + JSON.stringify(diff[w])));

// 3. 遅い通信で開いたときのずれと LCP
const OBS = `window.__s=[];window.__l=[];new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)__s.push([Math.round(e.startTime),e.value,(e.sources||[]).slice(0,3).map(s=>{const n=s.node;return n?(n.nodeName+'.'+String(n.className||'').slice(0,18)+'['+Math.round(s.previousRect.y)+'>'+Math.round(s.currentRect.y)+' h'+Math.round(s.previousRect.height)+'>'+Math.round(s.currentRect.height)+']'):'?'}).join('+')])}).observe({type:'layout-shift',buffered:true});new PerformanceObserver(l=>{for(const e of l.getEntries())__l.push(Math.round(e.startTime)+(e.element?.nodeName||''))}).observe({type:'largest-contentful-paint',buffered:true});`;
const slow = [];
if (only !== 'jump') for (const slug of must) for (const w of [390, 1280]) { try { slow.push(await tab(async ({ ev, go }) => { await go(`${base}/blogs/${slug}`, 9000); const [sh, l] = await ev('[__s,__l]'); return `${slug.slice(0, 30)} ${w} CLS=${sh.reduce((a, b) => a + b[1], 0).toFixed(3)} LCP=${l.at(-1)} ${sh.sort((a, b) => b[1] - a[1]).slice(0, 2).map((x) => x[0] + 'ms ' + x[1].toFixed(3) + x[2]).join(' ; ')}`; }, { vp: V(w), slow: true, obs: OBS })); } catch (e) { slow.push(slug + ' ERR ' + e.message.slice(0, 80)); } }
notice('遅い通信', slow);

// 4. 0.111 の記事: 1枚目の画像へ飛ぶ前後で、毎フレーム要素の位置と高さを記録する
const FR = `window.__f=[];(()=>{let last='';const t=()=>{const root=[...document.querySelectorAll('.znc > div')].pop();const i=root?.querySelector('figure img');if(i){const els=[document.querySelector('h1[data-article-title]'),...document.querySelectorAll('article > div.mx-4 > *'),...document.querySelector('.znc').children,...root.children];const o=els.map(e=>e?Math.round(e.getBoundingClientRect().height):0);const k=o.join()+'|'+Math.round(i.getBoundingClientRect().top+scrollY);if(k!==last){const p=last?last.split('|')[0].split(','):[];const ch=last?o.map((h,n)=>p[n]!=h&&els[n]?els[n].nodeName+'.'+String(els[n].className).slice(0,24)+' '+p[n]+'>'+h+' '+els[n].textContent.replace(/\\s+/g,' ').slice(0,24):'').filter(Boolean):[];__f.push([Math.round(performance.now()),'y='+Math.round(scrollY),'img='+k.split('|')[1],...ch].join(' , '));last=k}}requestAnimationFrame(t)};requestAnimationFrame(t)})();`;
for (const w of [390, 1280]) {
  const jump = await tab(async ({ ev, go }) => { await go(`${base}/blogs/herdr-agent-state-in-practice`, 9000);
    return ev(`(async()=>{const z=ms=>new Promise(r=>setTimeout(r,ms));const n0=__s.length,f0=__f.length;const i=document.querySelector('.znc figure img');const t0=Math.round(performance.now());scrollTo({top:i.getBoundingClientRect().top+scrollY-innerHeight*0.15,behavior:'instant'});await z(5000);return ['飛んだ時刻 '+t0+' 画像の大きさ '+i.getAttribute('width')+'x'+i.getAttribute('height'),...__s.slice(n0).map(x=>'ずれ '+JSON.stringify(x)),...__f.map((x,k)=>(k<f0?'前 ':'後 ')+x)]})()`); }, { vp: V(w), slow: true, obs: OBS + FR }).catch((e) => ['ERR ' + e.message]);
  notice('画像へ飛んだとき ' + w, jump);
}
child.kill(); process.exit(0);
