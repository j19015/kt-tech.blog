import type { Metadata } from 'next';
import { AUTHOR_X_HANDLE } from '@/lib/author';
import { SITE_NAME } from '@/lib/siteCopy';

type SocialMetaInput = {
  title: string;
  description: string;
  /** canonical と同じ URL を渡す */
  url: string;
  /** 一覧は小さいカード、固定ページは大きいカード（レイアウトと同じ） */
  card?: 'summary' | 'summary_large_image';
};

/**
 * 記事以外のページの og / twitter（#741）。
 *
 * ページで openGraph を書かないと、レイアウトの値がそのまま出る。
 * レイアウトの og:url はトップなので、記事一覧や About をシェアするとトップとして扱われていた。
 * また openGraph はページで書くと丸ごと置き換わるため、siteName と locale もここで足す。
 */
export function socialMeta({ title, description, url, card = 'summary_large_image' }: SocialMetaInput): Pick<Metadata, 'openGraph' | 'twitter'> {
  return {
    openGraph: { title, description, url, siteName: SITE_NAME, locale: 'ja_JP', type: 'website' },
    twitter: { card, title, description, site: `@${AUTHOR_X_HANDLE}`, creator: `@${AUTHOR_X_HANDLE}` },
  };
}
