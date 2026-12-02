import { getDetail } from '../../../../../libs/notionCache';
import { isPublic } from '@/lib/blog';
import { articleToMarkdown } from '@/lib/articleMarkdown';

export const dynamic = 'force-dynamic';

/**
 * 記事の Markdown 版（#629）。記事を Claude や ChatGPT に貼って質問したり、
 * AI ツールに本文を正確に読ませたりするためのもの。/llms.txt からもここを指す。
 *
 * HTML 版と同じ内容なので、検索結果に二重に出ないよう noindex にする
 * （#611 の「クロール済み - インデックス未登録」をこれ以上増やさない）。
 */
export async function GET(_request: Request, { params }: { params: Promise<{ blogId: string }> }) {
  const { blogId } = await params;
  const siteUrl = process.env.SITE_URL || 'https://kt-tech.blog';

  let blog;
  try {
    blog = await getDetail(blogId);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Blog not found: ')) {
      return notFound();
    }
    // Notion の 429 など。記事ページの error.tsx と同じく、一時的な失敗として返す
    return new Response('一時的に記事を取得できませんでした。時間をおいて開き直してください。\n', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' },
    });
  }

  // 一覧・RSS・llms.txt に載せていない PF カテゴリは Markdown でも出さない
  if (!isPublic(blog)) return notFound();

  // ページID（/blogs/329a0ffb…/md）で来たら、記事ページと同じく Slug の URL に寄せる
  if (decodeURIComponentSafe(blogId) !== blog.id) {
    return Response.redirect(`${siteUrl}/blogs/${encodeURIComponent(blog.id)}/md`, 308);
  }

  return new Response(articleToMarkdown(blog, siteUrl), {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'X-Robots-Tag': 'noindex',
      // 記事ページと同じ鮮度
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400, max-age=0',
    },
  });
}

function notFound() {
  return new Response('記事が見つかりません。\n', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
  });
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
