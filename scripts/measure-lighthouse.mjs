// 本番の表示速度などを Lighthouse で測り、前回の計測と比べた表を作るスクリプト（#621）。
//
// 1回だけの計測は LCP が数秒ぶれる（PR Check の Lighthouse は 1 回計測で、トップの LCP が
// 同じ日に 6.2〜8.6 秒の幅で出ていた）。なので URL × 端末ごとに複数回測って中央値を使う。
//
//   node scripts/measure-lighthouse.mjs [--runs 3] [--out lighthouse-measure] [--previous prev.json]
//
// - Chrome と `npx lighthouse` が使える環境で動かす（GitHub Actions の ubuntu-latest を想定）
// - 出力: <out>/summary.json（中央値）、<out>/summary.md（表）、<out>/screens/*.jpg（最終画面）
// - --previous に前回の summary.json を渡すと、表に前回比を付ける

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const SITE = 'https://kt-tech.blog';

/** 測るページ。増やすときは理由も書く */
export const PAGES = [
  { path: '/', label: 'トップ', why: 'モバイルの LCP（#590 #616）' },
  {
    path: '/blogs/claude-code-per-project-account-config-dir',
    label: '複数アカウント記事',
    why: '表示回数1位。SEO タイトル（#610 #612）',
  },
  {
    path: '/blogs/terminal-multiplexer-for-coding-agents',
    label: 'ターミナル比較記事',
    why: 'クリック1位（#589）',
  },
  {
    path: '/blogs/herdr-mobile-tailscale-ssh',
    label: 'herdr 記事',
    why: '12/1 の PSI 基準。コードブロックの強制リフロー（#618）・CSS（#619）',
  },
];

const FORM_FACTORS = ['mobile', 'desktop'];

/** 表に出す指標。key は summary.json のキー */
const METRICS = [
  { key: 'performance', label: 'Perf', unit: 'score', better: 'higher' },
  { key: 'lcp', label: 'LCP', unit: 'ms', better: 'lower' },
  { key: 'fcp', label: 'FCP', unit: 'ms', better: 'lower' },
  { key: 'tbt', label: 'TBT', unit: 'ms', better: 'lower' },
  { key: 'cls', label: 'CLS', unit: 'cls', better: 'lower' },
  { key: 'transferKiB', label: '転送量', unit: 'KiB', better: 'lower' },
  { key: 'accessibility', label: 'A11y', unit: 'score', better: 'higher' },
  { key: 'seo', label: 'SEO', unit: 'score', better: 'higher' },
];

function parseArgs(argv) {
  const args = { runs: 3, out: 'lighthouse-measure', previous: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--runs') args.runs = Number(argv[(i += 1)]);
    else if (a === '--out') args.out = argv[(i += 1)];
    else if (a === '--previous') args.previous = argv[(i += 1)];
  }
  if (!Number.isInteger(args.runs) || args.runs < 1) throw new Error('--runs は 1 以上の整数');
  return args;
}

