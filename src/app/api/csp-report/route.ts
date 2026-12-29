export const dynamic = 'force-dynamic';

/**
 * CSP の違反を受け取って Worker のログに出す（#573）。
 *
 * next.config.js の CSP に `report-uri /api/csp-report` と `report-to csp` を付けている。
 * ブラウザは違反のたびにここへ POST するので、Cloudflare の Workers Logs
 * （または `npx wrangler tail`）で「どのページで・何が止まったか」を
 * 見られる。CSP は強制しているので、正しい読み込みが止まっていたら next.config.js の許可に足す。
 * ブラウザの拡張機能が起こした違反（sourceFile が moz-extension など）も届くが、許可は要らない。
 *
 * 保存はしない。ログに出すのは違反の中身（ページ・ディレクティブ・止まったURL）だけで、
 * IP や User-Agent は出さない。
 *
 * 受け取る形式は2つ。
 * - report-uri: `application/csp-report`、本体は `{ "csp-report": {...} }`
 * - report-to（Reporting API）: `application/reports+json`、本体は `[{ type: "csp-violation", body: {...} }]`
 */

/** 1回の報告の上限。普通の報告は1〜2KB。大きすぎるものは読まずに捨てる */
const MAX_BODY_BYTES = 16 * 1024;
/** 1回の POST からログに出す件数の上限（report-to はまとめて送ってくる） */
const MAX_REPORTS = 20;
/** ログに出す文字列の長さの上限 */
const MAX_FIELD_LENGTH = 300;

type Violation = {
  documentURL?: string;
  effectiveDirective?: string;
  blockedURL?: string;
  sourceFile?: string;
  lineNumber?: number;
  disposition?: string;
};

const noContent = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value.slice(0, MAX_FIELD_LENGTH) : undefined;

const num = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** report-uri 形式（ハイフン区切りのキー） */
function fromLegacy(report: any): Violation {
  return {
    documentURL: str(report?.['document-uri']),
    effectiveDirective: str(report?.['effective-directive'] ?? report?.['violated-directive']),
    blockedURL: str(report?.['blocked-uri']),
    sourceFile: str(report?.['source-file']),
    lineNumber: num(report?.['line-number']),
    disposition: str(report?.disposition),
  };
}

/** Reporting API 形式（キャメルケースのキー） */
function fromReportingApi(body: any): Violation {
  return {
    documentURL: str(body?.documentURL),
    effectiveDirective: str(body?.effectiveDirective),
    blockedURL: str(body?.blockedURL),
    sourceFile: str(body?.sourceFile),
    lineNumber: num(body?.lineNumber),
    disposition: str(body?.disposition),
  };
}

function parseReports(payload: unknown): Violation[] {
  if (Array.isArray(payload)) {
    return payload
      .filter((r) => r?.type === 'csp-violation')
      .slice(0, MAX_REPORTS)
      .map((r) => fromReportingApi(r?.body));
  }
  if (payload && typeof payload === 'object' && 'csp-report' in payload) {
    return [fromLegacy((payload as Record<string, unknown>)['csp-report'])];
  }
  return [];
}

export async function POST(request: Request) {
  // 申告された長さが大きすぎるものは読まない（申告が無いものは読んでから長さを見る）
  const length = Number(request.headers.get('Content-Length') ?? '0');
  if (length > MAX_BODY_BYTES) return noContent();

  let payload: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return noContent();
    payload = JSON.parse(text);
  } catch {
    return noContent();
  }

  for (const violation of parseReports(payload)) {
    // 自サイトのページで起きた違反だけを出す。外から適当な内容を送られても、ログが埋まりにくくする
    if (process.env.SITE_URL && violation.documentURL && !violation.documentURL.startsWith(process.env.SITE_URL)) {
      continue;
    }
    console.warn(`[csp-report] ${JSON.stringify(violation)}`);
  }
  // ブラウザは応答を見ないので、何があっても 204 を返す
  return noContent();
}
