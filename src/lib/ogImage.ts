import generated from '@/generated/og-images.json';
import { toCustomHost } from '@/lib/eyecatch';

/**
 * 記事の og:image / twitter:image の URL（#778）。
 *
 * アイキャッチに記事タイトルを重ねた画像を、デプロイのたびに scripts/generate-og-images.mjs が
 * 作って R2 の images/og/ に置き、その一覧を src/generated/og-images.json に書く。
 * リポジトリにある og-images.json は空で、中身が入るのはデプロイ（と PR Check）のビルドのときだけ。
 *
 * 一覧に無い記事と、画像を作ったあとに Notion でタイトルかアイキャッチを変えた記事は、
 * 今のアイキャッチをそのまま使う。古いタイトルの画像は出さない。次のデプロイで新しい画像に替わる。
 *
 * 記事ページや一覧に見えるアイキャッチは、これまでどおり blog.eyecatch を使う。
 */
type GeneratedOgImage = { title: string; eyecatch: string; url: string };

export const OG_IMAGE_SIZE = { width: 1200, height: 630 };

export function ogImageUrl(blog: { pageId: string; eyecatch?: { url: string } }, metaTitle: string): string | undefined {
  const eyecatch = toCustomHost(blog.eyecatch?.url);
  const entry = (generated as Record<string, GeneratedOgImage | undefined>)[blog.pageId];
  if (entry && entry.title === metaTitle && entry.eyecatch === eyecatch) return entry.url;
  return eyecatch;
}
