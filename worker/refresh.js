// Notion で直した記事の古いページを、キャッシュから消す（#777）。
//
// ページのキャッシュ（Workers Caching）は、5分より古くなったページもすぐ返し、裏で描き直す（#768）。
// 描き直しは誰かがページを開いたときに始まるので、Notion で直しただけでは、次に開いた人に
// 直す前のページが出る。そこで wrangler.jsonc の Cron Trigger が15分ごとにここを呼び、
// 最近編集された記事のページだけを全拠点のキャッシュから消す。
//
// R2 に置いたページ（#787。pageStore.js）も、キャッシュより先に描き直して入れ替える。
// キャッシュだけを消すと、次の人に R2 の古いページが出てしまう。
//
// 編集の直後には消さない。Notion から取った本文を libs/notionCache.ts が拠点ごとに最大15分持つので、
// 早く消すと、古い本文で描き直したページがまたキャッシュに載る。

import { pageInfo, pageKey, rebuildPage } from './pageStore.js';

/**
 * 編集からこの時間がたつまで待つ。libs/notionCache.ts の DETAIL_FRESH_MS（15分）より長くすること。
 * Notion の last_edited_time は秒を切り捨てるので、その1分も足しておく
 */
export const SETTLE_MS = 17 * 60 * 1000;
/**
 * さかのぼって見る長さ。15分ごとの実行で、同じ編集を2〜3回見る。
 * 描き直しのときに Notion が 429 を返すと古い本文が使われることがあり、1回では足りない。
 * 定期実行が1回抜けても拾える
 */
export const LOOKBACK_MS = 60 * 60 * 1000;
/** OGP 画像の一覧（scripts/generate-og-images.mjs が書く） */
const OG_MANIFEST_URL = 'https://img.kt-tech.blog/images/og/manifest.json';
/** 画像ができてから待つ時間。src/lib/ogManifest.ts が一覧を持つ時間（5分）より長くすること */
export const OG_SETTLE_MS = 6 * 60 * 1000;
/** 1回の purge に渡せるパスの数 */
const PURGE_BATCH = 100;
/** 1回の実行で消す上限（100件 × 5回/分が purge の制限）。まとめて書き換えた日は、次の実行が続きを消す */
const MAX_BATCHES = 4;
/**
 * 1回の実行で描き直す記事の数。1時間より短い間隔の定期実行は、CPU 時間が30秒までに限られる。
 * 超えた分は R2 から消し、次の実行か、次に開いた人の表示で作り直す
 */
export const MAX_REBUILDS = 10;
const ORIGIN = 'https://kt-tech.blog';

/**
 * 編集されたページを Notion に聞く。
 * 公開をやめた記事も消したいので、Status では絞らない。下書きのパスを消しても害はない。
 * `notBefore` より前に描いたページは、古い本文を使っているかもしれない
 */
