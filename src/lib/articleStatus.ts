import type { Blog } from '../../libs/notion';

/**
 * 記事の「新しさ」の判定。
 *
 * 同じ判断が Index / トップ / 検索結果の3箇所にマジックナンバー直書きで
 * 散っていて、基準がそれぞれ違っていた。
 * - Index の NEW: 公開から72時間
 * - Index の 更新: 更新から7日
 * - トップの「最近更新された記事」: 期間の上限なし（1年前の更新でも並ぶ）
 * - 検索結果: NEW だけで 更新 バッジがない
 *
 * その結果、トップの「最近更新された記事」に出ているのに一覧カードには
 * 更新バッジが無い、という矛盾した見え方になっていた。
 */

/** 公開からこの期間内なら「NEW」。週1更新のブログで72時間は短すぎた */
export const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** 更新からこの期間内なら「更新」 */
export const UPDATE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
/** これ未満の差は誤字修正などとみなして「更新」と呼ばない */
export const MIN_UPDATE_GAP_MS = 24 * 60 * 60 * 1000;
/** 公開からこの期間を過ぎたら、情報の古さを注意書きする */
export const STALE_THRESHOLD_MS = 365 * 24 * 60 * 60 * 1000;

export type ArticleBadge = 'new' | 'updated' | null;

export function getArticleBadge(blog: Blog, now: number = Date.now()): ArticleBadge {
  if (now - new Date(blog.createdAt).getTime() < NEW_WINDOW_MS) return 'new';
  if (isRecentlyUpdated(blog, now)) return 'updated';
  return null;
}

/** 公開後に実質的な更新があり、それが最近であること */
export function isRecentlyUpdated(blog: Blog, now: number = Date.now()): boolean {
  if (!blog.updatedAt) return false;
  const updated = new Date(blog.updatedAt).getTime();
  const created = new Date(blog.createdAt).getTime();
  return updated - created > MIN_UPDATE_GAP_MS && now - updated < UPDATE_WINDOW_MS;
}

/**
 * 公開から時間が経ちすぎていないか。
 *
 * 以前は最終更新日で判定していた。2026-08-13 に 2023〜2024年の記事20本の
 * 体裁（コードの言語指定・誤字）をまとめて直したため、最終更新日が全て新しくなり、
 * どの記事にも注意書きが出なくなっていた（#670）。
 * 体裁を直しても手順やバージョンの新しさは変わらないので、公開日で判定する。
 */
export function isStale(blog: Blog, now: number = Date.now()): boolean {
  return now - new Date(blog.createdAt).getTime() > STALE_THRESHOLD_MS;
}

/** 公開から何年たったか（切り捨て）。注意書きの文言に使う */
export function yearsSincePublished(blog: Blog, now: number = Date.now()): number {
  return Math.floor((now - new Date(blog.createdAt).getTime()) / STALE_THRESHOLD_MS);
}

/** 公開後に実質的な更新があったか。誤字修正程度の差（MIN_UPDATE_GAP_MS 未満）は数えない */
export function hasUpdateAfterPublish(blog: Blog): boolean {
  if (!blog.updatedAt) return false;
  return new Date(blog.updatedAt).getTime() - new Date(blog.createdAt).getTime() > MIN_UPDATE_GAP_MS;
}

/**
 * 記事の日付を「2026年11月10日」の形にする。
 * Workers は UTC で動くので、タイムゾーンを指定しないと日本時間と日付がずれることがある。
 */
export function formatJaDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Tokyo',
  });
}
