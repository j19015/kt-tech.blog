import { ChevronDown, List } from 'lucide-react';
import { tocDepth, type TocItem } from '@/lib/toc';

/** 階層ごとの字下げ */
const INDENT = ['', 'pl-4', 'pl-8'] as const;

/**
 * スマホ幅で本文の上に出す、開閉式の目次（Zenn の記事ページと同じ置き方）。
 *
 * スマホの目次は右下のボタン（FloatingTocButton）に一本化していた（#418）。
 * そのボタンは本文に重ならないよう、開いた直後と下へ読み進めている間は隠している（#555）。
 * その結果、記事を開いてから目次に気づく場面がほとんど無くなっていた（#720）。
 *
 * #418 で外したアコーディオンは、開いた状態の高さを JS で測って本文の先頭を占有していた。
 * ここでは閉じた状態の1行だけを出し、開閉はブラウザの <details> に任せる。
 * JS が要らないので、サーバーで描いたまま動き、高さの計算もずれない。
 * 読み進めたあとの移動は、引き続き右下のボタンが受け持つ。
 */
export const InlineTableOfContents = ({ toc }: { toc: TocItem[] }) => {
  if (toc.length === 0) return null;

  return (
    <details className='group my-4 rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 lg:hidden'>
      <summary className='flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-bold text-slate-800 dark:text-slate-100 [&::-webkit-details-marker]:hidden'>
        <List className='h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400' aria-hidden='true' />
        目次
        <span className='text-xs font-normal text-slate-500 dark:text-slate-400'>{toc.length}項目</span>
        <ChevronDown
          className='ml-auto h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180 dark:text-slate-400'
          aria-hidden='true'
        />
      </summary>
      <nav aria-label='目次' className='border-t border-slate-200 px-4 py-3 dark:border-slate-700'>
        <ul className='space-y-2'>
          {toc.map((item) => (
            <li key={item.id} className={INDENT[tocDepth(item.tag)]}>
              <a
                href={`#${item.id}`}
                className='block text-sm leading-relaxed text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
              >
                {item.text}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </details>
  );
};
