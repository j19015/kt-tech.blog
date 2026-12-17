import Link from 'next/link';
import type { Metadata } from 'next';
import Image from 'next/image';
import { preconnect } from 'react-dom';
import { getList, getCategoryList } from '../../libs/notionCache';
import { Blog } from '../../libs/notion';
import Index from '@/components/Index/Index';
import HeroSection from '@/components/HeroSection/HeroSection';
import { mediumUrl } from '@/lib/eyecatch';
import { safeJsonLd } from '@/lib/jsonld';
import { ArrowRight, FolderOpen } from 'lucide-react';
import { isPublic } from '@/lib/blog';
import { isRecentlyUpdated } from '@/lib/articleStatus';
import { authorJsonLd } from '@/lib/author';
import { pickPopular } from '@/lib/popular';
import PopularPosts from '@/components/PopularPosts/PopularPosts';
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE } from '@/lib/siteCopy';

const siteUrl = process.env.SITE_URL || 'https://kt-tech.blog';
// 文言はヒーローと同じもの（#592）
const description = SITE_DESCRIPTION;

const metadata: Metadata = {
  title: SITE_TITLE,
  description,
  alternates: {
    canonical: siteUrl,
  },
  openGraph: {
    title: SITE_TITLE,
    description,
    locale: 'ja_JP',
    type: 'website',
    url: siteUrl,
    siteName: SITE_NAME,
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description,
    site: '@tech_koki',
    creator: '@tech_koki',
  },
};

// メタデータの中身は固定だが、本文と同じデータを待ってから返す（#737）。
// next.config.js の htmlLimitedBots: /.*/ でメタデータは本文より先に解決されるので、
// ここで待てばストリームを始める時点でデータがそろい、app/loading.tsx のスピナーを出さずに
// 本文をそのまま返せる。スピナーから本文への入れ替えでフッターがずれ（CLS 0.219）、
// LCP も入れ替えのあとまでずれていた。getList は React の cache() 付きなので読み直さない。
// 取得に失敗しても、ここでは握りつぶして本文側のエラー表示に任せる
export async function generateMetadata(): Promise<Metadata> {
  await Promise.all([getList(), getCategoryList()]).catch(() => undefined);
  return metadata;
}

// リクエスト時にNotionから取得する。
// ビルド時プリレンダのままだと新記事がデプロイまで反映されないため、
// 毎回描画し、CDN キャッシュで負荷を抑える。
// 鮮度は next.config.js の Cache-Control（s-maxage）で制御する。
export const dynamic = 'force-dynamic';

