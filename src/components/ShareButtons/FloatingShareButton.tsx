'use client';
import { Share2, Check } from 'lucide-react';
import { FAB_BASE, FAB_SLOT, FAB_Z, FAB_TUCKED } from '@/lib/fab';
import { useFabTucked } from '@/lib/useFabTucked';
import { useShare } from '@/lib/useShare';

export const FloatingShareButton = ({ title, url }: { title: string; url: string }) => {
  const { share: handleShare, copied } = useShare(title, url);
  const tucked = useFabTucked();

  return (
    <button
      onClick={handleShare}
      className={`${FAB_BASE} ${FAB_SLOT.second} ${FAB_Z.share} bg-slate-700/80 text-white backdrop-blur-xs hover:bg-slate-800 dark:bg-slate-200/80 dark:text-slate-900 dark:hover:bg-slate-100 lg:hidden ${tucked ? FAB_TUCKED : ''}`}
      aria-label={copied ? 'URLをコピーしました' : 'この記事を共有'}
      aria-hidden={tucked}
      tabIndex={tucked ? -1 : 0}
    >
      {copied ? <Check className='w-5 h-5' aria-hidden='true' /> : <Share2 className='w-5 h-5' aria-hidden='true' />}
    </button>
  );
};
