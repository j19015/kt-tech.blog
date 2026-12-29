/**
 * R2 に置いた OGP 画像の一覧を、実行中に読む（#791）。
 *
 * ビルドに入る src/generated/og-images.json には、デプロイのあとに公開した記事が載っていない。
 * worker/ogImages.js が15分ごとに画像を作って images/og/manifest.json を書き換えるので、
 * ビルドの一覧に合うものが無い記事だけ、こちらを見る。
 *
 * scripts/og-manifest.test.mjs からも読むので、ほかのファイルを import しないこと。
 */
export type OgImageEntry = { title: string; eyecatch: string; url: string };
type Manifest = Record<string, OgImageEntry | undefined>;

const MANIFEST_URL = 'https://img.kt-tech.blog/images/og/manifest.json';
/** worker/refresh.js の OG_SETTLE_MS より短くすること */
const FRESH_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 1500;

let cached: { storedAt: number; value: Manifest } | undefined;

/** 読めなければ空の一覧を返す。og:image がアイキャッチのままになるだけなので、ページは止めない */
export async function runtimeOgImages(fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<Manifest> {
  if (cached && now - cached.storedAt < FRESH_MS) return cached.value;
  let value: Manifest = cached?.value ?? {};
  try {
    const response = await fetchImpl(MANIFEST_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.ok) value = (await response.json()) as Manifest;
  } catch {
    // 前に読めた一覧か、空の一覧のまま進む
  }
  cached = { storedAt: now, value };
  return value;
}

/** 今のタイトルとアイキャッチで作った画像だけを返す。古いタイトルの画像は出さない */
export function matchOgImage(
  images: Manifest,
  pageId: string,
  title: string,
  eyecatch: string | undefined
): string | undefined {
  const entry = images[pageId];
  return entry && entry.title === title && entry.eyecatch === eyecatch ? entry.url : undefined;
}
