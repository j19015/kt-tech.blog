'use client';
import { useState } from 'react';
import { List, X, ArrowUp, Share2, Check } from 'lucide-react';
import { tocDepth, type TocItem } from '@/lib/toc';
import { FAB_BASE, FAB_SLOT, FAB_Z, FAB_PANEL_Z, FAB_OVERLAY_Z, FAB_TUCKED } from '@/lib/fab';
import { useFabTucked } from '@/lib/useFabTucked';
import { useShare } from '@/lib/useShare';

/**
 * スマホの記事ページの右下ボタン。
 *
 * 以前は「共有」「目次」「トップへ戻る」の3つを縦に積んでいて、上へ戻して
 * ボタンが出ている間は本文の右端の文字に重なっていた（#759）。
 * ボタンは目次の1つにまとめ、共有とページの先頭へ戻る操作は目次のパネルの下に置く。
 * 目次の無い記事では、これまでどおり共有とトップへ戻るのボタンを出す（page.tsx）。
 *
 * 一番外の data-fab-merged を目印に、layout の「トップへ戻る」ボタンを
 * スマホ幅では隠す（globals.css）。
 */
export const FloatingTocButton = ({ toc, title, url }: { toc: TocItem[]; title: string; url: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  const { share, copied } = useShare(title, url);
  // 目次を開いている間は引っ込めない（閉じるボタンを兼ねているため）
  const tucked = useFabTucked() && !isOpen;

  if (toc.length === 0) return null;

  const scrollToTop = () => {
    setIsOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const actionClass =
    'flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800';

  return (
    <div className='lg:hidden' data-fab-merged=''>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`${FAB_BASE} ${FAB_SLOT.first} ${FAB_Z.toc} bg-blue-500 text-white hover:bg-blue-600 ${tucked ? FAB_TUCKED : ''}`}
        aria-label={isOpen ? '目次を閉じる' : '目次を開く'}
        aria-expanded={isOpen}
        aria-hidden={tucked}
        tabIndex={tucked ? -1 : 0}
      >
        {isOpen ? <X className='w-5 h-5' aria-hidden='true' /> : <List className='w-5 h-5' aria-hidden='true' />}
      </button>

      {isOpen && (
        <>
          <div className={`fixed inset-0 ${FAB_OVERLAY_Z} bg-black/20`} onClick={() => setIsOpen(false)} />
          <div
            className={`fixed bottom-20 left-4 right-4 ${FAB_PANEL_Z} flex max-h-[60vh] flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900`}
          >
            <nav aria-label='目次' className='scrollbar-slim min-h-0 flex-1 overflow-y-auto overscroll-contain p-4'>
              <h3 className='text-sm font-bold text-slate-900 dark:text-slate-100 mb-3'>目次</h3>
              <ul className='space-y-2'>
                {toc.map((item) => (
                  <li key={item.id} className={['', 'ml-3', 'ml-6'][tocDepth(item.tag)]}>
                    <a
                      href={`#${item.id}`}
                      onClick={() => setIsOpen(false)}
                      className='block text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors'
                    >
                      {item.text}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className='flex gap-2 border-t border-slate-200 p-3 dark:border-slate-700'>
              <button type='button' onClick={share} className={actionClass}>
                {copied ? (
                  <Check className='h-4 w-4' aria-hidden='true' />
                ) : (
                  <Share2 className='h-4 w-4' aria-hidden='true' />
                )}
                {copied ? 'URLをコピーしました' : '共有'}
              </button>
              <button type='button' onClick={scrollToTop} className={actionClass}>
                <ArrowUp className='h-4 w-4' aria-hidden='true' />
                ページの先頭へ
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
