// デプロイのあとに公開した記事と、タイトルかアイキャッチを変えた記事の OGP 画像を作る（#791）。
//
// ふだんの画像はデプロイのときに GitHub Actions が作る（scripts/generate-og-images.mjs）。Notion で公開しただけでは
// デプロイが動かないので、15分ごとの定期実行がここを呼び、足りない分だけを Cloudflare の Browser Run で描く。
// HTML もファイル名の決め方もデプロイのときと同じものを使うので、同じ記事の画像は二重にできない。
//
// GitHub Actions の毎時実行で作るつもりだったが、GitHub が一度も動かさなかった（2026-12-29）。
//
// できた画像を出すのは次の回になる。refresh.js が一覧（manifest.json）を見て、古いページを入れ替える。
//
// 【費用】ブラウザの利用は、有料プランに月10時間まで含まれる（超えると1時間 $0.09）。
// 本番の実測は1枚0.9秒（2026-12-29）。
// 下の上限で、含まれる分のずっと手前で止める。使った時間を R2 に書けないときも作らない。
import {
  IMAGE_CACHE_CONTROL,
  JPEG_QUALITY,
  MANIFEST_CACHE_CONTROL,
  MANIFEST_KEY,
  cardOf,
  imageEntry,
  manifestEntry,
} from '../scripts/og-image-card.mjs';
import { HEIGHT, WIDTH, renderCard } from '../scripts/og-image-template.mjs';

/** 編集が続いているうちに何枚も作らないよう、最後の編集から待つ時間。Notion の last_edited_time は秒を切り捨てる */
export const EDIT_SETTLE_MS = 3 * 60 * 1000;
/** さかのぼって見る長さ。失敗した画像を、このあいだの実行でやり直す。過ぎた分は次のデプロイが作る */
export const EDIT_LOOKBACK_MS = 24 * 60 * 60 * 1000;

/** 1回の実行で作る枚数の上限 */
export const MAX_PER_RUN = 5;
/** 1日（UTC）に作る枚数の上限。超えた分は次の日か、次のデプロイが作る */
export const MAX_PER_DAY = 20;
/** 1か月（UTC）に使うブラウザの時間の上限。含まれる10時間の1割 */
export const MAX_MS_PER_MONTH = 60 * 60 * 1000;
/** 1枚を始める前に、使ったことにしておく時間。Browser Run が1回を打ち切る60秒に合わせる */
export const RESERVED_MS = 60 * 1000;
/** 同じ画像を1日にやり直す回数。アイキャッチの URL が間違っている記事で、上限を使い切らないようにする */
export const MAX_ATTEMPTS = 3;
/** 使った時間と枚数の記録。記事ページと同じバケット（PAGES）に置く */
export const USAGE_KEY = 'og/usage.json';

/** フォントの CSS（next.config.js が public/ に写す）と、フォント・アイコンを配っている場所 */
const ASSET_ORIGIN = 'https://kt-tech.blog';
const READY_TIMEOUT_MS = 15 * 1000;
/** エラーの画面を画像として置かないための下限。実際の画像は 50KB 以上ある */
const MIN_IMAGE_BYTES = 10 * 1000;

