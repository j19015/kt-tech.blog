import { BOT_RETRY_WAIT_MS, getList } from '../../../libs/notionCache';
import { isPublic } from '@/lib/blog';

export const dynamic = 'force-dynamic';

/**
 * /llms.txt（https://llmstxt.org/ の形式）。AI ツールがこのブログの全体像と記事を辿るための目次。
 *
 * 以前は public/llms.txt の手書きの固定ファイルで、記事が1本も載っておらず、
 * タグのパスも実際の URL（/tags/{id}/page/1）と違っていた（#629）。
 * 記事一覧から作り、各記事は Markdown 版（/blogs/{slug}/md）を指す。
 */
export async function GET() {
  const siteUrl = process.env.SITE_URL || 'https://kt-tech.blog';
  // 読むのは AI のクローラーだけで、誰も画面の前で待っていない。RSS と同じく待って引き直す
  const { contents } = await getList(BOT_RETRY_WAIT_MS);
  // RSS・sitemap と同じく、非公開扱いの PF カテゴリは載せない（#596）
  const posts = contents.filter(isPublic);

  const articleLines = posts.map((post) => {
    const description = (post.ogpDescription || post.summary?.join(' / ') || '').replace(/\s+/g, ' ').trim();
    const link = `[${post.title.replace(/[[\]]/g, '')}](${siteUrl}/blogs/${encodeURIComponent(post.id)}/md)`;
    return `- ${link}${description ? `: ${description}` : ''}`;
  });

  const text = `# kt-tech.blog

> フルスタックエンジニア Koki の技術ブログ「Web開発と開発環境づくりの実践ログ」。Web開発（TypeScript・React・Next.js）、Cloudflare、AI・LLM、ターミナルや macOS の開発環境づくりなど、実際に手を動かして試したことを、手順とハマりどころまで書いています。

各記事のリンクは Markdown 版です。HTML 版は末尾の /md を外した URL（${siteUrl}/blogs/{slug}）です。

## ページ

- [記事一覧](${siteUrl}/blogs/page/1)
- [カテゴリ一覧](${siteUrl}/categories)
- [タグ一覧](${siteUrl}/tags)
- [連載一覧](${siteUrl}/series)
- [著者について](${siteUrl}/about)
- [RSS](${siteUrl}/feed.xml)

## 記事（新しい順、${posts.length}本）

${articleLines.join('\n')}

## 著者

- GitHub: https://github.com/j19015
- X: https://x.com/tech_koki
- Qiita: https://qiita.com/takakou
`;

  return new Response(text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      // RSS と同じ。Notion が 429 を返した回でも直前の内容を配れるようにする
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=86400',
    },
  });
}
