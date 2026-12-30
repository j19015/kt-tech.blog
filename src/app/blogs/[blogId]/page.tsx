import { cache } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { getDetail, getList, Blog } from '../../../../libs/notionCache';
import { md, escapeHtml } from '@/lib/markdown';
import { safeJsonLd } from '@/lib/jsonld';
import { stripEmoji } from '@/lib/emoji';
import { FIGURE_PATTERN, renderFigure } from '@/figures';
import '../../../../styles/markdown.css';
import '../../../../styles/hljs-theme.css';
// KaTeX の CSS は import しない。import すると数式のない記事でも、描画を止める CSS が
// 1本増える（#619）。数式のある記事だけ、本文の HTML を見て <link> を出す（下の return 内）。
// CSS とフォントは next.config.js がビルドのたびに node_modules/katex から public に写す。
const KATEX_CSS_HREF = process.env.KATEX_CSS_HREF;

// Edge Runtime互換のHTML操作ヘルパー（cheerio不使用）
function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
}

// meta の content 属性は HTML としてエスケープされている（x.com の og:image は
// `?format=webp&amp;name=large`）。デコードせずに escapeHtml へ渡すと `&amp;amp;` に
// 二重エスケープされ、画像URLが壊れて 404 になっていた。
function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function extractMetaContent(html: string, patterns: string[]): string | undefined {
  for (const pattern of patterns) {
    // content="..." の中にもう一方の引用符（タイトル中の ' など）があっても途中で切れないよう、
    // 開き引用符と同じ文字で閉じる
    const regex = new RegExp(`<meta[^>]*(?:name|property)=["']${pattern}["'][^>]*content=(["'])(.*?)\\1|<meta[^>]*content=(["'])(.*?)\\3[^>]*(?:name|property)=["']${pattern}["']`, 'i');
    const match = html.match(regex);
    const value = match?.[2] ?? match?.[4];
    if (value) return decodeHtmlEntities(value).trim();
  }
  return undefined;
}

// 本文の見出しは h2 から始まる（h1 は記事タイトル）ので h2〜h4 を拾う。
// Notion の heading_1/2/3 がそれぞれ h2/h3/h4 になる。
function extractHeadings(html: string): { text: string; id: string; tag: string }[] {
  const headings: { text: string; id: string; tag: string }[] = [];
  const regex = /<(h[234])[^>]*id=["']([^"']*)["'][^>]*>(.*?)<\/\1>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    // 見出し内のパーマリンク（<a class="heading-anchor">#</a>）を落としてから
    // テキスト化する。残すと目次の項目名が「はじめに#」になってしまう。
    const inner = match[3].replace(/<a class="heading-anchor"[\s\S]*?<\/a>/g, '');
    // 絵文字は本文の見出しには残すが、目次では落として一覧を読みやすく保つ
    headings.push({ tag: match[1], id: match[2], text: stripEmoji(stripHtml(inner)) });
  }
  return headings;
}
import type { Metadata, ResolvingMetadata } from 'next';
import { StickyTableOfContents } from '@/components/TableOfContents/StickyTableOfContents';
import { TocRail } from '@/components/TableOfContents/TocRail';
import { RelatedPosts } from '@/components/RelatedPosts/RelatedPosts';
import { ShareButtons } from '@/components/ShareButtons/ShareButtons';
import { BreadcrumbNav } from '@/components/Breadcrumb/BreadcrumbNav';
import { CodeBlockEnhancer } from '@/components/CodeBlock/CodeBlockEnhancer';
import { MermaidLoader } from '@/components/Mermaid/MermaidLoader';
import { EmbedPlayer } from '@/components/Embed/EmbedPlayer';
import { ReadingTracker } from '@/components/ReadingStats/ReadingTracker';
import { FloatingShareButton } from '@/components/ShareButtons/FloatingShareButton';
import { PostNavigation } from '@/components/PostNavigation/PostNavigation';
import { ImageLightbox } from '@/components/ImageLightbox/ImageLightbox';
import { KeyboardNav } from '@/components/KeyboardNav/KeyboardNav';
import { FloatingTocButton } from '@/components/TableOfContents/FloatingTocButton';
import { InlineTableOfContents } from '@/components/TableOfContents/InlineTableOfContents';
import { BookmarkButton } from '@/components/Bookmark/BookmarkButton';
import { ReactionButton } from '@/components/Reaction/ReactionButton';
import { LinkCardImageFallback } from '@/components/LinkCard/LinkCardImageFallback';
import { SeriesNav } from '@/components/Series/SeriesNav';
import { SeriesCarousel } from '@/components/Series/SeriesCarousel';
import { ArticleAside } from '@/components/ArticleAside/ArticleAside';
import { ArticleSummary } from '@/components/ArticleSummary/ArticleSummary';
import { toCustomHost } from '@/lib/eyecatch';
import { addImageSizes } from '@/lib/imageSize';
import imageSizes from '@/generated/image-sizes.json';
import { metaTitleOf } from '@/lib/metaTitle';
import { OG_IMAGE_SIZE, ogImageUrl } from '@/lib/ogImage';
import { ArticleChangelog } from '@/components/ArticleSummary/ArticleChangelog';
import { findSeriesOf } from '@/lib/series';
import { isPublic } from '@/lib/blog';
import { calloutKindFromColor, CALLOUT_META } from '@/lib/callout';
import { formatJaDate, hasUpdateAfterPublish, isStale, yearsSincePublished } from '@/lib/articleStatus';
import { AUTHOR_ID, AUTHOR_PROFILES, AUTHOR_X_HANDLE, authorJsonLd } from '@/lib/author';
import { AUTHOR_ROLE, AUTHOR_TOPICS } from '@/lib/siteCopy';
import { relatedPosts, navigationScope } from '@/lib/related';
import { pickPopular } from '@/lib/popular';
import { CategoryChip, TagChip } from '@/components/Chip/Chip';
// カレンダー・フォルダの3アイコンのために FontAwesome 一式を読み込んでいたので lucide に統一
import { Calendar, Pencil, MessageCircle, Rss, FileText } from 'lucide-react';
import { Github } from '@/components/icons/BrandIcons';
import { SiQiita, SiX } from 'react-icons/si';

