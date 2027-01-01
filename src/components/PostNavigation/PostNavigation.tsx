import Link from 'next/link';
import { Blog } from '../../../libs/notion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { KeyboardNav } from '@/components/KeyboardNav/KeyboardNav';

interface PostNavigationProps {
  currentId: string;
  allPosts: Blog[];
  /** 「同じカテゴリの記事」のように、何の中での前後なのかを示すラベル */
  scopeLabel?: string | null;
}

export const PostNavigation = ({ currentId, allPosts, scopeLabel }: PostNavigationProps) => {
  const currentIndex = allPosts.findIndex((p) => p.id === currentId);
  if (currentIndex === -1) return null;

  const prev = currentIndex < allPosts.length - 1 ? allPosts[currentIndex + 1] : null;
  const next = currentIndex > 0 ? allPosts[currentIndex - 1] : null;

  if (!prev && !next) return null;

  return (
    <nav className='mt-12 pt-8 px-4 border-t border-slate-200 dark:border-slate-700'>
      {/* スマホでは2列にするとカードが半分の幅になり、タイトルが2行で切れる。1列に並べる */}
      <div className='grid grid-cols-1 gap-4 sm:grid-cols-2'>
        {prev ? (
          <Link
            href={`/blogs/${prev.id}`}
            className='group p-4 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 transition-colors'
          >
            <span className='flex items-center gap-1 text-xs text-slate-500 dark:text-slate-500 mb-1'>
              <ChevronLeft className='w-3 h-3' aria-hidden='true' />
              {scopeLabel ? `${scopeLabel} の前の記事` : '前の記事'}
            </span>
            <p className='text-sm text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-slate-100 line-clamp-2 transition-colors'>
              {prev.title}
            </p>
          </Link>
        ) : <div className='hidden sm:block' />}
        {next ? (
          <Link
            href={`/blogs/${next.id}`}
            className='group p-4 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 transition-colors text-right'
          >
            <span className='flex items-center justify-end gap-1 text-xs text-slate-500 dark:text-slate-500 mb-1'>
              {scopeLabel ? `${scopeLabel} の次の記事` : '次の記事'}
              <ChevronRight className='w-3 h-3' aria-hidden='true' />
            </span>
            <p className='text-sm text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-slate-100 line-clamp-2 transition-colors'>
              {next.title}
            </p>
          </Link>
        ) : null}
      </div>
      {/* j / k のショートカットも、上のカードと同じ前後の記事へ移る。
          どこにも書かれておらず誰も気づけなかったので、ここで案内する（#400） */}
      <KeyboardNav prevUrl={prev ? `/blogs/${prev.id}` : undefined} nextUrl={next ? `/blogs/${next.id}` : undefined} />
    </nav>
  );
};