export async function editedArticles({ now, notionKey, databaseId, fetchImpl = fetch }) {
  const since = new Date(now - LOOKBACK_MS).toISOString();
  const until = now - SETTLE_MS;
  const articles = [];
  let cursor;
  do {
    const response = await fetchImpl(`https://api.notion.com/v1/databases/${databaseId}/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${notionKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        page_size: 100,
        filter: { timestamp: 'last_edited_time', last_edited_time: { on_or_after: since } },
        sorts: [{ timestamp: 'last_edited_time', direction: 'ascending' }],
        ...(cursor ? { start_cursor: cursor } : {}),
      }),
    });
    if (!response.ok) throw new Error(`Notion API ${response.status}`);
    const data = await response.json();
    for (const page of data.results) {
      const editedAt = Date.parse(page.last_edited_time);
      if (editedAt > until) continue;
      articles.push({
        slugs: slugsOf(page),
        published: page.properties?.Status?.select?.name === 'Published' && page.archived !== true,
        edited: page.last_edited_time,
        notBefore: editedAt + SETTLE_MS,
      });
    }
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);
  return articles;
}

/**
 * タイトル入りの OGP 画像が最近できた記事（#791）。
 * 公開してすぐのページは og:image がアイキャッチのままキャッシュに載っているので、描き直させる
 */
export async function articlesWithNewOgImage({ now, fetchImpl = fetch }) {
  const response = await fetchImpl(OG_MANIFEST_URL);
  if (!response.ok) throw new Error(`OGP 画像の一覧 ${response.status}`);
  return Object.values(await response.json())
    .filter(({ slug, createdAt }) => {
      const age = now - Date.parse(createdAt);
      return slug && age >= OG_SETTLE_MS && age <= LOOKBACK_MS;
    })
    .map(({ slug, createdAt }) => ({
      slugs: [encodeURIComponent(slug)],
      published: true,
      edited: '',
      notBefore: Date.parse(createdAt) + OG_SETTLE_MS,
    }));
}

/**
 * 記事の URL に入る Slug。Slug が無い記事はページ ID を使う（libs/notion.ts と同じ）。
 * 「/blogs/」だけを消すと記事が全部消えるので、空の Slug は使わない
 */
function slugsOf(page) {
  const slug = (page.properties?.Slug?.rich_text ?? []).map((text) => text.plain_text ?? '').join('').trim();
  return (slug ? [slug] : [page.id, page.id.replace(/-/g, '')]).map(encodeURIComponent);
}

/**
 * R2 に置いたページを、直したあとの内容に入れ替える（#787）。
 * もう入れ替わっている記事は描かない。1本の失敗で、ほかの記事やキャッシュの消去を止めない
 */
export async function syncStoredPages(env, articles, render) {
  const result = { rebuilt: [], removed: [], failed: [] };
  for (const { slugs, published, edited, notBefore } of articles) {
    const [slug] = slugs;
    try {
      const stored = await pageInfo(env, slug);
      if (stored && published && stored.renderedAt >= notBefore && stored.edited >= edited) continue;
      if (!published || result.rebuilt.length + result.failed.length >= MAX_REBUILDS) {
        if (!stored) continue;
        await env.PAGES.delete(pageKey(slug));
        result.removed.push(slug);
        continue;
      }
      const page = await rebuildPage(env, slug, ORIGIN, render);
      // Notion が 429 を返して古い本文で描いたときは、次の実行でやり直す
      if (page.edited && page.edited >= edited) result.rebuilt.push(slug);
      else result.failed.push(`${slug}(${page.status})`);
    } catch (error) {
      console.warn(`[refresh] ${slug} を描き直せない: ${error}`);
      result.failed.push(slug);
    }
  }
  return result;
}

export async function purgePaths(cache, paths) {
  for (let i = 0; i < Math.min(paths.length, PURGE_BATCH * MAX_BATCHES); i += PURGE_BATCH) {
    const result = await cache.purge({ pathPrefixes: paths.slice(i, i + PURGE_BATCH) });
    if (!result.success) throw new Error(`purge に失敗: ${JSON.stringify(result.errors)}`);
  }
}

/**
 * Cron Trigger の本体。結果は Workers Logs に1行で残す。`render` は index.js の描画。
 * `cache` は purge() を持つもの。scheduled の ctx.cache を渡しても消えない（index.js の purge）
 */
export async function refreshEditedArticles(controller, env, cache, render) {
  const now = controller.scheduledTime;
  const [edited, withNewImage] = await Promise.all([
    editedArticles({ now, notionKey: env.NOTION_API_KEY, databaseId: env.NOTION_DATABASE_ID }),
    // 画像の一覧が読めなくても、直した記事は入れ替える
    articlesWithNewOgImage({ now }).catch((error) => {
      console.warn(`[refresh] ${error.message}`);
      return [];
    }),
  ]);
  const articles = [...edited, ...withNewImage];
  if (!articles.length) {
    console.log('[refresh] 消すページなし');
    return;
  }
  const { rebuilt, removed, failed } = env.PAGES
    ? await syncStoredPages(env, articles, render)
    : { rebuilt: [], removed: [], failed: [] };
  const paths = [...new Set(articles.flatMap(({ slugs }) => slugs.map((slug) => `/blogs/${slug}`)))];
  await purgePaths(cache, paths);
  const list = (name, slugs) => (slugs.length ? ` / ${name}: ${slugs.join(' ')}` : '');
  console.log(
    `[refresh] キャッシュから消した: ${paths.join(' ')}` +
      list('描き直した', rebuilt) + list('R2 から消した', removed) + list('描き直しに失敗', failed)
  );
}