/** スマホでアイキャッチを取得させないための、1x1 の透明 GIF */
const TRANSPARENT_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';


export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ blogId: string }>;
};

/** URL の id が記事の正規の id（Slug。無ければページID）と同じか */
function isCanonicalId(requested: string, canonical: string): boolean {
  try {
    return decodeURIComponent(requested) === canonical;
  } catch {
    return requested === canonical;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { blogId } = await params;
  // メタデータは本文より先に、ストリームを始める前に解決される（next.config.js の
  // htmlLimitedBots）。ここで notFound() / permanentRedirect() を呼べば、本当の
  // 404 / 308 をステータスコードで返せる。本体側（ストリームを始めたあと）で呼ぶと、
  // ヘッダーを送ったあとなので 200 のまま「見つかりません」や meta refresh になっていた。
  // Notion 側のエラー（429 など）は null にして、本体側で error.tsx を出す（#570）
  // 2026-12 時点では notFound() でもステータスは 200 で返っていた（PR #732 のスモークテスト）。
  // Worker の入口（worker/index.js）が not-found.tsx の目印を見て 404 に直している（#730）
  const blog = await getDetail(blogId).catch((error: unknown) => {
    if (error instanceof Error && error.message.startsWith('Blog not found: ')) notFound();
    return null;
  });
  if (!blog) {
    // kt:status は worker/index.js が探す目印。ステータスを 503 に直し、キャッシュに載せない（#768）
    return { title: '記事が見つかりません', robots: { index: false, follow: false }, other: { 'kt:status': '503' } };
  }
  // Slug のある記事をページID（/blogs/329a0ffb...）で開いたら Slug の URL に寄せる。
  // 以前はどちらも 200 で、canonical も開いた URL を指していたので、
  // Google から見ると同じ記事が2つあった
  if (!isCanonicalId(blogId, blog.id)) permanentRedirect(`/blogs/${encodeURIComponent(blog.id)}`);

  // markdown->平文（Edge互換）
  const cleanBody = blog.body
    .replace(/:::figure\{[^}]*\}/g, '')
    .replace(/:::callout\{[^}]*\}/g, '')
    .replace(/:::/g, '');
  const rawHtml = md.render(cleanBody);
  const text = stripHtml(rawHtml);

  // 本文が使うデータ（記事一覧と、リンクカードの OGP を含む本文の HTML）も、ここで先にそろえる
  // （トップの #737 と同じ考え方）。メタデータはストリームを始める前に解決されるので、
  // ここで待てば、本文を書き出す時点で記事ができあがっている。
  // なお、このフォルダには loading.tsx を置かない（#749）。置くと、データがそろっていても
  // 骨組みが必ず先に流れ、記事（h1）は隠し要素からスクリプトで差し替えて表示される。
  // そのためモバイルの LCP（h1）が 7〜10 秒に計測されていた。PR Check のスモークテストで確かめている。
  // getList と renderArticleHtml は React の cache() 付きなので、本文側では計算し直さない。
  // 失敗はここでは握りつぶし、本文側の扱い（error.tsx など）に任せる
  await Promise.all([
    getList().catch(() => undefined),
    renderArticleHtml(blog.body).catch(() => undefined),
  ]);

  // 説明文の優先順位は OGP Description → 要約 → 本文の先頭。
  // 本文の切り出しは導入の雑談から始まることが多く、検索結果で役に立たない。
  const description =
    blog.ogpDescription ||
    (blog.summary?.length ? blog.summary.join('、').slice(0, 120) : '') ||
    text.slice(0, 120).replace(/\n/g, ' ').trim();
  const eyecatch = toCustomHost(blog.eyecatch?.url);
  // 開いた URL ではなく記事の正規の id（Slug。無ければページID）で組む
  const pageUrl = `${process.env.SITE_URL}/blogs/${encodeURIComponent(blog.id)}`;

  const metaTitle = metaTitleOf({ title: blog.title, seoTitle: blog.seoTitle, categoryName: blog.category?.name });
  // SNS に出す画像だけ、アイキャッチにタイトルを重ねたものにする。無ければアイキャッチのまま（#778）
  const socialImage = await ogImageUrl(blog, metaTitle);

  return {
    // absolute にしてサイト名のサフィックス（" | kt-tech.blog" = 15字）を付けない。
    // 検索結果に出るのは日本語で全角30字前後までで、記事タイトルは中央値59字あり、
    // 89本中40本が60字を超えて途中で切れていた。外すと 40本 → 11本になる。
    // サイト名は WebSite / Organization の構造化データで別途伝えているので、
    // タイトル側で重ねて名乗る必要はない。
    title: { absolute: metaTitle },
    description,
    alternates: {
      canonical: pageUrl,
      // RSS の <link> はレイアウトの <head> に直接書いている。
      // Markdown 版は AI ツール向け（#629）
      types: {
        'text/markdown': `${pageUrl}/md`,
      },
    },
    twitter: {
      card: 'summary_large_image' as const,
      title: metaTitle,
      description,
      site: '@tech_koki',
      creator: '@tech_koki',
      ...(socialImage ? { images: [socialImage] } : {}),
    },
    openGraph: {
      title: metaTitle,
      description,
      locale: 'ja_JP',
      type: 'article' as const,
      url: pageUrl,
      publishedTime: blog.publishedAt,
      modifiedTime: blog.updatedAt,
      authors: ['Koki'],
      section: blog.category?.name,
      tags: blog.tags?.map(t => t.name),
      ...(socialImage ? { images: [{ url: socialImage, ...OG_IMAGE_SIZE, alt: blog.title }] } : {}),
    },
    other: {
      ...(eyecatch ? { thumbnail: eyecatch } : {}),
      // worker/pageStore.js が、R2 に置くページの新旧を見分けるのに使う（#787）
      ...(blog.lastEditedAt ? { 'kt:edited': blog.lastEditedAt } : {}),
    },
  };
}

