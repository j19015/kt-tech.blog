'use client';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  SHORTCUTS_MEDIA,
  setShortcutsEnabled,
  shortcutTarget,
  shortcutsEnabled,
  subscribeShortcuts,
} from '@/lib/articleShortcuts';

interface Props {
  prevUrl?: string;
  nextUrl?: string;
}

const Key = ({ children }: { children: ReactNode }) => (
  <kbd className='mx-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] dark:bg-slate-800'>{children}</kbd>
);

/** 前後の記事へ移る j / k のショートカットと、その案内、オン・オフの切り替え */
export const KeyboardNav = ({ prevUrl, nextUrl }: Props) => {
  const router = useRouter();
  const enabled = useSyncExternalStore(subscribeShortcuts, shortcutsEnabled, () => true);

  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const url = shortcutTarget(e, { prevUrl, nextUrl });
      if (!url) return;
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      // 検索・メニュー・画像の拡大を開いている間に、裏の記事を移さない
      if (document.querySelector('[aria-modal="true"]')) return;
      if (!window.matchMedia(SHORTCUTS_MEDIA).matches) return;
      router.push(url);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, prevUrl, nextUrl, router]);

  if (!prevUrl && !nextUrl) return null;

  // 表示の条件は SHORTCUTS_MEDIA と同じ。hover だけだと、ペンやマウスを模す一部のタブレットで
  // 出ることがあるので、指より細かいポインタ（pointer: fine）も条件にする
  return (
    <div className='mt-4 hidden flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 [@media(hover:hover)_and_(pointer:fine)]:flex'>
      <p aria-live='polite'>
        {enabled ? (
          <>
            キーボードの
            {nextUrl && (
              <>
                <Key>j</Key>で次の記事
              </>
            )}
            {nextUrl && prevUrl && '、'}
            {prevUrl && (
              <>
                <Key>k</Key>で前の記事
              </>
            )}
            に移動できます
          </>
        ) : (
          'キーボードでの記事の移動はオフです'
        )}
      </p>
      <button
        type='button'
        onClick={() => setShortcutsEnabled(!enabled)}
        aria-label={enabled ? 'キーボードでの記事の移動をオフにする' : 'キーボードでの記事の移動をオンにする'}
        className='rounded border border-slate-300 px-2 py-1 text-slate-600 transition-colors hover:border-slate-400 hover:text-slate-900 dark:border-slate-600 dark:text-slate-300 dark:hover:border-slate-500 dark:hover:text-slate-100'
      >
        {enabled ? 'オフにする' : 'オンにする'}
      </button>
    </div>
  );
};
