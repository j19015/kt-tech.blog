// 一時的な計測（#788）。マージ前に消す
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const base = process.argv[2] ?? 'https://kt-tech.blog';
const label = process.argv[3] ?? process.platform;
const only = process.argv[4];
// 2回目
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

// 0. 幅だけ
const W = await tab(async ({ ev, go }) => {
  await go(`${base}/blogs/claude-code-skill-inspection`, 6000);
  return ev(`(async()=>{const T={lower:'abcdefghijklmnopqrstuvwxyz',text:'ClaudeCodeCloudflareWorkersGitHubActions',digit:'0123456789',space:'a a a a a a a a a a a',sym:'()/-:.,#+&'};const out=[];const d=document.createElement('span');document.body.append(d);
  const m=(f,w,t)=>{d.setAttribute('style','position:absolute;white-space:nowrap;font-size:100px;letter-spacing:normal;font-weight:'+w+' !important;font-family:'+f);d.textContent=t;return d.getBoundingClientRect().width};
  for(const w of [400,500,600,700]){for(const [k,t] of Object.entries(T)){await document.fonts.load(w+" 100px 'Noto Sans JP'",t);const g=(f)=>{const x=m(f,w,t);return k==='space'?(x-11*m(f,w,'a'))/10:x};const r=g("'Noto Sans JP'"),a=g("Arial,'Liberation Sans'"),o=g("'Noto Sans JP Fallback'");out.push(w+' '+k+' real='+r.toFixed(1)+' arial='+a.toFixed(1)+' 比='+(r/a*100).toFixed(1)+'% 今の代わり='+o.toFixed(1)+' weight='+getComputedStyle(d).fontWeight)}}d.remove();return out})()`);
}, { vp: V(390) }).catch((e) => ['ERR ' + e.message]);
notice('文字の幅', W);
if (only === 'widths') { child.kill(); process.exit(0); }

// 直したあとの CSS を本番のページに足して、直す前と比べる
const css0 = readFileSync('styles/noto-sans-jp.css', 'utf8'); const face = css0.slice(css0.indexOf('@font-face'), css0.indexOf(':root')).replaceAll('Noto Sans JP Fallback', 'FB2');
const PATCH = face + "html:root{--font-noto-sans-jp:'Noto Sans JP','FB2'}.znc.znc .code-block__bar{min-height:calc(1.6em + 6px + 0.75rem + 1px)}";
const ADD = `(()=>{const f=()=>{const e=document.createElement('style');e.textContent=${JSON.stringify(PATCH)};document.documentElement.append(e)};if(document.documentElement)f();else new MutationObserver((_,o)=>{if(document.documentElement){o.disconnect();f()}}).observe(document,{childList:true})})();`;
const map = await (await fetch('https://kt-tech.blog/sitemap.xml')).text();
const slugs = [...map.matchAll(/<loc>https:\/\/kt-tech\.blog\/blogs\/([^<\/]+)<\/loc>/g)].map((m) => m[1]);
const WID = [360, 390, 412, 1280];
const M = `(()=>{const q=(s)=>document.querySelector(s);const h=q('h1[data-article-title]'),z=q('.znc');const r=(e)=>e?Math.round(e.getBoundingClientRect().height):0;const lh=parseFloat(getComputedStyle(h).lineHeight);return [Math.round(h.getBoundingClientRect().height/lh),r(h?.nextElementSibling),r(z?.previousElementSibling),Math.round(z.getBoundingClientRect().top+scrollY)]})()`;
const measure = (slug, block) => tab(async ({ s, ev, go }) => {
  await go(`${base}/blogs/${slug}`, 4000); const o = {};
  for (const k of block ? ['before', 'after'] : ['real']) { if (k === 'after') { await ev(ADD); await sleep(400); }
    o[k] = {}; for (const w of WID) { await s('Emulation.setDeviceMetricsOverride', V(w)); await sleep(block ? 250 : 900); await ev('document.fonts.ready.then(()=>1)'); o[k][w] = await ev(M); } }
  return o;
}, { vp: V(390), block: block ? ['*/fonts/noto-sans-jp/*'] : [] });
const count = Object.fromEntries(['before', 'after'].map((k) => [k, Object.fromEntries(WID.map((w) => [w, [0, 0, 0, 0]]))])); const detail = []; let n = 0;
const q = [...slugs]; await Promise.all(Array.from({ length: 5 }, async () => { for (;;) { const slug = q.shift(); if (!slug) return; try {
  const fb = await measure(slug, true), { real } = await measure(slug, false); n++;
  for (const k of ['before', 'after']) for (const w of WID) fb[k][w].forEach((v, i) => { if (Math.abs(v - real[w][i]) > (i ? 3 : 0)) { count[k][w][i]++; if (k === 'after') detail.push(`${slug.slice(0, 34)} ${w} ${['タイトル', '日付欄', '要約枠', '上端'][i]} ${v}>${real[w][i]}`); } });
} catch (e) { detail.push(slug + ' ERR ' + e.message.slice(0, 80)); } } }));
notice(`フォントが届いて高さが変わる記事の数（${n}本中）[タイトルの行数,日付欄,要約枠,本文の上端]`, ['before', 'after'].flatMap((k) => WID.map((w) => `${k} ${w} ${count[k][w].join(',')}`)));
notice('直したあとも残るもの', detail.slice(0, 60));

