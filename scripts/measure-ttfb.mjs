// 本番の HTML が返ってくるまでの時間（TTFB）と、CDN のキャッシュに当たっているかを測るスクリプト（#686）。
//
// Lighthouse の LCP は、HTML・CSS・画像・フォントの待ち時間がまとめて入った値で、
// 「サーバーが遅いのか」「ブラウザ側が重いのか」を分けられない。
// こちらは HTML 1本の往復だけを、キャッシュの状態と一緒に記録する。
//
//   node scripts/measure-ttfb.mjs [--runs 5] [--out ttfb-measure] [--origin https://kt-tech.blog]...
//
// - curl が使える環境で動かす（GitHub Actions の ubuntu-latest を想定）
// - --origin は複数指定できる。省略時は本番だけ。切り戻し用の Pages と比べるときに足す
// - 1ページにつき「同じ URL を runs 回続けて取る」と「毎回違うクエリを付けて runs 回取る」の2通りを測る
//   - 同じ URL: 1回目は CDN のキャッシュが無いことがある。2回目以降は当たるはず
//   - クエリ付き: CDN のキャッシュを必ず外し、Worker（または Pages Functions）が描画する時間を見る
// - 出力: <out>/summary.json、<out>/summary.md（表）

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** 測るページ。Lighthouse の計測（measure-lighthouse.mjs）と同じ記事に、一覧と About を足す */
export const PAGES = [
  { path: '/', label: 'トップ' },
  { path: '/blogs/page/1', label: '記事一覧' },
  { path: '/blogs/claude-code-per-project-account-config-dir', label: '複数アカウント記事' },
  { path: '/blogs/terminal-multiplexer-for-coding-agents', label: 'ターミナル比較記事' },
  { path: '/blogs/herdr-mobile-tailscale-ssh', label: 'herdr 記事' },
  { path: '/about', label: 'About' },
];

// ブラウザと同じく圧縮を受け取る。圧縮の有無で転送時間が変わるため
const ACCEPT_ENCODING = 'br, gzip';
const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 kt-tech-measure';

function parseArgs(argv) {
  const args = { runs: 5, out: 'ttfb-measure', origins: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--runs') args.runs = Number(argv[(i += 1)]);
    else if (a === '--out') args.out = argv[(i += 1)];
    else if (a === '--origin') args.origins.push(argv[(i += 1)].replace(/\/$/, ''));
  }
  if (!Number.isInteger(args.runs) || args.runs < 2) throw new Error('--runs は 2 以上の整数');
  if (args.origins.length === 0) args.origins.push('https://kt-tech.blog');
  return args;
}

