/**
 * Notion の記事から、OGP 画像に載せるものと置き場所を決める（#778、#791）。
 *
 * デプロイ時の scripts/generate-og-images.mjs（Node）と、15分ごとの worker/ogImages.js（Worker）が使う。
 * 2つの決め方がずれると、同じ記事の画像を二重に作るので、ここにまとめている。
 */
import { createHash } from 'node:crypto';
import { metaTitleOf } from '../src/lib/metaTitle.ts';
import { TEMPLATE_VERSION } from './og-image-template.mjs';

export const IMAGE_HOST = 'img.kt-tech.blog';
export const PREFIX = 'images/og/';
/** 使える画像の一覧。src/lib/ogManifest.ts と worker/refresh.js も読む */
export const MANIFEST_KEY = `${PREFIX}manifest.json`;
export const JPEG_QUALITY = 88;
/** 中身が変わるとファイル名も変わるので、長く持たせてよい */
export const IMAGE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const MANIFEST_CACHE_CONTROL = 'public, max-age=60';
/** src/lib/eyecatch.ts の R2_PUBLIC_HOST と同じ */
const R2_PUBLIC_HOST = 'pub-9d03846db4364486bb0806774184931a.r2.dev';

const plain = (rich = []) => rich.map((t) => t.plain_text ?? '').join('');

/** Notion のページを画像の材料にする。タイトルか、R2 に置いたアイキャッチが無い記事は undefined */
export function cardOf({ id, properties: props }) {
  // Notion の「カバー画像」は URL の期限が短く、毎回変わる。Eyecatch の欄にある R2 の画像だけを使う
  const eyecatch = (props.Eyecatch?.url ?? '').replace(`https://${R2_PUBLIC_HOST}/`, `https://${IMAGE_HOST}/`);
  if (!eyecatch.startsWith(`https://${IMAGE_HOST}/`)) return undefined;
  const title = metaTitleOf({
    title: plain(props.Title?.title),
    seoTitle: plain(props['SEO Title']?.rich_text).trim(),
    categoryName: props.Category?.select?.name,
  });
  if (!title) return undefined;
  const hash = createHash('sha256')
    .update(JSON.stringify([TEMPLATE_VERSION, title, eyecatch]))
    .digest('hex')
    .slice(0, 12);
  return {
    id,
    slug: plain(props.Slug?.rich_text),
    title,
    eyecatch,
    key: `${PREFIX}${id.replace(/-/g, '')}-${hash}.jpg`,
  };
}

export const imageEntry = ({ title, eyecatch, key }) => ({ title, eyecatch, url: `https://${IMAGE_HOST}/${key}` });
/** R2 に置く一覧の1件。slug と createdAt は、画像ができた記事の古いページを消すために worker/refresh.js が使う */
export const manifestEntry = (card, createdAt) => ({ ...imageEntry(card), slug: card.slug, createdAt });