export default async function StaticPage() {
  const [{ contents }, categoryData] = await Promise.all([
    getList(),
    getCategoryList(),
  ]);

  if (!contents || contents.length === 0) {
    return <h1>No Contents</h1>;
  }

  const allBlogs: Blog[] = contents.filter(isPublic);
  const latestBlogs = allBlogs.slice(0, 9);
  // 新着のフィーチャー画像は loading='eager' で必ず読むので、配信ホストへ先に接続しておく。
  // img に crossorigin を付けていないので、preconnect にも付けない。
  // 付けると別の接続として扱われ、画像の取得に使われない（#713）
  const featuredImage = mediumUrl(latestBlogs[0]?.eyecatch?.url);
  if (featuredImage?.startsWith('https://')) {
    const { origin } = new URL(featuredImage);
    if (origin !== siteUrl) preconnect(origin);
  }
  // よく読まれている記事（#593）。新着の上に置く
  const popular = pickPopular(allBlogs);
  // 公開記事が0件のカテゴリは出さない（#598。Notion のスキーマには選択肢が残る）
  const categories = categoryData.contents.filter(
    (c) => c.name !== 'PF' && allBlogs.some((b) => b.category?.id === c.id),
  );

  // 最近更新された記事。一覧カードの「更新」バッジと同じ判定を使う。
  // 以前はここだけ期間の上限が無く、1年前に更新した記事がずっと居座り、
  // しかもカード側には（7日を過ぎているので）更新バッジが出ない、という
  // 矛盾した見え方になっていた。
  // 上の新着に並んでいる記事は除く。公開直後に手を入れた記事が新着と
  // 更新の両方に出て、同じカードが1ページに2回並んでいた（#557）。
  const latestIds = new Set(latestBlogs.map((b) => b.id));
  const recentlyUpdated = allBlogs
    .filter((b) => !latestIds.has(b.id) && isRecentlyUpdated(b))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 3);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    // サイト名は Google が WebSite の name / alternateName から選ぶ。
    // 「kt-tech blog」のように表記ゆれで検索されても同じサイトだと分かるよう別名を並べる（#613）
    '@id': `${siteUrl}/#website`,
    name: 'kt-tech.blog',
    alternateName: ['kt-tech blog', 'KT Tech Blog'],
    url: siteUrl,
    description,
    inLanguage: 'ja',
    author: authorJsonLd(),
    potentialAction: {
      '@type': 'SearchAction',
      target: `${siteUrl}/searches?text={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <HeroSection />

      <div className='max-w-6xl mx-auto px-4'>
        {/* 初めて来た人向けの入口。日付順の新着より先に、よく読まれている記事を見せる（#593） */}
        <PopularPosts posts={popular} />

        {/* 新着: フィーチャー + サブ記事のグリッドと、その続きの一覧を1つのセクションにする。
            以前はグリッドに見出しがなく、下の「最新記事」と別物に見えていた */}
        <section className='mb-12'>
          <div className='flex items-center justify-between mb-4'>
            <h2 className='text-lg font-bold text-slate-900 dark:text-slate-100'>最新記事</h2>
            <Link href='/blogs/page/1' className='text-sm text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center gap-1 transition-colors'>
              すべて見る <ArrowRight className='w-3.5 h-3.5' />
            </Link>
          </div>
          <div className='grid grid-cols-1 lg:grid-cols-2 gap-4'>
            {/* フィーチャー（大） */}
            {latestBlogs[0] && (
              <Link href={`/blogs/${latestBlogs[0].id}`} className='group block'>
                <div className='relative aspect-video lg:aspect-auto lg:h-full lg:min-h-[420px] rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800'>
                  <Image
                    src={mediumUrl(latestBlogs[0].eyecatch?.url) || '/images/no_image_generated.png'}
                    alt=''
                    fill
                    sizes='(max-width: 1024px) 100vw, 600px'
                    className='object-cover group-hover:scale-105 transition-transform duration-500'
                    // 以前はトップの LCP 要素だったので priority + fetchpriority=high にしていた（#616）。
                    // 「よく読まれている記事」を上に置いたので、スマホでは最初の画面の外に出る。
                    // 最初の画面の文字（見出し・人気記事）と帯域を奪い合わないよう preload はやめ、
                    // PC で画面内に入るとき遅れないよう遅延読み込みにもしない
                    loading='eager'
                  />
                  <div className='absolute inset-0 bg-linear-to-t from-black/80 via-black/30 to-transparent' />
                  <div className='absolute bottom-0 left-0 right-0 p-5 sm:p-6 lg:p-8 overflow-hidden'>
                    {latestBlogs[0].category && (
                      <span className='inline-block px-3 py-1 mb-3 text-sm font-normal bg-white/20 backdrop-blur-xs text-white rounded-full'>
                        {latestBlogs[0].category.name}
                      </span>
                    )}
                    {/* セクションの見出し「最新記事」の下なので h3 */}
                    <h3 className='title-wrap-pretty text-lg sm:text-2xl lg:text-3xl font-bold text-white leading-tight group-hover:text-blue-200 transition-colors line-clamp-3'>
                      {latestBlogs[0].title}
                    </h3>
                    {/* 明るいアイキャッチの上だと /50 では日付がほぼ消えていた */}
                    <p className='text-sm text-white/80 mt-3'>
                      {new Date(latestBlogs[0].createdAt).toLocaleDateString('ja-JP', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Tokyo' })}
                    </p>
                  </div>
                </div>
              </Link>
            )}

            {/* サブ記事2件（右縦並び） */}
            <div className='flex flex-col gap-4 lg:h-full'>
              {latestBlogs.slice(1, 3).map((blog) => (
                <Link key={blog.id} href={`/blogs/${blog.id}`} className='group block flex-1'>
                  <div className='relative h-full aspect-video lg:aspect-auto lg:min-h-0 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800'>
                    <Image
                      src={mediumUrl(blog.eyecatch?.url) || '/images/no_image_generated.png'}
                      alt=''
                      fill
                      sizes='(max-width: 1024px) 100vw, 600px'
                      className='object-cover group-hover:scale-105 transition-transform duration-500'
                    />
                    <div className='absolute inset-0 bg-linear-to-t from-black/90 via-black/40 to-black/10' />
                    <div className='absolute bottom-0 left-0 right-0 p-5'>
                      {blog.category && (
                        <span className='inline-block px-2.5 py-0.5 mb-2 text-xs font-normal bg-white/20 backdrop-blur-xs text-white rounded-full'>
                          {blog.category.name}
                        </span>
                      )}
                      <h3 className='title-wrap-pretty text-base font-bold text-white leading-snug group-hover:text-blue-200 transition-colors line-clamp-3'>
                        {blog.title}
                      </h3>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
          <div className='mt-4'>
            <Index contents={latestBlogs.slice(3)} />
          </div>
        </section>

        {/* 最近更新された記事 */}
        {recentlyUpdated.length > 0 && (
          <section className='mb-12'>
            <h2 className='text-lg font-bold text-slate-900 dark:text-slate-100 mb-6'>最近更新された記事</h2>
            <Index contents={recentlyUpdated} dateMode='updated' />
          </section>
        )}

        {/* カテゴリセクション */}
        <section className='mb-12'>
          <h2 className='text-lg font-bold text-slate-900 dark:text-slate-100 mb-4'>カテゴリ</h2>
          <div className='grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3'>
            {categories.map((cat) => {
              const count = allBlogs.filter(b => b.category?.id === cat.id).length;
              return (
                <Link
                  key={cat.id}
                  href={`/categories/${cat.id}/page/1`}
                  className='group flex items-center gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all'
                >
                  <FolderOpen className='w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-blue-500 transition-colors' />
                  <div className='min-w-0'>
                    <p className='text-sm font-normal text-slate-700 dark:text-slate-300 truncate'>{cat.name}</p>
                    <p className='text-xs text-slate-500 dark:text-slate-400'>{count}記事</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </>
  );
}
