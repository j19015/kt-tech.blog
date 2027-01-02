// 完成した記事ページを R2 に置き、キャッシュに無いときにすぐ返す（#787）。
//
// ページのキャッシュ（Workers Caching）は拠点ごとに分かれ、しばらく読まれていない記事は日本の近くに残っていない。
// そのときは Worker がページを描く。Notion を3〜20回順番に読むので、読者を2〜4.5秒待たせていた。
// R2 はどの拠点からも同じものが読めるので、一度描いたページを置いておけば、描き直しを待たせずに済む。
//
// 流れは次のとおり。
// 1. キャッシュに無い（または裏で描き直す）とき、まず R2 のページを返す
// 2. 返したページが古ければ、返したあとで描き直して R2 に置く
// 3. R2 に無い記事だけ、今までどおり描き終わるのを待つ
//
// Notion で直した記事は、refresh.js が15分ごとに描き直して R2 とキャッシュの両方を入れ替える。

import { PAGE_REVISION } from './revision.js';

/** ページの応答に付ける Cache-Tag。deployed.js がこのタグで、ページのキャッシュだけを消す（#818） */
export const PAGE_TAG = 'page';
/** R2 での記事ページの置き場所 */
export const PAGE_PREFIX = 'blogs/';
/** これより古いページは、返したあとで描き直す。関連記事や新着の欄が、ほかの記事の公開に追いつくまでの時間になる */
export const REBUILD_AFTER_MS = 60 * 60 * 1000;
/**
 * これより古いページは返さない。ページが読む /_next/static/ のファイルは、配信をやめてから30日で消える
 * （scripts/retain-static-assets.mjs）ので、それより短くすること
 */
export const MAX_AGE_MS = 28 * 24 * 60 * 60 * 1000;
/** R2 の customMetadata は合わせて 8KB まで */
const MAX_HEADERS_LENGTH = 7000;

/** 広告や SNS が URL に足すだけで、ページの中身が変わらないクエリ */
const TRACKING_PARAM = /^(?:utm_[a-z_]+|fbclid|gclid|gbraid|wbraid|msclkid|yclid|igshid|twclid|_gl)$/;
/** Next.js のページ移動や先読み。HTML ではなく RSC の応答を返すので、R2 のページは使えない */
const RSC_HEADERS = ['RSC', 'Next-Router-Prefetch', 'Next-Router-State-Tree', 'Next-Router-Segment-Prefetch', 'Next-Action'];
/** Notion のページ ID。記事に Slug があると Slug の URL へ転送されるので、置かない */
const NOTION_ID = /^[0-9a-f]{8}-?(?:[0-9a-f]{4}-?){3}[0-9a-f]{12}$/i;
/** 応答ごとに決まるもの。R2 には残さない */
const DROP_HEADERS = new Set(['content-length', 'content-encoding', 'transfer-encoding', 'connection', 'date']);

/**
 * R2 のページを使える記事の URL なら、その Slug を返す（URL エンコードされたまま）。
 * `?check=1` のように知らないクエリが付いた URL は対象にしない。いまの Worker に描かせて確かめるのに使う
 */
export function articleSlug(request) {
  if (request.method !== 'GET' || RSC_HEADERS.some((name) => request.headers.has(name))) return undefined;
  const url = new URL(request.url);
  if ([...url.searchParams.keys()].some((name) => !TRACKING_PARAM.test(name))) return undefined;
  const slug = url.pathname.match(/^\/blogs\/([^/]+)$/)?.[1];
  return slug && !NOTION_ID.test(slug) ? slug : undefined;
}

export const pageKey = (slug) => PAGE_PREFIX + slug;

/** デプロイごとに変わる ID。違えば、前のビルドのページとみなして描き直す */
const versionOf = (env) => env.CF_VERSION_METADATA?.id ?? 'local';

