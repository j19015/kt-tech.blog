// Worker の入口（#730）。OpenNext が作る .open-next/worker.js を包み、次の6つをする。
// 1. 「見つかりません」の応答を、ステータス 404・キャッシュ 60 秒にして返す
// 2. ページのキャッシュの期限を、古いページをすぐ返して裏で描き直す書き方に直す（#768。下の withCdnCacheControl）
// 3. 完成した記事ページを R2 に置き、キャッシュに無いときは描かずに返す（#787。pageStore.js）
// 4. 15分ごとの定期実行で、Notion で直した記事のページを入れ替える（#777。refresh.js）
// 5. 同じ定期実行で、デプロイで見た目が変わったら前のビルドのページを消す（#818。deployed.js）
// 6. 同じ定期実行で、新しい記事のタイトル入り OGP 画像を作る（#791。ogImages.js）
//
// next.config.js の Cache-Control（/blogs/:path* などは s-maxage=86400）は「見つかりません」の応答にも付く。
// 公開直後の記事を開くと、Worker の記事一覧のキャッシュ（最大5分）が古いので「見つかりません」になり、
// それが Workers Caching に1日残っていた。
//
// しかも記事ページの notFound() は、loading.tsx でストリームを始めたあとに呼ばれるので、ステータスが
// 200 のままになる（PR #732 のスモークテストで確認）。ステータスからは見分けられないので、
// not-found.tsx が head に出す <meta name="kt:status" content="404"> を探して見分ける。
// head を読むまで待つだけで、本文はそのままストリームで返す。
//
// 静的ファイル（assets）は Worker より前に配信されるので、ここは通らない。
// .open-next/worker.js はビルドで作られる。wrangler がこのファイルごと esbuild でまとめる。
// OpenNext の Durable Object（DOQueueHandler など）は使っていないので、re-export しない。
// 使うようにしたら、ここから export し直すこと。
import { WorkerEntrypoint } from 'cloudflare:workers';
import handler from '../.open-next/worker.js';
import { purgeOldBuild } from './deployed.js';
import { makeOgImages } from './ogImages.js';
import { articleSlug, PAGE_TAG, readPage, rebuildPage, savePage } from './pageStore.js';
import { refreshEditedArticles } from './refresh.js';

const NOT_FOUND_CACHE_CONTROL = 'public, s-maxage=60, max-age=0';
// ページが head に出す目印。404 は not-found.tsx、503 は記事ページの generateMetadata（Notion から取れなかったとき）
const STATUS_MARKER = /<meta name="kt:status" content="(404|503)"/;
const HEAD_END = '</head>';
// head がこれより長いことはないので、ここまで読んで見つからなければ普通のページとして返す
const MAX_SCAN_BYTES = 256 * 1024;

export default class extends WorkerEntrypoint {
  async fetch(request) {
    const { env, ctx } = this;
    const slug = env.PAGES ? articleSlug(request) : undefined;
    const startedAt = Date.now();
    // 読者を待たせた時間を Workers Logs で比べられるようにする（#787）
    const log = (state) => console.log(`[page-store] ${state} ${Date.now() - startedAt}ms ${slug}`);
    if (slug) {
      const page = await readPage(env, slug);
      if (page) {
        log(page.outdated ? 'stale' : 'hit');
        if (page.outdated) {
          ctx.waitUntil(
            rebuildPage(env, slug, new URL(request.url).origin, (req) => render(req, env, ctx)).catch((error) =>
              console.warn(`[page-store] ${slug} を描き直せない: ${error}`)
            )
          );
        }
        return withCdnCacheControl(page.response, page.outdated ? OUTDATED_FRESH_SECONDS : PAGE_FRESH_SECONDS);
      }
    }

    const response = await render(request, env, ctx);
    // クエリの付いた URL のページは置かない（Next.js が URL をページに書き込むことがあるため）
    if (!slug || new URL(request.url).search || response.status !== 200 || !response.body) {
      return withCdnCacheControl(response);
    }
    log('miss');
    const [body, copy] = response.body.tee();
    ctx.waitUntil(
      savePage(env, slug, new Response(copy, response)).catch((error) =>
        console.warn(`[page-store] ${slug} を置けない: ${error}`)
      )
    );
    const forReader = new Response(body, response);
    forReader.headers.set('X-Page-Store', 'miss');
    return withCdnCacheControl(forReader);
  }

  /**
   * ページのキャッシュを消す。scheduled の中で直接 ctx.cache.purge() を呼ぶと、成功と返るのに何も消えない
   * （2026-12-29 に本番と試験用の Worker で確認）。ctx.exports からこの関数を呼び直すと消える。
   * RPC なので、外からの HTTP では呼べない
   */
  async purge(options) {
    // `wrangler dev` では ctx.cache が無いことがある
    return this.ctx.cache ? this.ctx.cache.purge(options) : { success: true, errors: [] };
  }

  // ページのキャッシュは入口（entrypoint）ごとに分かれている。ページを返すのと同じ default に置くこと
  async scheduled(controller) {
    const { env, ctx } = this;
    const draw = (request) => render(request, env, ctx);
    try {
      await refreshEditedArticles(controller, env, ctx.exports.default, draw);
    } finally {
      await purgeOldBuild(env, ctx.exports.default, draw).catch((error) =>
        console.warn(`[deploy] 前のビルドのページを消せない: ${error}`)
      );
      // 画像を作れなくても、ページの入れ替えとページの表示には影響させない
      await makeOgImages(controller, env).catch((error) => console.warn(`[og] 画像を作れない: ${error}`));
    }
  }
}