function median(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

function runLighthouse(url, formFactor, outPath) {
  const args = [
    '-y',
    'lighthouse@12.6.1',
    url,
    '--output=json',
    `--output-path=${outPath}`,
    '--only-categories=performance,accessibility,best-practices,seo',
    '--chrome-flags=--headless=new --no-sandbox --disable-dev-shm-usage',
    '--quiet',
  ];
  if (formFactor === 'desktop') args.push('--preset=desktop');
  const res = spawnSync('npx', args, { stdio: ['ignore', 'inherit', 'inherit'], timeout: 180_000 });
  if (res.status !== 0 || !existsSync(outPath)) return null;
  return JSON.parse(readFileSync(outPath, 'utf8'));
}

function pick(lhr) {
  const a = lhr.audits;
  const score = (id) => (lhr.categories[id]?.score == null ? null : Math.round(lhr.categories[id].score * 100));
  return {
    performance: score('performance'),
    accessibility: score('accessibility'),
    bestPractices: score('best-practices'),
    seo: score('seo'),
    fcp: a['first-contentful-paint']?.numericValue ?? null,
    lcp: a['largest-contentful-paint']?.numericValue ?? null,
    tbt: a['total-blocking-time']?.numericValue ?? null,
    cls: a['cumulative-layout-shift']?.numericValue ?? null,
    si: a['speed-index']?.numericValue ?? null,
    transferKiB: a['total-byte-weight']?.numericValue == null ? null : a['total-byte-weight'].numericValue / 1024,
    // 失敗した計測（エラーページを測ったなど）を見分けるため、最終 URL と LCP 要素も残す
    finalUrl: lhr.finalDisplayedUrl ?? lhr.finalUrl ?? null,
    lcpElement:
      a['largest-contentful-paint-element']?.details?.items?.[0]?.items?.[0]?.node?.nodeLabel ?? null,
    screenshot: a['final-screenshot']?.details?.data ?? null,
  };
}

function fmt(metric, value) {
  if (value == null) return '–';
  switch (metric.unit) {
    case 'ms':
      return `${(value / 1000).toFixed(1)}s`;
    case 'cls':
      return value.toFixed(3);
    case 'KiB':
      return `${Math.round(value)}`;
    default:
      return `${Math.round(value)}`;
  }
}

function delta(metric, now, prev) {
  if (now == null || prev == null) return '';
  const d = now - prev;
  // 計測のぶれより小さい差は「変わらず」とみなす
  const noise = { ms: 300, score: 3, cls: 0.02, KiB: 20 }[metric.unit] ?? 0;
  if (Math.abs(d) < noise) return '';
  const improved = metric.better === 'lower' ? d < 0 : d > 0;
  const sign = d > 0 ? '+' : '−';
  const abs = Math.abs(d);
  const text =
    metric.unit === 'ms'
      ? `${sign}${(abs / 1000).toFixed(1)}s`
      : metric.unit === 'cls'
        ? `${sign}${abs.toFixed(3)}`
        : `${sign}${Math.round(abs)}`;
  return ` (${improved ? '▲' : '▼'}${text})`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  mkdirSync(join(args.out, 'raw'), { recursive: true });
  mkdirSync(join(args.out, 'screens'), { recursive: true });

  const previous = args.previous && existsSync(args.previous) ? JSON.parse(readFileSync(args.previous, 'utf8')) : null;

  const results = {};
  for (const page of PAGES) {
    for (const ff of FORM_FACTORS) {
      const runs = [];
      for (let i = 0; i < args.runs; i += 1) {
        const slug = `${page.path.replace(/\W+/g, '_') || 'top'}-${ff}-${i + 1}`;
        console.log(`::group::${ff} ${page.path} (${i + 1}/${args.runs})`);
        const lhr = runLighthouse(`${SITE}${page.path}`, ff, join(args.out, 'raw', `${slug}.json`));
        console.log('::endgroup::');
        if (lhr) runs.push(pick(lhr));
      }
      const key = `${page.path}|${ff}`;
      const agg = { runs: runs.length };
      for (const m of ['performance', 'accessibility', 'bestPractices', 'seo', 'fcp', 'lcp', 'tbt', 'cls', 'si', 'transferKiB']) {
        agg[m] = median(runs.map((r) => r[m]));
      }
      // 中央値に一番近い LCP の回の最終画面と LCP 要素を残す（見た目の比較用）
      const rep = runs.slice().sort((x, y) => Math.abs((x.lcp ?? 0) - agg.lcp) - Math.abs((y.lcp ?? 0) - agg.lcp))[0];
      agg.lcpElement = rep?.lcpElement ?? null;
      agg.finalUrl = rep?.finalUrl ?? null;
      if (rep?.screenshot) {
        const b64 = rep.screenshot.replace(/^data:image\/\w+;base64,/, '');
        writeFileSync(join(args.out, 'screens', `${page.path.replace(/\W+/g, '_') || 'top'}-${ff}.jpg`), Buffer.from(b64, 'base64'));
      }
      results[key] = agg;
    }
  }

  const summary = {
    measuredAt: new Date().toISOString(),
    commit: process.env.GITHUB_SHA ?? null,
    runsPerPage: args.runs,
    lighthouse: '12.6.1',
    results,
  };
  writeFileSync(join(args.out, 'summary.json'), JSON.stringify(summary, null, 2));

  const jst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 16);
  const lines = [];
  lines.push(`## 計測 ${jst} JST`);
  lines.push('');
  lines.push(
    `Lighthouse 12.6.1、各 ${args.runs} 回の中央値（GitHub Actions から本番を測定）。` +
      (previous ? `カッコは前回（${previous.measuredAt.slice(0, 10)}）比で、▲が改善・▼が悪化。ぶれの範囲内の差は省略。` : ''),
  );
  for (const ff of FORM_FACTORS) {
    lines.push('');
    lines.push(`### ${ff === 'mobile' ? 'モバイル' : 'PC'}`);
    lines.push('');
    lines.push(`| ページ | ${METRICS.map((m) => m.label + (m.unit === 'KiB' ? '(KiB)' : '')).join(' | ')} |`);
    lines.push(`|---|${METRICS.map(() => '---').join('|')}|`);
    for (const page of PAGES) {
      const now = results[`${page.path}|${ff}`];
      const prev = previous?.results?.[`${page.path}|${ff}`];
      const cells = METRICS.map((m) => `${fmt(m, now?.[m.key])}${delta(m, now?.[m.key], prev?.[m.key])}`);
      lines.push(`| ${page.label}${now?.runs < args.runs ? `（${now.runs}/${args.runs}回成功）` : ''} | ${cells.join(' | ')} |`);
    }
  }
  lines.push('');
  lines.push('<details><summary>測ったページと LCP 要素</summary>');
  lines.push('');
  for (const page of PAGES) {
    const m = results[`${page.path}|mobile`];
    lines.push(`- ${page.label} \`${page.path}\`: ${page.why}。モバイルの LCP 要素: ${m?.lcpElement ?? '不明'}`);
  }
  lines.push('');
  lines.push('</details>');
  writeFileSync(join(args.out, 'summary.md'), `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
}

main();