/** R2 のページ。無い、古すぎる、読めないときは undefined（今までどおり描く） */
export async function readPage(env, slug, now = Date.now()) {
  try {
    const object = await env.PAGES.get(pageKey(slug));
    if (!object) return undefined;
    const { renderedAt, version, headers } = object.customMetadata;
    const age = now - Number(renderedAt);
    if (!(age < MAX_AGE_MS)) {
      await object.body.cancel();
      return undefined;
    }
    const outdated = age > REBUILD_AFTER_MS || version !== versionOf(env);
    const response = new Response(object.body, { headers: JSON.parse(headers) });
    response.headers.set('X-Page-Store', outdated ? 'stale' : 'hit');
    return { response, outdated };
  } catch (error) {
    console.warn(`[page-store] ${slug} を読めない: ${error}`);
    return undefined;
  }
}

/** 置いてあるページの情報だけを読む */
export async function pageInfo(env, slug) {
  const object = await env.PAGES.head(pageKey(slug));
  if (!object) return undefined;
  const { edited, renderedAt } = object.customMetadata;
  return { edited: edited ?? '', renderedAt: Number(renderedAt), etag: object.etag };
}

/** ページの元になった記事の、Notion での最終編集日時。記事ページの generateMetadata が head に出す */
export const editedOf = (html) => html.match(/<meta name="kt:edited" content="([^"]+)"/)?.[1];

/** R2 に置いてよい応答か。404・503 は index.js が別のステータスに直しているので、ここには来ない */
function isStorable(response) {
  return (
    response.status === 200 &&
    (response.headers.get('Content-Type') ?? '').includes('text/html') &&
    !response.headers.has('Set-Cookie') &&
    !/\b(?:private|no-store|no-cache)\b/.test(response.headers.get('Cache-Control') ?? '')
  );
}

/**
 * 描いたページを R2 に置く。置いたら、元になった記事の最終編集日時を返す。
 *
 * 置いてあるページより古い記事から描いたものは置かない。Notion から取った本文は libs/notionCache.ts が
 * 拠点ごとに最大15分持つので、直した記事を refresh.js が入れ替えた直後に、別の拠点が古い本文で描くことがある
 */
export async function savePage(env, slug, response, now = Date.now()) {
  if (!isStorable(response)) return undefined;
  const html = await response.text();
  const edited = editedOf(html);
  // 途中で切れたページや、記事ではないページは置かない
  if (!edited || !html.includes('</html>')) return undefined;

  const headers = JSON.stringify([...response.headers].filter(([name]) => !DROP_HEADERS.has(name)));
  if (headers.length > MAX_HEADERS_LENGTH) {
    console.warn(`[page-store] ${slug} のヘッダーが長すぎるので置かない（${headers.length}文字）`);
    return undefined;
  }
  const current = await pageInfo(env, slug);
  if (current && current.edited > edited) return undefined;
  const saved = await env.PAGES.put(pageKey(slug), html, {
    httpMetadata: { contentType: 'text/html; charset=utf-8' },
    customMetadata: { edited, renderedAt: String(now), version: versionOf(env), revision: PAGE_REVISION, headers },
    // 確かめてから書くまでの間に入れ替わっていたら、上書きしない
    ...(current ? { onlyIf: { etagMatches: current.etag } } : {}),
  });
  return saved ? edited : undefined;
}

/**
 * 記事を描いて R2 に置く。`render` は index.js の描画（404 と 503 を見分けたあとの応答を返す）。
 * 記事が無くなっていたら、R2 のページも消す。Notion から取れなかったとき（503）は、前のページを残す
 */
export async function rebuildPage(env, slug, origin, render) {
  const response = await render(new Request(`${origin}/blogs/${slug}`));
  const { status } = response;
  if (status === 200) return { status, edited: await savePage(env, slug, response) };
  await response.body?.cancel();
  if (status === 404 || status === 308) await env.PAGES.delete(pageKey(slug));
  return { status };
}
