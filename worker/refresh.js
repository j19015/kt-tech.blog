// Notion で直した記事の古いページを、キャッシュから消す（#777）。
//
// ページのキャッシュ（Workers Caching）は、5分より古くなったページもすぐ返し、裏で描き直す（#768）。
// 描き直しは誰かがページを開いたときに始まるので、Notion で直しただけでは、次に開いた人に
// 直す前のページが出る。そこで wrangler.jsonc の Cron Trigger が15分ごとにここを呼び、
// 最近編集された記事のページだけを全拠点のキャッシュから消す。
//
// 編集の直後には消さない。Notion から取った本文を libs/notionCache.ts が拠点ごとに最大15分持つので、
// 早く消すと、古い本文で描き直したページがまたキャッシュに載る。

/** 編集からこの時間がたつまで待つ。libs/notionCache.ts の DETAIL_FRESH_MS（15分）より長くすること */
export const SETTLE_MS = 16 * 60 * 1000;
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
 * 編集されたページを Notion に聞き、記事のパスを返す。
 * 公開をやめた記事も消したいので、Status では絞らない。下書きのパスを消しても害はない
 */
export async function editedPaths({ now, notionKey, databaseId, fetchImpl = fetch }) {
  const since = new Date(now - LOOKBACK_MS).toISOString();
  const until = now - SETTLE_MS;
  const paths = new Set();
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
      if (Date.parse(page.last_edited_time) > until) continue;
      for (const path of pathsOf(page)) paths.add(path);
    }
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);
  return [...paths];
}

/**
 * タイトル入りの OGP 画像が最近できた記事のパス（#791）。
 * 公開してすぐのページは og:image がアイキャッチのままキャッシュに載っているので、描き直させる
 */
export async function pathsWithNewOgImage({ now, fetchImpl = fetch }) {
  const response = await fetchImpl(OG_MANIFEST_URL);
  if (!response.ok) throw new Error(`OGP 画像の一覧 ${response.status}`);
  return Object.values(await response.json())
    .filter(({ slug, createdAt }) => {
      const age = now - Date.parse(createdAt);
      return slug && age >= OG_SETTLE_MS && age <= LOOKBACK_MS;
    })
    .map(({ slug }) => `/blogs/${encodeURIComponent(slug)}`);
}

/**
 * 記事のパス。Slug が無い記事はページ ID を使う（libs/notion.ts と同じ）。
 * 「/blogs/」だけを返すと記事が全部消えるので、空の Slug は使わない
 */
function pathsOf(page) {
  const slug = (page.properties?.Slug?.rich_text ?? []).map((text) => text.plain_text ?? '').join('').trim();
  const ids = slug ? [slug] : [page.id, page.id.replace(/-/g, '')];
  return ids.map((id) => `/blogs/${encodeURIComponent(id)}`);
}

export async function purgePaths(cache, paths) {
  for (let i = 0; i < Math.min(paths.length, PURGE_BATCH * MAX_BATCHES); i += PURGE_BATCH) {
    const result = await cache.purge({ pathPrefixes: paths.slice(i, i + PURGE_BATCH) });
    if (!result.success) throw new Error(`purge に失敗: ${JSON.stringify(result.errors)}`);
  }
}

/**
 * Cron Trigger の本体。結果は Workers Logs に1行で残す。
 * `cache` は purge() を持つもの。scheduled の ctx.cache を渡しても消えない（index.js の purge）
 */
export async function refreshEditedArticles(controller, env, cache) {
  const now = controller.scheduledTime;
  const [edited, withNewImage] = await Promise.all([
    editedPaths({ now, notionKey: env.NOTION_API_KEY, databaseId: env.NOTION_DATABASE_ID }),
    // 画像の一覧が読めなくても、直した記事は消す
    pathsWithNewOgImage({ now }).catch((error) => {
      console.warn(`[refresh] ${error.message}`);
      return [];
    }),
  ]);
  const paths = [...new Set([...edited, ...withNewImage])];
  if (paths.length) await purgePaths(cache, paths);
  console.log(`[refresh] ${paths.length ? `キャッシュから消した: ${paths.join(' ')}` : '消すページなし'}`);
}