// リンクカードのために外部ページを読む量の上限。OGP は <head> にあるので先頭だけで足りる。
const OGP_MAX_BYTES = 64 * 1024;
// content-length がこれを超えるものは HTML ページではない（ファイルのダウンロード等）とみなして読まない。
const OGP_MAX_CONTENT_LENGTH = 5 * 1024 * 1024;

/**
 * レスポンス本文を先頭 maxBytes まで読んで文字列にする。
 * `</head>` が見えた時点か上限に達した時点で読むのをやめ、残りは cancel() で捨てる。
 */
async function readHead(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  let bytes = 0;
  try {
    while (bytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value.byteLength > maxBytes - bytes ? value.subarray(0, maxBytes - bytes) : value;
      bytes += chunk.byteLength;
      html += decoder.decode(chunk, { stream: true });
      if (/<\/head>/i.test(html)) break;
    }
    html += decoder.decode();
  } finally {
    // 読み終えていない残りを捨てる（読み切っていても害はない）
    reader.cancel().catch(() => {});
  }
  return html;
}

// リンクカード化するのは <p> 内に単独で置かれたリンクだけ。
// 以前は本文中のインラインリンクも含めた全リンクにOGP取得をかけており、
// 大半の結果を捨てたうえで TTFB とWorkersのサブリクエスト数を消費していた。
const CARD_LINK_RE = /<p>\s*<a[^>]*href="(https?:\/\/[^"]*)"[^>]*>[^<]*<\/a>\s*<\/p>/gi;

function cardLinksOf(html: string): string[] {
  return Array.from(new Set(Array.from(html.matchAll(CARD_LINK_RE), (m) => m[1])));
}

async function fetchOGPData(url: string) {
  // 無効なURLや内部リンクをスキップ
  if (url.includes('localhost') || !url.startsWith('https://')) {
    return null;
  }

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    // 429 や 403 のページのタイトル（「Rate limit · GitHub」など）をカードに出さない（#809）
    if (!response.ok) {
      response.body?.cancel().catch(() => {});
      return null;
    }
    const contentLength = Number(response.headers.get('content-length'));
    if (contentLength > OGP_MAX_CONTENT_LENGTH) {
      response.body?.cancel().catch(() => {});
      return null;
    }
    const html = await readHead(response, OGP_MAX_BYTES);

    const title = extractMetaContent(html, ['og:title', 'twitter:title', 'title']) ||
      decodeHtmlEntities(html.match(/<title[^>]*>(.*?)<\/title>/i)?.[1] || '').trim();
    const description = extractMetaContent(html, ['og:description', 'description', 'twitter:description']);
    // このブログの記事は og:image にタイトルが入っている（#778）。カードにもタイトルが出て重なるので、
    // 文字の無いアイキャッチ（thumbnail）を使う
    const isOwnSite = new URL(url).host === new URL(process.env.SITE_URL || 'https://kt-tech.blog').host;
    const rawImage = extractMetaContent(html, [...(isOwnSite ? ['thumbnail'] : []), 'og:image', 'twitter:image', 'image']);

    // OGP画像が無いときは画像を出さない。以前は favicon（128px の正方形）を
    // 代わりにサムネイル枠へ引き伸ばしていた。
    // 相対パスはページURLを基準に解決する（以前は `${url}${path}` と連結していたため
    // `https://example.com/post` + `/og.png` が `https://example.com/postog.png` になっていた）。
    let image: string | null = null;
    if (rawImage) {
      try {
        const resolved = new URL(rawImage, url);
        // https の画像だけ使う。http は混在コンテンツになり、CSP（img-src https:）でも弾かれる
        if (resolved.protocol === 'https:') image = resolved.href;
      } catch {
        image = null;
      }
    }

    return { title, description, image };
  } catch (error) {
    console.error(`Error fetching OGP for ${url}:`, error);
    return null;
  }
}

// generateMetadata と本文で同じリンクを二度取りに行かないよう、リクエスト内で共有する
const getOGPData = cache(fetchOGPData);

/**
 * 記事本文（Markdown）から表示用の HTML を作る。リンクカードの OGP 取得も含む。
 *
 * generateMetadata で先に呼んで待ち、本文側は同じ結果を受け取るだけにする（#749）。
 * React の cache() は同じリクエストの中で結果を共有する（引数の文字列が同じなら同じ結果）。
 */
