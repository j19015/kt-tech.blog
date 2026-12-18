'use client';
import { useState } from 'react';

/**
 * 記事の共有。スマホなどで共有シートが使えるならそれを開き、
 * 使えなければ URL をクリップボードにコピーする。
 *
 * alert() はページ全体を止めるモーダルなので使わない。
 * コピーしたことは copied（2秒で false に戻る）で見た目に出す。
 */
export const useShare = (title: string, url: string) => {
  const [copied, setCopied] = useState(false);

  const share = () => {
    if (navigator.share) {
      navigator.share({ title, url }).catch(() => {});
      return;
    }
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {});
  };

  return { share, copied };
};