// 3. 遅い通信で開いたときのずれと LCP
const OBS = `window.__s=[];window.__l=[];new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)__s.push([Math.round(e.startTime),e.value,(e.sources||[]).slice(0,3).map(s=>{const n=s.node;return n?(n.nodeName+'.'+String(n.className||'').slice(0,18)+'['+Math.round(s.previousRect.y)+'>'+Math.round(s.currentRect.y)+' h'+Math.round(s.previousRect.height)+'>'+Math.round(s.currentRect.height)+']'):'?'}).join('+')])}).observe({type:'layout-shift',buffered:true});new PerformanceObserver(l=>{for(const e of l.getEntries())__l.push(Math.round(e.startTime)+(e.element?.nodeName||''))}).observe({type:'largest-contentful-paint',buffered:true});`;
const slow = [];
const targets = [['claude-code-skill-inspection', 390], ['blog-improvement-ai-issue-pr-week1', 390], ['notion-blog-svg-figure-pipeline', 390], ['claude-code-subagent-separation', 390], ['notion-blog-layout-fix', 1280], ['prisma-v7-engine-client-workers', 1280], ['herdr-agent-state-in-practice', 390]];
for (const [slug, w] of targets) { const row = []; for (const k of ['before', 'after']) { const cs = [], ls = []; let top = ''; for (let t = 0; t < 3; t++) { try { await tab(async ({ ev, go }) => { await go(`${base}/blogs/${slug}`, 7000); const [sh, l] = await ev('[__s,__l]'); cs.push(sh.reduce((a, b) => a + b[1], 0)); ls.push(parseInt(l.at(-1))); top = sh.sort((a, b) => b[1] - a[1])[0]?.[2]?.slice(0, 90) ?? ''; }, { vp: V(w), slow: true, obs: OBS + (k === 'after' ? ADD : '') }); } catch (e) { top = e.message.slice(0, 60); } } row.push(`${k} CLS=${cs.map((x) => x.toFixed(3)).join('/')} LCP=${ls.join('/')} ${top}`); } slow.push(`${slug.slice(0, 32)} ${w} ${row.join(' || ')}`); }
notice('遅い通信', slow);
// 4. 画像の位置へ、ページが動き出す前に飛ぶ
for (const slug of ['herdr-agent-state-in-practice', 'lgtmkit-dev-02-cloudflare-stack']) for (const k of ['before', 'after']) {
  const r = await tab(async ({ ev, go }) => { await go(`${base}/blogs/${slug}?c=1`, 2500); return ev(`(async()=>{const n0=__s.length;const i=document.querySelector('.znc figure img');scrollTo({top:i.getBoundingClientRect().top+scrollY-innerHeight*0.15,behavior:'instant'});await new Promise(r=>setTimeout(r,8000));const a=__s.slice(n0);return a.reduce((x,y)=>x+y[1],0).toFixed(3)+' '+JSON.stringify(a.sort((x,y)=>y[1]-x[1])[0]??'')})()`); }, { vp: V(390), slow: true, obs: OBS + (k === 'after' ? ADD : '') }).catch((e) => 'ERR ' + e.message);
  notice(`画像へ飛ぶ ${slug} ${k}`, [r]);
}
child.kill(); process.exit(0);
