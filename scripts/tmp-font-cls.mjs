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

// 3. 遅い通信で開いたときのずれと LCP
const OBS = `window.__s=[];window.__l=[];new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)__s.push([Math.round(e.startTime),e.value,(e.sources||[]).slice(0,3).map(s=>{const n=s.node;return n?(n.nodeName+'.'+String(n.className||'').slice(0,18)+'['+Math.round(s.previousRect.y)+'>'+Math.round(s.currentRect.y)+' h'+Math.round(s.previousRect.height)+'>'+Math.round(s.currentRect.height)+']'):'?'}).join('+')])}).observe({type:'layout-shift',buffered:true});new PerformanceObserver(l=>{for(const e of l.getEntries())__l.push(Math.round(e.startTime)+(e.element?.nodeName||''))}).observe({type:'largest-contentful-paint',buffered:true});`;
const FR = `window.__f=[];(()=>{let prev=null;const t=()=>{const els=[...document.querySelectorAll('.znc p,.znc li,.znc pre,.znc .code-block')];const h=els.map(e=>Math.round(e.getBoundingClientRect().height));if(prev&&prev.length===h.length){const c=h.map((v,i)=>v!==prev[i]?els[i].nodeName+(els[i].getBoundingClientRect().top<innerHeight?'':'(下)')+' '+prev[i]+'>'+v+' '+els[i].textContent.replace(/\\s+/g,' ').slice(0,70):'').filter(Boolean);if(c.length)__f.push(Math.round(performance.now())+'ms y='+Math.round(scrollY)+' '+c.slice(0,8).join(' ; ')+(c.length>8?' ほか'+(c.length-8):''))}prev=h;requestAnimationFrame(t)};requestAnimationFrame(t)})();`;
const q = '?p=' + Date.now();
const jump = async (wait) => tab(async ({ ev, go }) => { await go(`${base}/blogs/herdr-agent-state-in-practice${q}`, wait); return ev(`(async()=>{const n0=__s.length;const i=document.querySelector('.znc figure img');scrollTo({top:i.getBoundingClientRect().top+scrollY-innerHeight*0.15,behavior:'instant'});await new Promise(r=>setTimeout(r,8000));const a=__s.slice(n0);const css=[...document.styleSheets].flatMap(s=>{try{return [...s.cssRules]}catch{return []}});return 'CLS '+a.reduce((x,y)=>x+y[1],0).toFixed(3)+' コード欄の高さの変化 '+__f.filter(x=>x.includes('DIV')).length+'回 帯の min-height '+getComputedStyle(document.querySelector('.code-block__bar')).minHeight+' 帯の高さ '+document.querySelector('.code-block__bar').getBoundingClientRect().height+' FallbackのCSS '+css.filter(r=>r.cssText.includes('Noto Sans JP Fallback')&&r.cssText.includes('size-adjust')).length+'個'})()`); }, { vp: V(390), slow: true, obs: OBS + FR }).catch((e) => 'ERR ' + e.message);
await jump(1500); // 新しい URL を一度開いて、保存を作る
notice('本番 画像へ飛ぶ', [await jump(2500), await jump(2500)]);
const out = await Promise.all([['claude-code-skill-inspection', 390], ['psl309s8itir', 390], ['notion-blog-layout-fix', 1280]].map(async ([slug, w]) => { const r = []; for (let t = 0; t < 4; t++) r.push(await tab(async ({ ev, go }) => { await go(`${base}/blogs/${slug}${q}`, 7500); const [sh, l] = await ev('[__s,__l]'); return sh.reduce((a, b) => a + b[1], 0).toFixed(3) + ' LCP' + l.at(-1); }, { vp: V(w), slow: true, obs: OBS }).catch((e) => 'ERR ' + e.message)); return slug + ' ' + w + ' ' + r.slice(1).join(' / '); }));
notice('本番 読み込み', out);
child.kill(); process.exit(0);
