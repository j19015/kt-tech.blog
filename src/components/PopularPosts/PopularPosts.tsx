import Link from 'next/link';
import type { Blog } from '../../../libs/notion';

/**
 * トップの「よく読まれている記事」。
 *
 * joshwcomeau.com の Popular Content と同じく、番号付きで文字中心に並べる。
 * このブログのアイキャッチは自動生成の抽象画像で中身を説明しないので、
 * 画像は出さずにタイトルと抜粋で判断してもらう（スマホでも1画面に収まりやすい）。
 * 並びと選び方は src/lib/popular.ts（#593）。
 */
export const PopularPosts = ({ posts }: { posts: Blog[] }) => {
  if (posts.length === 0) return null;

  return (
    <section className='mb-12' aria-labelledby='popular-heading'>
      <div className='mb-4'>
        <h2 id='popular-heading' className='text-lg font-bold text-slate-900 dark:text-slate-100'>
          よく読まれている記事
        </h2>
        <p className='mt-1 text-xs text-slate-500 dark:text-slate-400'>検索から多く読まれている記事です</p>
      </div>
      <ol className='grid grid-cols-1 md:grid-cols-2 gap-3'>
        {posts.map((post, i) => (
          <li key={post.id}>
            <Link
              href={`/blogs/${post.id}`}
              className='group flex h-full gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-md transition-all'
            >
              <span
                className='shrink-0 w-6 text-2xl font-bold leading-none tabular-nums text-blue-600/70 dark:text-blue-400/70'
                aria-hidden='true'
              >
                {i + 1}
              </span>
              <div className='min-w-0 space-y-1.5'>
                {post.category && (
                  <p className='text-xs text-slate-500 dark:text-slate-400'>{post.category.name}</p>
                )}
                <h3 className='title-wrap-pretty text-sm sm:text-base font-semibold leading-snug text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors'>
                  {post.title}
                </h3>
                {post.ogpDescription && (
                  <p className='text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed'>
                    {post.ogpDescription}
                  </p>
                )}
              </div>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
};

export default PopularPosts;
