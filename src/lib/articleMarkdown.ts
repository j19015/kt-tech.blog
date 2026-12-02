/**
 * 記事を AI ツールや読者がそのまま使える Markdown にする（#629）。
 *
 * Notion から取った本文（blog.body）は Markdown だが、このブログ独自の記法が混ざっている。
 * - `:::callout{icon="…" color="…"}` … `:::` … 記事ページでは囲みになる。引用 + 種別ラベルにする
 * - `:::figure{id="…"}` … 記事ページでは SVG の図になる。図そのものは Markdown にできないので説明文を残す
 * - 単独行の `:::` … Notion のエディタが残す閉じの余り（記事ページでも消している）
 * - `/api/notion-image/…` などのサイト内の相対 URL … 単体のファイルとして読まれるので絶対 URL にする
 *
 * Edge Runtime で動くよう DOM に依存する処理は入れないこと。
 */
import type { Blog } from '../../libs/notion';
import { calloutKindFromColor, CALLOUT_META } from './callout';
import { figures, FIGURE_PATTERN } from '@/figures';

const CALLOUT_PATTERN = /:::callout\{icon="([^"]*)" color="([^"]*)"\}\n([\s\S]*?)\n:::/g;

const quote = (text: string) =>
  text
    .split('\n')
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n');

/** 本文の独自記法を素の Markdown に戻す */
export function bodyToPlainMarkdown(body: string, siteUrl: string): string {
  return (
    body
      .replace(CALLOUT_PATTERN, (_match, _icon: string, color: string, text: string) => {
        const { label } = CALLOUT_META[calloutKindFromColor(color)];
        return quote(`**${label}**\n\n${text.trim()}`);
      })
      .replace(FIGURE_PATTERN, (marker: string, id: string) => {
        const fig = figures[id];
        // 記事ページでも未定義の id はマーカーのまま残しているので、ここでも消さない
        return fig ? `> 図: ${fig.caption}（図は記事ページで表示しています）` : marker;
      })
      .replace(/^:::[ \t]*$/gm, '')
      // 画像・リンクの相対 URL（`](/api/notion-image/…)` `](/blogs/…)`）を絶対 URL にする
      .replace(/\]\(\/(?!\/)/g, `](${siteUrl}/`)
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

const ymd = (iso: string) => iso.slice(0, 10);

/** 記事1本ぶんの Markdown。先頭に出典が分かる情報を付ける */
export function articleToMarkdown(blog: Blog, siteUrl: string): string {
  const url = `${siteUrl}/blogs/${encodeURIComponent(blog.id)}`;
  const meta = [
    `- URL: ${url}`,
    `- 著者: Koki（${siteUrl}/about）`,
    `- 公開日: ${ymd(blog.createdAt)}`,
    ...(blog.updatedAt !== blog.createdAt ? [`- 最終更新: ${ymd(blog.updatedAt)}`] : []),
    ...(blog.category ? [`- カテゴリ: ${blog.category.name}`] : []),
    ...(blog.tags?.length ? [`- タグ: ${blog.tags.map((t) => t.name).join(', ')}`] : []),
  ];
  const summary = blog.summary?.length
    ? ['## この記事でわかること', '', ...blog.summary.map((s) => `- ${s}`), '']
    : [];
  const prerequisites = blog.prerequisites
    ? ['## 前提', '', blog.prerequisites.trim(), '']
    : [];

  return [
    `# ${blog.title}`,
    '',
    ...meta,
    '',
    ...summary,
    ...prerequisites,
    bodyToPlainMarkdown(blog.body, siteUrl),
    '',
  ].join('\n');
}