/** ページを描く。「見つかりません」は 404、Notion から取れなかった記事は 503 にして返す */
async function render(request, env, ctx) {
  const response = await handler.fetch(request, env, ctx);
  if (response.status === 404) return notFound(response.body, response);
  if (!isStreamedHtml(response)) return response;

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const head = [];
  let text = '';
  let size = 0;
  let done = false;
  while (!STATUS_MARKER.test(text) && !text.includes(HEAD_END) && size < MAX_SCAN_BYTES) {
    const chunk = await reader.read();
    if (chunk.done) {
      done = true;
      break;
    }
    head.push(chunk.value);
    size += chunk.value.byteLength;
    text += decoder.decode(chunk.value, { stream: true });
  }

  // 読んだ分を先に流し、残りは元のストリームから続けて流す
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of head) controller.enqueue(chunk);
      if (done) controller.close();
    },
    async pull(controller) {
      const chunk = await reader.read();
      if (chunk.done) controller.close();
      else controller.enqueue(chunk.value);
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });

  const marker = STATUS_MARKER.exec(text)?.[1];
  if (marker === '404') return notFound(body, response);
  if (marker === '503') return unavailable(body, response);
  return new Response(body, response);
}

function isStreamedHtml(response) {
  if (response.status !== 200 || !response.body) return false;
  const encoding = response.headers.get('Content-Encoding');
  if (encoding && encoding !== 'identity') return false;
  return (response.headers.get('Content-Type') ?? '').includes('text/html');
}

function notFound(body, response) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', NOT_FOUND_CACHE_CONTROL);
  return new Response(body, { status: 404, statusText: 'Not Found', headers });
}

/**
 * Notion から記事を取れなかったときの応答。キャッシュに載せない。
 * 200 のまま返すと、裏での描き直しに失敗したときに、キャッシュにある正しい記事が
 * 「記事が見つかりません」+ noindex で上書きされる。5xx なら前の記事が残る（stale-if-error）
 */
function unavailable(body, response) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('Retry-After', '60');
  return new Response(body, { status: 503, statusText: 'Service Unavailable', headers });
}

// ------------------------------------------------ Workers Caching の期限（#768）

/** ページを「新しい」とみなす上限。過ぎたら古いページを返しながら裏で描き直す */
const PAGE_FRESH_SECONDS = 5 * 60;
/** R2 の古いページを返したとき（#787）。裏で描き直したページに、次の読者からすぐ入れ替わるように短くする */
const OUTDATED_FRESH_SECONDS = 10;
/**
 * 古いページを返してよい期間。
 * 前のビルドのページは前のビルドの /_next/static/ を読む。それを残しているのは配信終了から30日
 * （scripts/retain-static-assets.mjs）なので、30日より短くしておくこと
 */
const PAGE_STALE_SECONDS = 7 * 24 * 60 * 60;
/** ページ以外（OGP 画像など）の上限。デプロイでキャッシュが作り直されなくなったので、1年のものを残さない */
const OTHER_FRESH_SECONDS = 24 * 60 * 60;

/**
 * 応答の Cache-Control を、Workers Caching 向けのヘッダー Cloudflare-CDN-Cache-Control に書き直す。
 *
 * Workers Caching は s-maxage のある応答では stale-while-revalidate を使わない。期限が切れると
 * 描画が終わるまで読者を待たせる。max-age で書けば、古いページをすぐ返して裏で描き直す。
 * Cache-Control に max-age を書くとブラウザにも効くので、Cloudflare だけが読むヘッダーに分ける。
 *
 * このヘッダーは Cache-Control より優先される。エラーをキャッシュしないよう、
 * next.config.js ではなくここで、200 の応答にだけ付ける。
 */
function withCdnCacheControl(response, pageFresh = PAGE_FRESH_SECONDS) {
  if (response.status !== 200) return response;
  const cacheControl = response.headers.get('Cache-Control') ?? '';
  if (/\b(?:private|no-store|no-cache)\b/.test(cacheControl)) return response;
  const seconds = (name) => {
    const match = cacheControl.match(new RegExp(`(?:^|[\\s,])${name}=(\\d+)`));
    return match ? Number(match[1]) : undefined;
  };
  const shared = seconds('s-maxage') ?? seconds('max-age');
  if (!shared) return response;

  const contentType = response.headers.get('Content-Type') ?? '';
  const isPage = contentType.includes('text/html') || contentType.includes('text/x-component');
  const fresh = Math.min(shared, isPage ? pageFresh : OTHER_FRESH_SECONDS);
  const stale = isPage ? PAGE_STALE_SECONDS : seconds('stale-while-revalidate');
  // 直すところのない応答（「参考になった」の件数など、短い s-maxage だけのもの）は触らない
  if (fresh === shared && !stale) return response;

  const headers = new Headers(response.headers);
  headers.set(
    'Cloudflare-CDN-Cache-Control',
    `public, max-age=${fresh}${stale ? `, stale-while-revalidate=${stale}` : ''}`
  );
  if (isPage) headers.set('Cache-Tag', PAGE_TAG);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
