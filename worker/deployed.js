// デプロイで見た目が変わったら、前のビルドのページをキャッシュから消す（#818）。
//
// ページのキャッシュ（Workers Caching）はデプロイをまたいで使う（#768）。古いページはすぐ返して裏で描き直すので、
// 消さないと、拠点ごと・記事ごとに、デプロイ後の最初の1人へ直す前のページが出る。7日まで続く。
//
// 消すのは、R2 のページ（pageStore.js）が全部新しいコードで描かれてからにする。先に消すと、次の人に
// R2 の古いページが出てしまう。R2 のページは、deploy.yml の「Warm CDN cache」が全記事を開いて描き直させる。
// そこで漏れた分だけをここで描く。
//
// 依存パッケージの更新だけのデプロイでは PAGE_REVISION が変わらないので、何もしない。

import { PAGE_PREFIX, PAGE_TAG, rebuildPage } from './pageStore.js';
import { PAGE_REVISION } from './revision.js';

/** 最後にキャッシュを消したときの PAGE_REVISION を置く場所（R2） */
export const STATE_KEY = 'state/purged-revision';
/** 1回の実行で描き直す記事の数。CPU 時間が30秒までなので、refresh.js の分と合わせて余裕を残す */
export const MAX_REBUILDS = 10;
/** R2 のページがこの時間以内に置かれていたら、全記事を開く処理がまだ動いているとみなす */
export const WARMING_MS = 2 * 60 * 1000;
const ORIGIN = 'https://kt-tech.blog';

async function storedPages(bucket) {
  const pages = [];
  let cursor;
  do {
    const list = await bucket.list({ prefix: PAGE_PREFIX, include: ['customMetadata'], cursor });
    for (const { key, uploaded, customMetadata } of list.objects) {
      pages.push({ slug: key.slice(PAGE_PREFIX.length), uploaded: uploaded.getTime(), revision: customMetadata?.revision });
    }
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  return pages;
}

/** `cache` は purge() を持つもの（index.js の purge）。`render` は index.js の描画 */
export async function purgeOldBuild(env, cache, render, { now = Date.now(), revision = PAGE_REVISION } = {}) {
  if (!env.PAGES) return;
  const purged = await (await env.PAGES.get(STATE_KEY))?.text();
  if (purged === revision) return;

  const pages = await storedPages(env.PAGES);
  const old = pages.filter((page) => page.revision !== revision);
  // 同時に描くと Notion の回数制限（平均3回/秒）に当たるので、開き終わるのを待つ
  if (old.length > MAX_REBUILDS && pages.some(({ uploaded }) => now - uploaded < WARMING_MS)) {
    console.log(`[deploy] 全記事を描き直している途中（残り${old.length}本）。次の実行で消す`);
    return;
  }
  const waiting = old.slice(MAX_REBUILDS).map(({ slug }) => slug);
  for (const { slug } of old.slice(0, MAX_REBUILDS)) {
    try {
      const { status, edited } = await rebuildPage(env, slug, ORIGIN, render);
      // Notion から取れなかった（503）か、古い本文で描いて置けなかったときは、次の実行でやり直す。
      // 記事が無くなっていたら rebuildPage が R2 から外すので、待たない
      if (status >= 500 || (status === 200 && !edited)) waiting.push(slug);
    } catch (error) {
      console.warn(`[deploy] ${slug} を描き直せない: ${error}`);
      waiting.push(slug);
    }
  }
  if (waiting.length) {
    console.log(`[deploy] R2 に前のビルドのページが残っている: ${waiting.length}本（${waiting.slice(0, 5).join(' ')}）`);
    return;
  }

  // 記録が無いのは、この処理を入れた最初の回と、バケットを空にしたとき。
  // 最初の回は、キャッシュにあるページにまだタグが付いていないので、全部消す
  const result = await cache.purge(purged === undefined ? { purgeEverything: true } : { tags: [PAGE_TAG] });
  if (!result.success) throw new Error(`purge に失敗: ${JSON.stringify(result.errors)}`);
  await env.PAGES.put(STATE_KEY, revision);
  console.log(`[deploy] ページのキャッシュを消した: ${purged ?? 'なし'} → ${revision}（R2 ${pages.length}本、ここで描いた分 ${old.length}本）`);
}