function median(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** curl で1回取る。毎回新しい接続にして、DNS・TCP・TLS の時間も含めて測る */
function fetchOnce(url) {
  const marker = '__CURL_TIMING__';
  const res = spawnSync(
    'curl',
    [
      '-s',
      '-o',
      '/dev/null',
      '-D',
      '-',
      '--max-time',
      '30',
      '-H',
      `Accept-Encoding: ${ACCEPT_ENCODING}`,
      '-H',
      'Accept: text/html,application/xhtml+xml',
      '-A',
      USER_AGENT,
      '-w',
      `${marker}%{http_code} %{time_namelookup} %{time_connect} %{time_appconnect} %{time_starttransfer} %{time_total} %{size_download}`,
      url,
    ],
    { encoding: 'utf8', timeout: 40_000 }
  );
  const out = res.stdout ?? '';
  const idx = out.lastIndexOf(marker);
  if (idx < 0) return { ok: false, error: (res.stderr || 'no output').trim() };
  const [code, dns, connect, tls, ttfb, total, size] = out.slice(idx + marker.length).trim().split(/\s+/);
  const headerText = out.slice(0, idx);
  // リダイレクトはたどらないので、ヘッダーは1組だけ
  const headers = {};
  for (const line of headerText.split(/\r?\n/)) {
    const m = line.match(/^([\w-]+):\s*(.*)$/);
    if (m) headers[m[1].toLowerCase()] = m[2].trim();
  }
  const ms = (s) => Math.round(Number(s) * 1000);
  return {
    ok: true,
    status: Number(code),
    dnsMs: ms(dns),
    connectMs: ms(connect),
    tlsMs: ms(tls),
    ttfbMs: ms(ttfb),
    // TLS が終わってから最初のバイトが来るまで。サーバー側の待ち時間に一番近い値
    waitMs: ms(ttfb) - ms(tls),
    totalMs: ms(total),
    bytes: Number(size),
    cacheStatus: headers['cf-cache-status'] ?? null,
    age: headers.age ?? null,
    cacheControl: headers['cache-control'] ?? null,
    encoding: headers['content-encoding'] ?? null,
    colo: (headers['cf-ray'] ?? '').split('-')[1] ?? null,
    server: headers.server ?? null,
    serverTiming: headers['server-timing'] ?? null,
  };
}

function summarize(samples) {
  const ok = samples.filter((s) => s.ok && s.status === 200);
  const statuses = [...new Set(samples.map((s) => (s.ok ? s.status : 'ERR')))];
  const cache = {};
  for (const s of ok) cache[s.cacheStatus ?? 'なし'] = (cache[s.cacheStatus ?? 'なし'] ?? 0) + 1;
  return {
    count: samples.length,
    okCount: ok.length,
    statuses,
    ttfbMedianMs: median(ok.map((s) => s.ttfbMs)),
    waitMedianMs: median(ok.map((s) => s.waitMs)),
    waitMinMs: ok.length ? Math.min(...ok.map((s) => s.waitMs)) : null,
    waitMaxMs: ok.length ? Math.max(...ok.map((s) => s.waitMs)) : null,
    cache,
  };
}

function fmtMs(v) {
  return v == null ? '–' : `${Math.round(v)}ms`;
}

function fmtCache(cache) {
  const entries = Object.entries(cache);
  return entries.length ? entries.map(([k, n]) => `${k}×${n}`).join(' ') : '–';
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  mkdirSync(args.out, { recursive: true });

  const results = {};
  for (const origin of args.origins) {
    for (const page of PAGES) {
      const url = `${origin}${page.path}`;
      console.log(`::group::${url}`);
      // 同じ URL を続けて取る。1回目と2回目以降で分けて見る
      const repeat = [];
      for (let i = 0; i < args.runs; i += 1) {
        const s = fetchOnce(url);
        repeat.push(s);
        console.log(JSON.stringify({ kind: 'repeat', i, url, ...s }));
      }
      // 毎回違うクエリでキャッシュを外す（描画にかかる時間）
      const bust = [];
      for (let i = 0; i < args.runs; i += 1) {
        const sep = page.path.includes('?') ? '&' : '?';
        const s = fetchOnce(`${url}${sep}_measure=${Date.now()}${i}`);
        bust.push(s);
        console.log(JSON.stringify({ kind: 'bust', i, url, ...s }));
      }
      console.log('::endgroup::');
      const first = repeat[0];
      results[`${origin}|${page.path}`] = {
        origin,
        path: page.path,
        label: page.label,
        first: first?.ok ? { ttfbMs: first.ttfbMs, waitMs: first.waitMs, cacheStatus: first.cacheStatus, status: first.status } : null,
        warm: summarize(repeat.slice(1)),
        bust: summarize(bust),
        cacheControl: repeat.find((s) => s.ok)?.cacheControl ?? null,
        encoding: repeat.find((s) => s.ok)?.encoding ?? null,
        bytes: repeat.find((s) => s.ok)?.bytes ?? null,
        colo: repeat.find((s) => s.ok)?.colo ?? null,
        server: repeat.find((s) => s.ok)?.server ?? null,
        samples: { repeat, bust },
      };
    }
  }

  const summary = { measuredAt: new Date().toISOString(), commit: process.env.GITHUB_SHA ?? null, runs: args.runs, results };
  writeFileSync(join(args.out, 'summary.json'), JSON.stringify(summary, null, 2));

  const jst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 16);
  const lines = [];
  lines.push(`## TTFB ${jst} JST`);
  lines.push('');
  lines.push(
    `GitHub Actions から HTML を取った時間です。「待ち」は TLS の接続が終わってから最初のバイトが届くまでで、サーバー側の処理時間に近い値です。` +
      `「2回目以降」は同じ URL を続けて ${args.runs - 1} 回取った中央値、「キャッシュなし」は毎回違うクエリを付けて CDN のキャッシュを外した ${args.runs} 回の中央値です。`
  );
  for (const origin of args.origins) {
    const host = new URL(origin).host;
    const anyResult = Object.values(results).find((r) => r.origin === origin && r.colo);
    lines.push('');
    lines.push(`### ${host}（拠点 ${anyResult?.colo ?? '不明'}）`);
    lines.push('');
    lines.push('| ページ | 1回目の待ち | 2回目以降の待ち | キャッシュなしの待ち（最小〜最大） | cf-cache-status | Cache-Control |');
    lines.push('|---|---|---|---|---|---|');
    for (const page of PAGES) {
      const r = results[`${origin}|${page.path}`];
      const firstCell = r.first ? `${fmtMs(r.first.waitMs)}（${r.first.cacheStatus ?? 'なし'}）` : '取得失敗';
      const bustCell = `${fmtMs(r.bust.waitMedianMs)}（${fmtMs(r.bust.waitMinMs)}〜${fmtMs(r.bust.waitMaxMs)}）`;
      lines.push(
        `| ${page.label} | ${firstCell} | ${fmtMs(r.warm.waitMedianMs)} | ${bustCell} | ${fmtCache(r.warm.cache)} | \`${r.cacheControl ?? 'なし'}\` |`
      );
    }
  }
  writeFileSync(join(args.out, 'summary.md'), `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
}

main();
