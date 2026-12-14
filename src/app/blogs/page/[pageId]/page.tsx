import { notFound } from 'next/navigation';
import { getList, Blog } from '../../../../../libs/notionCache';
import Paginate from '@/components/Pagination/Paginate';
import Index from '@/components/Index/Index';
import { BreadcrumbNav } from '@/components/Breadcrumb/BreadcrumbNav';
import { WithSidebar } from '@/components/WithSidebar/WithSidebar';
import { Metadata } from 'next';
import Title from '@/components/Title/Title';
import { socialMeta } from '@/lib/pageMeta';
import { ITEMS_PER_PAGE, isPublic } from '@/lib/blog';

const siteUrl = process.env.SITE_URL || 'https://kt-tech.blog';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ pageId: string }> }): Promise<Metadata> {
  const { pageId } = await params;
  const currentPage = parseInt(pageId, 10);

  const title = currentPage === 1 ? 'ブログ記事一覧' : `ブログ記事一覧 - ページ${currentPage}`;
  const description = '技術記事の一覧です。Web開発、Cloudflare、AI・LLM、ターミナルや macOS の開発環境づくりなど、手を動かして試したことを書いています。';
  const url = `${siteUrl}/blogs/page/${currentPage}`;

  return {
    title,
    description,
    alternates: { canonical: url },
    ...socialMeta({ title, description, url, card: 'summary' }),
    // 2ページ目以降は内容が薄いページが大量にインデックスされるのを避ける
    ...(currentPage > 1 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function StaticPaginationPage({
  params,
}: {
  params: Promise<{ pageId: string }>;
}) {
  const { pageId } = await params;
  const currentPage = parseInt(pageId, 10);
  if (!Number.isInteger(currentPage) || currentPage < 1) {
    notFound();
  }

  const { contents } = await getList().catch(() => ({ contents: [] as Blog[], totalCount: 0, offset: 0, limit: 0 }));

  // 表示件数とページ総数は同じ配列から数える。
  // 以前は総数だけ PF を除外していなかったため、末尾に空のページができていた。
  const publicContents = contents.filter(isPublic);
  const totalPage = Math.max(1, Math.ceil(publicContents.length / ITEMS_PER_PAGE));
  if (currentPage > totalPage) {
    notFound();
  }

  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const contentSlice = publicContents.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  return (
    <WithSidebar>
      <BreadcrumbNav items={[{ label: 'Blog', current: true }]} />
      {/* タグ・カテゴリの一覧と同じ見出し。以前は h1 が無く、パンくずの次が記事カードの h2 だった（#741） */}
      <Title title='ブログ記事一覧' type='blog' count={publicContents.length} />
      <div className='max-w-3xl mx-auto px-4'>
        <Index contents={contentSlice} priorityCount={1} />
      </div>
      <Paginate currentPage={currentPage} totalPage={totalPage} kind='/blogs' />
    </WithSidebar>
  );
}
