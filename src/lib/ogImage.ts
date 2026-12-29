import generated from '@/generated/og-images.json';
import { toCustomHost } from '@/lib/eyecatch';
import { matchOgImage, runtimeOgImages, type OgImageEntry } from '@/lib/ogManifest';

/**
 * 記事の og:image / twitter:image の URL（#778）。
 *
 * アイキャッチに記事タイトルを重ねた画像を、デプロイのたびに scripts/generate-og-images.mjs が
 * 作って R2 の images/og/ に置き、その一覧を src/generated/og-images.json に書く。
 * リポジトリにある og-images.json は空で、中身が入るのはデプロイ（と PR Check）のビルドのときだけ。
 *
 * 一覧に無い記事と、画像を作ったあとに Notion でタイトルかアイキャッチを変えた記事は、
 * R2 に置いた一覧（src/lib/ogManifest.ts）を見る。worker/ogImages.js が15分ごとに、足りない画像を作って
 * この一覧を書き換える（#791）。そこにも無ければ、今のアイキャッチをそのまま使う。
 * 古いタイトルの画像は出さない。
 *
 * 記事ページや一覧に見えるアイキャッチは、これまでどおり blog.eyecatch を使う。
 */
export const OG_IMAGE_SIZE = { width: 1200, height: 630 };

export async function ogImageUrl(
  blog: { pageId: string; eyecatch?: { url: string } },
  metaTitle: string
): Promise<string | undefined> {
  const eyecatch = toCustomHost(blog.eyecatch?.url);
  if (!eyecatch) return undefined;
  return (
    matchOgImage(generated as Record<string, OgImageEntry | undefined>, blog.pageId, metaTitle, eyecatch) ??
    matchOgImage(await runtimeOgImages(), blog.pageId, metaTitle, eyecatch) ??
    eyecatch
  );
}