/** 最近編集された公開記事のうち、画像を作れるもの */
export async function recentCards({ now, notionKey, databaseId, fetchImpl = fetch }) {
  const response = await fetchImpl(`https://api.notion.com/v1/databases/${databaseId}/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${notionKey}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      page_size: 100,
      filter: {
        and: [
          { property: 'Status', select: { equals: 'Published' } },
          {
            timestamp: 'last_edited_time',
            last_edited_time: { on_or_after: new Date(now - EDIT_LOOKBACK_MS).toISOString() },
          },
        ],
      },
      sorts: [{ timestamp: 'last_edited_time', direction: 'descending' }],
    }),
  });
  if (!response.ok) throw new Error(`Notion API ${response.status}`);
  const { results } = await response.json();
  return results
    .filter((page) => Date.parse(page.last_edited_time) <= now - EDIT_SETTLE_MS)
    .map(cardOf)
    .filter(Boolean);
}

/** 使った時間と枚数。月か日が変わったら数え直す。読めないときは例外にして、画像を作らせない */
async function readUsage(env, now) {
  const day = new Date(now).toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  const object = await env.PAGES.get(USAGE_KEY);
  const saved = object ? await new Response(object.body).json() : {};
  return {
    month,
    ms: saved.month === month ? saved.ms : 0,
    day,
    count: saved.day === day ? saved.count : 0,
    attempts: saved.day === day ? saved.attempts : {},
  };
}

const saveUsage = (env, usage) =>
  env.PAGES.put(USAGE_KEY, JSON.stringify(usage), { httpMetadata: { contentType: 'application/json' } });

/** 1枚描く。使ったブラウザの時間も返す */
async function drawCard(env, card) {
  const response = await env.BROWSER.quickAction('screenshot', {
    html: renderCard({ ...card, assetBase: env.OG_ASSET_ORIGIN ?? ASSET_ORIGIN }),
    viewport: { width: WIDTH, height: HEIGHT },
    screenshotOptions: { type: 'jpeg', quality: JPEG_QUALITY },
    // 文字の大きさが決まったら、og-image-template.mjs がこの目印を付ける
    waitForSelector: { selector: 'html[data-card=ready]', timeout: READY_TIMEOUT_MS },
  });
  const usedMs = Math.ceil(Number(response.headers.get('X-Browser-Ms-Used'))) || undefined;
  if (!response.ok) throw new Error(`Browser Run ${response.status} ${(await response.text()).slice(0, 200)}`);
  const image = new Uint8Array(await response.arrayBuffer());
  if (image[0] !== 0xff || image[1] !== 0xd8 || image.length < MIN_IMAGE_BYTES) {
    throw new Error(`JPEG ではない応答（${image.length} バイト）`);
  }
  return { image, usedMs };
}

/**
 * 足りない画像を作り、一覧に足す。結果は Workers Logs に1行で残す。
 * 作るものが無い回は、Notion を1回と、（最近の編集があれば）一覧を1回読むだけで、ブラウザは起動しない
 */
export async function makeOgImages(controller, env, fetchImpl = fetch) {
  // 画像用のバインディングが無い環境（手元のプレビューなど）では何もしない
  if (!env.BROWSER || !env.IMAGES || !env.PAGES) return;
  const now = controller.scheduledTime;
  const cards = await recentCards({
    now,
    notionKey: env.NOTION_API_KEY,
    databaseId: env.NOTION_DATABASE_ID,
    fetchImpl,
  });
  const stored = cards.length ? await env.IMAGES.get(MANIFEST_KEY) : null;
  const manifest = stored ? await new Response(stored.body).json() : {};
  const todo = cards.filter((card) => manifest[card.id]?.url !== imageEntry(card).url);
  if (!todo.length) {
    console.log('[og] 作る画像なし');
    return;
  }

  const usage = await readUsage(env, now);
  const added = {};
  const lines = [];
  let drawn = 0;
  for (const card of todo) {
    const name = card.slug || card.id;
    try {
      // 画像はあるのに一覧に無いとき（デプロイが古い一覧で上書きしたなど）は、一覧に足すだけでよい
      const existing = await env.IMAGES.head(card.key);
      if (existing) {
        added[card.id] = manifestEntry(card, existing.uploaded.toISOString());
        lines.push(`一覧に戻した ${name}`);
        continue;
      }
      const attempts = usage.attempts[card.key] ?? 0;
      const limit =
        (attempts >= MAX_ATTEMPTS && `今日はもう${attempts}回試した`) ||
        (drawn >= MAX_PER_RUN && '1回の上限') ||
        (usage.count >= MAX_PER_DAY && '1日の上限') ||
        (usage.ms + RESERVED_MS > MAX_MS_PER_MONTH && '1か月の上限');
      if (limit) {
        lines.push(`作らない（${limit}） ${name}`);
        continue;
      }

      // 先に最大の時間を使ったことにしておく。途中で止まっても、使った時間を少なく数えない
      drawn++;
      usage.count++;
      usage.ms += RESERVED_MS;
      usage.attempts[card.key] = attempts + 1;
      await saveUsage(env, usage);
      const { image, usedMs } = await drawCard(env, card);
      if (usedMs) usage.ms += usedMs - RESERVED_MS;
      const saved = await env.IMAGES.put(card.key, image, {
        httpMetadata: { contentType: 'image/jpeg', cacheControl: IMAGE_CACHE_CONTROL },
      });
      added[card.id] = manifestEntry(card, saved.uploaded.toISOString());
      lines.push(`作った ${name}（${Math.round(image.length / 1024)}KB、ブラウザ ${usedMs ?? '?'}ms）`);
    } catch (error) {
      // 1枚の失敗で止めない。次の実行でやり直す。それまでは og:image がアイキャッチのままになる
      lines.push(`失敗 ${name}（${error.message}）`);
    }
  }
  if (drawn) await saveUsage(env, usage);

  if (Object.keys(added).length) {
    const next = Object.fromEntries(
      Object.entries({ ...manifest, ...added }).sort(([a], [b]) => a.localeCompare(b))
    );
    // 読んだあとにデプロイが一覧を書き換えていたら、上書きしない。次の実行が足し直す
    const written = await env.IMAGES.put(MANIFEST_KEY, JSON.stringify(next), {
      httpMetadata: { contentType: 'application/json', cacheControl: MANIFEST_CACHE_CONTROL },
      ...(stored ? { onlyIf: { etagMatches: stored.etag } } : {}),
    });
    if (!written) lines.push('一覧が書き換わっていたので、次の回で足す');
  }
  console.log(`[og] ${lines.join(' / ')} / 今日 ${usage.count}枚、今月 ${Math.round(usage.ms / 1000)}秒`);
}