const renderArticleHtml = cache(async (body: string): Promise<string> => {
  // calloutマーカーをプレースホルダーに変換（markdownToHtmlに通す前）
  // 前後を %% で囲うのは、CALLOUT1 が CALLOUT10 の先頭にマッチして
  // 11個目以降のcalloutが壊れるのを防ぐため
  const calloutMap = new Map<string, { icon: string; color: string; text: string }>();
  let calloutIndex = 0;
  const bodyPreprocessed = body.replace(
    /:::callout\{icon="([^"]*)" color="([^"]*)"\}\n([\s\S]*?)\n:::/g,
    (_, icon, color, text) => {
      const placeholder = `%%CALLOUT${calloutIndex++}%%`;
      calloutMap.set(placeholder, { icon, color, text });
      return placeholder;
    }
  );

  // 図解マーカー `:::figure{id="..."}` をプレースホルダーに変換
  // （SVGをそのままmarkdown-itに通すと整形で壊れるため、レンダリング後に差し込む）
  const figureMap = new Map<string, string>();
  let figureIndex = 0;
  const bodyWithFigures = bodyPreprocessed.replace(
    FIGURE_PATTERN,
    (marker: string, id: string) => {
      const figureHtml = renderFigure(id);
      if (!figureHtml) return marker; // 未定義のidはマーカーを残す（記事側の誤記に気づけるように）
      const placeholder = `FIGURE_PLACEHOLDER_${figureIndex++}`;
      figureMap.set(placeholder, figureHtml);
      return placeholder;
    }
  );

  // Notion のエディタは `:::figure{...}` を独自記法のブロックとみなして、
  // 閉じの `:::` を本文に残すことがある。callout は上でブロックごと消費しているので、
  // ここに残る単独行の `:::` はその余りだけ。落とさないと段落として描画されてしまう。
  const bodyWithoutStrayFence = bodyWithFigures.replace(/^:::[ \t]*$/gm, '');

  const html = md.render(bodyWithoutStrayFence);

  // プレースホルダーをcallout HTMLに置換
  let processedHtml = html;

  figureMap.forEach((figureHtml, placeholder) => {
    processedHtml = processedHtml.replace(
      new RegExp(`<p>${placeholder}</p>|${placeholder}`, 'g'),
      figureHtml
    );
  });
  calloutMap.forEach(({ icon, color, text }, placeholder) => {
    // テキスト先頭の絵文字がiconと重複する場合は除去
    const cleanText = text.replace(/^[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]+\s*/u, '').trim();
    const rendered = md.render(cleanText).trim();
    // 単一段落のときだけ <p> を外す。
    // 無条件に全ての <p> を除去すると、複数段落のcalloutが1段落に潰れてしまう。
    const isSingleParagraph =
      /^<p>[\s\S]*<\/p>$/.test(rendered) && !rendered.slice(3, -4).includes('<p>');
    const textHtml = isSingleParagraph ? rendered.slice(3, -4) : rendered;
    // 色ではなく「意味」でクラスを付け、種別ラベルを添える。
    // 色だけでは何の注意書きなのかが伝わらない。
    const kind = calloutKindFromColor(color);
    const meta = CALLOUT_META[kind];
    const calloutHtml =
      `<div class="callout callout--${kind}">` +
      `<div class="callout__label"><span class="callout__icon" aria-hidden="true">${icon || meta.icon}</span>${meta.label}</div>` +
      `<div class="callout__body">${textHtml}</div>` +
      `</div>`;
    // 置換文字列を関数で渡し、本文中の $& などが置換パターンとして解釈されるのを防ぐ
    processedHtml = processedHtml.replace(
      new RegExp(`<p>${placeholder}</p>|${placeholder}`, 'g'),
      () => calloutHtml
    );
  });

  // 見出し行を持たないNotionテーブルは、Markdownの制約上ダミーの空ヘッダーを挟んでいる。
  // 空のままだと灰色の帯だけが残るので取り除く。
  processedHtml = processedHtml.replace(
    /<thead>\s*<tr>(?:\s*<th[^>]*>\s*<\/th>)+\s*<\/tr>\s*<\/thead>/g,
    ''
  );

  // テーブルをスクロール可能なラッパーで囲む（モバイル対応）
  // スクロールできることが分からないと「表が途中で切れている」と誤解されるため、
  // CSS側で端にフェードを出す（.table-scroll）
  processedHtml = processedHtml.replace(/<table/g, '<div class="table-scroll"><table');
  processedHtml = processedHtml.replace(/<\/table>/g, '</table></div>');

  // 記事本文内画像に lazy loading + async decoding を付与
  processedHtml = processedHtml.replace(
    /<img(?![^>]*loading=)/g,
    '<img loading="lazy" decoding="async"'
  );
  // 読み込む前から場所を空けておき、画像が出たときに下の文章がずれないようにする（#450）
  processedHtml = addImageSizes(processedHtml, imageSizes);

  // alt付きの単独画像を figure/figcaption にしてキャプションを表示する。
  // img は置換要素なので ::after でキャプションを出すことはできない。
  processedHtml = processedHtml.replace(
    /<p>(<img [^>]*?alt="([^"]+)"[^>]*>)<\/p>/g,
    (_match, img, alt) => `<figure>${img}<figcaption>${alt}</figcaption></figure>`
  );

  // チェックリスト(to_do)の <li> にクラスを付ける（マーカー除去とインデント調整のため）
  processedHtml = processedHtml.replace(
    /<li>(\s*<input type="checkbox")/g,
    '<li class="task-list-item">$1'
  );

  const cardLinks = cardLinksOf(processedHtml);

  const ogpResults = await Promise.allSettled(cardLinks.map((href) => getOGPData(href)));
  const hrefToOgpData = new Map<string, any>();
  cardLinks.forEach((href, i) => {
    const result = ogpResults[i];
    hrefToOgpData.set(href, result.status === 'fulfilled' ? result.value : null);
  });

  // <p>タグ内の単独リンクをリンクカードに置換
  processedHtml = processedHtml.replace(CARD_LINK_RE, (_fullMatch, href: string) => {
    const meta = hrefToOgpData.get(href);
    let hostname: string;
    let address: string;
    try {
      const target = new URL(href);
      hostname = target.hostname;
      // タイトルが取れなかったときの代わり。ホスト名だけだと、どのページへのリンクか分からない
      address = `${hostname}${target.pathname.replace(/\/$/, '')}`;
    } catch {
      return _fullMatch;
    }
    // 外部サイトから取ってきた値なので必ずエスケープする
    const title = escapeHtml(meta?.title || address);
    const description = meta?.description
      ? `<div class="link-card-description">${escapeHtml(meta.description)}</div>`
      : '';
    const safeHref = escapeHtml(href);
    const favicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=128`;
    // 読み込みに失敗したサムネイルは LinkCardImageFallback が枠ごと取り除く
    const thumbnail = meta?.image
      ? `<img src="${escapeHtml(meta.image)}" alt="" class="link-card-thumbnail" loading="lazy" decoding="async" />`
      : '';
    return `<div class="link-card${thumbnail ? '' : ' link-card--no-image'}"><a href="${safeHref}" target="_blank" rel="noopener noreferrer"><div class="link-card-body"><div class="link-card-info"><div class="link-card-title">${title}</div>${description}<div class="link-card-url"><img src="${favicon}" alt="" class="link-card-favicon" width="14" height="14" loading="lazy" decoding="async" /><span>${escapeHtml(hostname)}</span></div></div>${thumbnail}</div></a></div>`;
  });

  return processedHtml;
});

export default async function StaticDetailPage({
  params,
}: {
  params: Promise<{ blogId: string }>;
}) {
  const { blogId } = await params;
  const [blog, { contents }] = await Promise.all([
    // 「記事が無い」ときだけ null にして notFound() へ。Notion のエラー（429 など）まで
    // 「見つかりません」にすると、実在する記事がその内容で CDN に載ってしまう（#570）。
    // エラーは投げ直して error.tsx の「一時的な問題」を出す
    getDetail(blogId).catch((error: unknown) => {
      if (error instanceof Error && error.message.startsWith('Blog not found: ')) return null;
      throw error;
    }),
    getList().catch(() => ({ contents: [] as Blog[], totalCount: 0, offset: 0, limit: 0 })),
  ]);
  if (!blog) notFound();
  // 通常は generateMetadata 側で 308 を返している。ここは念のための保険
  if (!isCanonicalId(blogId, blog.id)) permanentRedirect(`/blogs/${encodeURIComponent(blog.id)}`);

  // 前後記事・関連記事はPF記事を除いた一覧から選ぶ。
  // 一覧に出ていない記事へ飛ばされると導線が破綻するため。
  const navPosts = contents.filter(isPublic);

  // 連載。連載名と順序は Notion のプロパティで持つので、新しい保存先は増やしていない。
  const seriesContext = findSeriesOf(navPosts, blog);

  // 関連記事。タグの希少性で重み付けし、同じ連載を最優先する。
  // ただし連載の記事は記事末の SeriesCarousel で全部見せているので、候補から外す。
  // 連載は他の何より高い重み付けなので、外さないと関連記事の3枠が
  // カルーセルと同じ記事で埋まり、同じものが上下に2回並ぶ。
  const related = relatedPosts(
    navPosts,
    blog,
    3,
    seriesContext ? new Set(seriesContext.series.posts.map((p) => p.id)) : undefined
  );

  // 前後記事は連載内 → 同カテゴリ内 → 全体、の順で範囲を決める。
  // 全記事の公開日順だと React の記事の「次」が無関係なインフラ記事になる。
  const navScope = navigationScope(navPosts, blog);
  
  // 本文の HTML は generateMetadata で先に作ってある（renderArticleHtml は cache() 付き）
  const processedHtml = await renderArticleHtml(blog.body);

  // 目次生成（正規表現ベース）
  const toc = extractHeadings(processedHtml);

  if (!blog) {
    notFound();
  }

  // 読了時間は本文・JSON-LDで同じ値を使う
  const plainText = stripHtml(processedHtml);
  // 一覧のカードと値をそろえるため、CI が Notion に書いた値があればそちらを使う
  const readingMinutes = blog.readingMinutes ?? Math.max(1, Math.ceil(plainText.length / 600));

  // JSON-LD 構造化データ
  const jsonLd = {
    '@context': 'https://schema.org',
    // ブログの記事なので Article より具体的な BlogPosting にする（#741）
    '@type': 'BlogPosting',
    headline: blog.title,
    // 以前は blog.body（Markdown）から記号を数種類だけ削っていたため、
    // リンク記法 `[文字](url)` や表の `|`、リストの `-` が説明文に混ざっていた。
    // レンダリング後のHTMLから起こした平文を使えば、記法は残らない。
    description: (blog.ogpDescription || plainText).replace(/\s+/g, ' ').slice(0, 160).trim(),
    ...(blog.summary?.length ? { abstract: blog.summary.join(' / ') } : {}),
    // アイキャッチが無い記事は og:image と同じ記事ごとの OG 画像にする。
    // 以前はサイト共通の OG 画像を指していて、og:image と食い違っていた（#741）
    image: toCustomHost(blog.eyecatch?.url) || `${process.env.SITE_URL}/blogs/${encodeURIComponent(blog.id)}/opengraph-image`,
    datePublished: new Date(blog.publishedAt).toISOString(),
    dateModified: new Date(blog.updatedAt).toISOString(),
    inLanguage: 'ja',
    author: authorJsonLd(),
    // レイアウトの Blog と同じく、著者（Person）を publisher にする。
    // 以前は名前だけの Organization で、Blog の publisher と食い違っていた（#741）
    publisher: { '@id': AUTHOR_ID },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `${process.env.SITE_URL}/blogs/${encodeURIComponent(blog.id)}`,
    },
    keywords: blog.tags?.map(t => t.name).join(', '),
    articleSection: blog.category?.name,
    thumbnailUrl: toCustomHost(blog.eyecatch?.url),
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['[data-article-title]', '[data-article-description]'],
    },
    wordCount: plainText.length,
    timeRequired: `PT${readingMinutes}M`,
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: process.env.SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: `${process.env.SITE_URL}/blogs/page/1` },
      // 画面のパンくずと同じ階層にする。以前は画面側にカテゴリが無いのに
      // JSON-LD にも無く、しかも最後がタイトルで両者が食い違っていた。
      ...(blog.category
        ? [{
            '@type': 'ListItem',
            position: 3,
            name: blog.category.name,
            item: `${process.env.SITE_URL}/categories/${blog.category.id}/page/1`,
          }]
        : []),
    ],
  };

  // KaTeX が出力した数式があるか。数式は class="katex" の要素になる
  const hasMath = processedHtml.includes('class="katex');

  return (
    <>
      {/* precedence を付けると React が <head> に移し、ほかの CSS と同じく描画前に読み込む */}
      {hasMath && KATEX_CSS_HREF && <link rel='stylesheet' href={KATEX_CSS_HREF} precedence='default' />}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbJsonLd) }} />
      {/* 最後をタイトルではなくカテゴリにする。
          タイトルは直下の <h1> にあるので重複するうえ、
          モバイルでは max-w-[200px] に切られて13文字程度しか読めなかった。
          カテゴリなら Home > Blog > カテゴリ という階層が正しく伝わり、
          カテゴリ一覧への導線にもなる。 */}
      <BreadcrumbNav
        items={
          blog.category
            ? [
                { label: 'Blog', href: '/blogs/page/1' },
                { label: blog.category.name, current: true },
              ]
            : [{ label: 'Blog', current: true }]
        }
      />
      {/* 本文を先に置き、目次は order で右に回す。
          DOM順を本文優先にすることで、スクリーンリーダーと検索エンジンにも本文が先に届く。
          左に目次があると本文の開始位置が右にずれ、視線の起点が補助情報になっていた。 */}
      <div className='max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6 lg:p-4'>
        <div className='lg:col-span-2 lg:order-1 content overflow-x-clip'>
          {/* 記事本文はランドマークとして辿れるよう article にする */}
          <article>
            {/* タイトル → メタ → 本文 の順にする。
                以前はアイキャッチとメタ情報が先で、記事を開いた瞬間に
                何の記事か分かるまでスクロールが必要だった。 */}
            <header className='px-4'>
              <h1 data-article-title className='title-wrap text-2xl lg:text-3xl font-bold text-foreground wrap-break-word leading-tight'>
                {blog.title}
              </h1>

              <div className='mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm'>
                {blog.category && (
                  <CategoryChip
                    name={blog.category.name}
                    href={`/categories/${blog.category.id}/page/1`}
                    size='sm'
                  />
                )}
                <span className='inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400'>
                  <Calendar className='w-3.5 h-3.5' aria-hidden='true' />
                  <time dateTime={blog.createdAt}>{formatJaDate(blog.createdAt)}</time>
                </span>
                {/* 以前は文字列が違うだけで出していたため、公開と同じ日の編集でも
                    「2026年11月10日」と「最終更新 2026/11/10」が別の書式で並んでいた。
                    鮮度の注意書きと同じ基準（公開から1日以上あとの更新）で出し、書式もそろえる。 */}
                {hasUpdateAfterPublish(blog) && (
                  <span className='text-slate-500 dark:text-slate-400'>
                    最終更新 <time dateTime={blog.updatedAt}>{formatJaDate(blog.updatedAt)}</time>
                  </span>
                )}
                <span className='text-slate-500 dark:text-slate-400'>約{readingMinutes}分で読めます</span>
                {/* 以前は単独の行にしていて、スマホで本文までの距離を1行ぶん伸ばしていた（#590） */}
                <BookmarkButton articleId={blogId} title={blog.title} />
              </div>

              {/* アイキャッチは自動生成の抽象画像で内容を説明しないため、
                  高さを抑えて本文までの距離を縮める（PC でも 21:9 → 3:1 に下げた）。
                  スマホでは出さない。500px 幅だと約200pxを占め、タイトル・メタ・連載と合わせて
                  最初の画面に本文が1行も入らなかった（#590）。
                  CSS で隠すだけだと画像はダウンロードされるので、<picture> の media で
                  PC 幅のときだけ取得させる。スマホでは img の src（1x1 の透明 GIF）が使われ、通信は発生しない。
                  画像は unoptimized なので next/image を使っても素の img と同じものが出る。 */}
              <picture>
                <source media='(min-width: 640px)' srcSet={toCustomHost(blog.eyecatch?.url) || '/images/no_image_generated.png'} />
                <img
                  src={TRANSPARENT_PIXEL}
                  alt=''
                  width={1200}
                  height={630}
                  className='mt-6 hidden sm:block rounded-lg w-full aspect-3/1 object-cover'
                  // PC ではこのアイキャッチが記事ページの LCP 要素なので、先に取りに行かせる（#591）。
                  // fetchpriority は <picture> で選ばれた source の取得にも効く
                  fetchPriority='high'
                />
              </picture>
            </header>
            {/* 連載の目次は本文より前。途中から流入した読者に、
                これが何回目でどこから読むべきかを最初に伝えるため。 */}
            {seriesContext && (
              <div className='mx-4'>
                <SeriesNav
                  seriesName={seriesContext.series.name}
                  seriesHref={`/series/${encodeURIComponent(seriesContext.series.slug)}`}
                  posts={seriesContext.series.posts.map((p) => ({ id: p.id, title: p.title }))}
                  currentIndex={seriesContext.index}
                />
              </div>
            )}
            {/* 検索から来た読者は数秒で「自分の課題が解決するか」を判断する。
                目次の前に結論と前提を置く。 */}
            <div className='mx-4'>
              <ArticleSummary blog={blog} />
              {/* スマホの目次。右下のボタンは開いた直後に隠れているので、
                  記事を開いた時点で目次があると分かるよう、閉じた1行だけを本文の上に出す（#720） */}
              <InlineTableOfContents toc={toc} />
            </div>
            {/* 本文の色は markdown.css の .znc が持つ（--md-body-*）。
                text-foreground と詳細度が同じで、どちらが勝つかが
                CSSの読み込み順に依存してしまうため、ここでは指定しない。 */}
            <div className='p-4 znc'>
              {/* 技術記事は古くなるのが早い。本文に入る直前で知らせる。
                  日付はタイトルの上にあるが、読み始めると画面外に出てしまう。
                  判定は公開日。体裁だけ直した記事でも中身は古いままのため（#670）。 */}
              {isStale(blog) && (
                <div className='callout callout--warning'>
                  <div className='callout__label'>
                    <span className='callout__icon' aria-hidden='true'>⚠️</span>
                    情報の鮮度について
                  </div>
                  <div className='callout__body'>
                    この記事は公開から{yearsSincePublished(blog)}年以上たっています。
                    {hasUpdateAfterPublish(blog) && (
                      <>
                        最終更新は
                        {formatJaDate(blog.updatedAt)}
                        です。
                      </>
                    )}
                    手順やバージョンが今と違う可能性があります。
                  </div>
                </div>
              )}
              <div dangerouslySetInnerHTML={{ __html: processedHtml }}></div>
              <CodeBlockEnhancer />
              <MermaidLoader />
              <EmbedPlayer />
              <ImageLightbox />
              <LinkCardImageFallback />
              <ReadingTracker articleId={blogId} />
            </div>
            {blog.changelog && <ArticleChangelog entries={blog.changelog} />}
            {/* 記事末: タグ → シェア/著者/フィードバック → 前後記事 → 連載 → 関連記事。
                以前はシェアが記事上部と末尾の2箇所にあり、著者カードもリンク先がなかった。 */}
            {blog.tags && blog.tags.length > 0 && (
              <div className='mt-12 mx-4'>
                <h2 className='text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3'>
                  この記事のタグ
                </h2>
                <div className='flex flex-wrap gap-2'>
                  {blog.tags.map((tag) => (
                    <TagChip key={tag.id} name={tag.name} href={`/tags/${encodeURIComponent(tag.id)}/page/1`} />
                  ))}
                </div>
              </div>
            )}

            <div className='mt-8 mx-4 p-6 bg-slate-50 dark:bg-slate-800/50 rounded-lg space-y-6'>
              {/* キーは Blog.id。/blogs/{page-id} から来ても slug の記事と同じ件数を数える */}
              <ReactionButton slug={blog.id} />
              <div className='text-center'>
                <p className='text-sm text-slate-600 dark:text-slate-300 mb-3'>この記事が役に立ったら共有しよう</p>
                <ShareButtons title={blog.title} url={`${process.env.SITE_URL}/blogs/${blog.id}`} />
              </div>
              <div className='border-t border-slate-200 dark:border-slate-700 pt-6'>
                {/* 著者カードはどこにもリンクしておらず、行き止まりになっていた */}
                {/* 著者カードから外へ出る導線が /about しか無かった。
                    Zenn の記事末のように、GitHub・X・Qiita と RSS をここに並べる（#594）。
                    X と RSS は下の文字のボタンに移した（#726） */}
                <div className='flex flex-wrap items-center justify-between gap-4'>
                  <Link href='/about' className='group flex items-center gap-4'>
                    <Image
                      src='/images/meow_koki.webp'
                      alt=''
                      width={48}
                      height={48}
                      className='rounded-full object-cover'
                    />
                    <div>
                      <p className='font-bold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors'>
                        Koki
                      </p>
                      <p className='text-xs text-slate-500 dark:text-slate-400'>
                        {AUTHOR_ROLE} / {AUTHOR_TOPICS}
                      </p>
                    </div>
                  </Link>
                  <ul className='flex items-center gap-2' aria-label='著者のほかの発信先'>
                    {[
                      { href: AUTHOR_PROFILES.github, label: 'GitHub', icon: <Github className='h-4 w-4' aria-hidden='true' /> },
                      { href: AUTHOR_PROFILES.qiita, label: 'Qiita', icon: <SiQiita className='h-4 w-4' aria-hidden='true' /> },
                    ].map((profile) => (
                      <li key={profile.href}>
                        <a
                          href={profile.href}
                          target='_blank'
                          rel='noopener noreferrer'
                          aria-label={profile.label}
                          className='flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-600 transition-colors hover:border-slate-400 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-500 dark:hover:text-slate-100'
                        >
                          {profile.icon}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
                {/* アイコンだけでは「フォローできる」「購読できる」と伝わらなかった。
                    読み終えた人が次に取れる行動を文字のボタンで示す（#726） */}
                <div className='mt-4 grid grid-cols-2 gap-2 sm:flex sm:justify-end'>
                  <a
                    href={`https://x.com/intent/follow?screen_name=${AUTHOR_X_HANDLE}`}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='inline-flex h-10 items-center justify-center gap-2 rounded-full bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300'
                  >
                    <SiX className='h-3.5 w-3.5' aria-hidden='true' />X でフォロー
                  </a>
                  {/* feed.xml はページではないので next/link を使わない */}
                  <a
                    href='/feed.xml'
                    className='inline-flex h-10 items-center justify-center gap-2 rounded-full border border-slate-300 px-4 text-sm font-medium text-slate-700 transition-colors hover:border-slate-400 hover:text-slate-900 dark:border-slate-600 dark:text-slate-200 dark:hover:border-slate-500 dark:hover:text-slate-100'
                  >
                    <Rss className='h-4 w-4 text-orange-500' aria-hidden='true' />
                    RSS で購読
                  </a>
                </div>
              </div>
              {/* フィードバック導線。以前は text-slate-400 の極小文字で埋もれていた */}
              <div className='flex flex-wrap gap-4 pt-4 border-t border-slate-200 dark:border-slate-700 text-sm'>
                <a
                  href={`https://github.com/j19015/kt-tech.blog/issues/new?title=${encodeURIComponent('[typo] ' + blog.title)}&body=${encodeURIComponent('記事URL: ' + process.env.SITE_URL + '/blogs/' + blogId + '\n\n誤字・修正内容:\n')}`}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors'
                >
                  <Pencil className='w-3.5 h-3.5' aria-hidden='true' />
                  誤字・間違いを報告する
                </a>
                {/* 検索結果ページ（多くの場合0件）ではなく、感想を書ける投稿画面に送る */}
                <a
                  href={`https://x.com/intent/tweet?text=${encodeURIComponent(blog.title)}&url=${encodeURIComponent(`${process.env.SITE_URL}/blogs/${blogId}`)}&via=tech_koki`}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors'
                >
                  <MessageCircle className='w-3.5 h-3.5' aria-hidden='true' />
                  Xで感想を書く
                </a>
                {/* 記事を Claude や ChatGPT に貼って質問するとき用。HTML から本文を拾うより正確（#629） */}
                <a
                  href={`/blogs/${encodeURIComponent(blog.id)}/md`}
                  target='_blank'
                  rel='noopener'
                  className='inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors'
                >
                  <FileText className='w-3.5 h-3.5' aria-hidden='true' />
                  Markdown で開く（AI に渡す用）
                </a>
              </div>
            </div>
            {/* 連載の続きへの導線は PostNavigation に任せる。
                navigationScope が連載記事を連載内に絞るので、PostNavigation の
                「次の記事」は連載の次の回そのものになる（連載が2本以上なら必ず一致し、
                最終回はどちらも出ない）。ここに専用のカードも置いていたため、
                同じ記事の同じタイトルが約180px差で2枚続けて並んでいた。 */}
            <PostNavigation currentId={blogId} allPosts={navScope.posts} scopeLabel={navScope.label} />
            {(() => {
              // j/k のショートカットも前後記事ナビと同じ範囲を辿らせる。
              // 別々に index を計算していたため、表示と挙動がずれていた。
              const idx = navScope.posts.findIndex((p) => p.id === blogId);
              const prevPost = idx >= 0 && idx < navScope.posts.length - 1 ? navScope.posts[idx + 1] : null;
              const nextPost = idx > 0 ? navScope.posts[idx - 1] : null;
              return <KeyboardNav prevUrl={prevPost ? `/blogs/${prevPost.id}` : undefined} nextUrl={nextPost ? `/blogs/${nextPost.id}` : undefined} />;
            })()}
            {/* 記事末の導線は、範囲が狭い順に「前後 → 連載全体 → 連載外」。
                連載は読者にとって一番強い文脈なので、関連記事より前に置く。 */}
            {seriesContext && (
              <SeriesCarousel
                seriesName={seriesContext.series.name}
                seriesHref={`/series/${encodeURIComponent(seriesContext.series.slug)}`}
                posts={seriesContext.series.posts.map((p) => ({
                  id: p.id,
                  title: p.title,
                  publishedAt: p.publishedAt,
                }))}
                currentIndex={seriesContext.index}
              />
            )}
            <RelatedPosts posts={related} currentPostId={blogId} />
          {/* スマホの右下ボタン。目次があれば目次の1つにまとめ、共有と先頭へ戻るはそのパネルに置く（#759） */}
          <FloatingTocButton toc={toc} title={blog.title} url={`${process.env.SITE_URL}/blogs/${blog.id}`} />
          {toc.length === 0 && (
            <FloatingShareButton title={blog.title} url={`${process.env.SITE_URL}/blogs/${blog.id}`} />
          )}
          </article>
        </div>
        {/* 目次は視覚的には右、DOM順では本文のあと。
            サイドバーが出ないページなので、目次の下に回遊導線を足す。 */}
        <div className='lg:col-span-1 lg:order-2 hidden lg:block'>
          {/* 目次と回遊導線をまとめて1つの sticky なレールにする。
              目次だけを sticky にすると、その下に置いた導線は通常フローに残って
              すぐ画面外に流れてしまい、記事を読み終えた頃には見えない。
              スクロールも1本にまとめる（入れ子のスクロール領域は操作しづらい）。 */}
          <TocRail>
            <StickyTableOfContents toc={toc} />
            {(() => {
              // 人気記事と最新記事で同じ記事が2回並ばないようにする（#630）
              const popular = pickPopular(navPosts).filter((p) => p.id !== blog.id);
              const popularIds = new Set(popular.map((p) => p.id));
              const latest = navPosts.filter((p) => p.id !== blog.id && !popularIds.has(p.id)).slice(0, 5);
              return <ArticleAside blog={blog} popular={popular} latest={latest} />;
            })()}
          </TocRail>
        </div>
      </div>
    </>
  );
}
